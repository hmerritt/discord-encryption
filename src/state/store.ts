import { PLUGIN } from "../config";
import { importPassphrase } from "../lib/crypto";
import { getAccountId, isChannelId } from "../lib/helpers";
import { Vault } from "./vault";

type Policy = { protectedChannels: string[]; manualLocks: string[] };
type Settings = {
	version: 2;
	// Version 4.0 did not know the account. Inherit protection until each
	// account has its own policy, including after switching Discord accounts.
	protectedChannels: string[];
	accounts: Record<string, Policy>;
	ignoredRelease: string | null;
};

const fresh = (): Settings => ({
	version: 2,
	protectedChannels: [],
	accounts: {},
	ignoredRelease: null
});
const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const channels = (value: unknown): string[] => {
	if (!Array.isArray(value) || !value.every(isChannelId))
		throw new Error("Invalid channels");
	return [...value];
};

function readSettings(raw: unknown): { settings: Settings; legacy: boolean } {
	const settings = fresh();
	if (raw == null) return { settings, legacy: false };
	const data: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
	if (!isRecord(data)) throw new Error("Invalid settings");
	if (data.version === 0 && isRecord(data.state) && isRecord(data.state.channel)) {
		// Carry forward only the protection policy. Never hydrate secrets or runtime config.
		for (const [id, value] of Object.entries(data.state.channel)) {
			if (
				!isChannelId(id) ||
				!isRecord(value) ||
				typeof value.enabled !== "boolean"
			)
				throw new Error("Invalid legacy channel");
			if (value.enabled) settings.protectedChannels.push(id);
		}
		return { settings, legacy: true };
	}
	if (
		(data.version !== 1 && data.version !== 2) ||
		!(data.ignoredRelease === null || typeof data.ignoredRelease === "string")
	)
		throw new Error("Unknown settings");
	settings.protectedChannels = channels(data.protectedChannels);
	settings.ignoredRelease = data.ignoredRelease;
	if (data.version === 2) {
		if (!isRecord(data.accounts)) throw new Error("Invalid accounts");
		for (const [account, policy] of Object.entries(data.accounts)) {
			if (!isChannelId(account) || !isRecord(policy))
				throw new Error("Invalid policy");
			settings.accounts[account] = {
				protectedChannels: channels(policy.protectedChannels),
				manualLocks: channels(policy.manualLocks)
			};
		}
	}
	return { settings, legacy: false };
}

export class ChannelStore {
	private settings = fresh();
	private pendingWrite?: Settings;
	private readonly keys = new Map<string, CryptoKey>();
	private generation = 0;
	private vault?: Vault;
	private owner = "";
	private state:
		| "loading"
		| "ready"
		| "legacy"
		| "invalid"
		| "missing"
		| "unavailable"
		| "write-error" = "loading";
	vaultError = false;

	get account() {
		return this.owner;
	}
	get status() {
		return this.owner === getAccountId() ? this.state : "unavailable";
	}
	get mode() {
		return this.vault?.mode ?? "automatic";
	}
	get sendingPaused() {
		return (
			this.status !== "ready" ||
			(this.vaultError && !this.settings.accounts[this.owner])
		);
	}
	get vaultLocked() {
		return this.vault?.locked ?? false;
	}
	saved(id: string) {
		return this.vault?.has(id) ?? false;
	}

	async load() {
		this.clear();
		const generation = this.generation;
		const account = (this.owner = getAccountId());
		const current = () =>
			generation === this.generation && account === getAccountId();
		if (!account) {
			this.state = "unavailable";
			return;
		}
		let raw: unknown;
		try {
			raw = await BdApi.Data.load(PLUGIN, "state");
		} catch {
			if (current()) this.state = "unavailable";
			return;
		}
		if (!current()) return;
		try {
			const { settings, legacy } = readSettings(raw);
			this.settings = settings;
			if (legacy) {
				this.state = "legacy";
				return;
			}
		} catch {
			this.state = "invalid";
			return;
		}
		const vault = (this.vault = new Vault(account, current));
		try {
			await vault.load();
			if (!current()) return;
			// The settings file can disappear independently of IndexedDB. A
			// surviving vault is evidence that this isn't a clean install.
			if (!this.settings.accounts[account] && vault.channels.length) {
				this.settings.accounts[account] = {
					protectedChannels: [
						...new Set([
							...this.settings.protectedChannels,
							...vault.channels
						])
					],
					manualLocks: vault.channels
				};
				this.state = "missing";
				return;
			}
			if (!vault.locked) await this.restore(vault);
		} catch {
			if (current()) this.failVault();
		}
		if (current()) this.state = "ready";
	}

	clear() {
		this.generation++;
		this.pendingWrite = undefined;
		this.keys.clear();
		this.vault = undefined;
		this.vaultError = false;
		this.settings = fresh();
		this.owner = "";
		this.state = "loading";
	}

	private failVault() {
		this.keys.clear();
		this.vaultError = true;
	}

	private get policy(): Policy {
		return (
			this.settings.accounts[this.owner] ?? {
				protectedChannels: this.settings.protectedChannels,
				manualLocks: []
			}
		);
	}

	get ignoredRelease() {
		return this.settings.ignoredRelease;
	}
	get hasProtectedChats() {
		return this.policy.protectedChannels.length > 0;
	}
	protected(id: string) {
		return this.policy.protectedChannels.includes(id);
	}
	manual(id: string) {
		return this.policy.manualLocks.includes(id);
	}
	key(id: string) {
		const key = this.keys.get(id);
		if (
			key &&
			this.status === "ready" &&
			!this.vaultError &&
			!this.vaultLocked &&
			this.protected(id) &&
			!this.manual(id)
		)
			return key;
	}

	private async restore(vault: Vault) {
		const keys = new Map<string, CryptoKey>();
		for (const id of this.policy.protectedChannels) {
			if (vault.has(id) && !this.manual(id))
				keys.set(id, await importPassphrase(await vault.read(id)));
		}
		if (vault !== this.vault || this.owner !== getAccountId()) return;
		this.keys.clear();
		for (const [id, key] of keys) this.keys.set(id, key);
	}

	// Only an explicit user action may replace a legacy or unreadable record.
	async recover() {
		const status = this.status;
		if (status !== "legacy" && status !== "invalid" && status !== "missing")
			return false;
		if (!this.write(status === "invalid" ? fresh() : this.settings)) return false;
		await this.load();
		return this.status === "ready";
	}

	async retry() {
		// A failed BetterDiscord save may have updated its cache. Reissue
		// the requested write before reading the account back.
		if (
			this.status === "write-error" &&
			this.pendingWrite &&
			!this.write(this.pendingWrite)
		)
			return;
		await this.load();
	}

	dismiss(version: string) {
		return (
			this.status === "ready" &&
			this.write({ ...this.settings, ignoredRelease: version })
		);
	}

	private activeVault() {
		if (this.status !== "ready" || !this.vault || this.vaultError)
			throw new Error("Vault unavailable");
		return this.vault;
	}

	async unlockVault(password: string) {
		const vault = this.activeVault();
		await vault.unlock(password);
		try {
			await this.restore(vault);
		} catch {
			if (this.vault === vault) this.failVault();
			throw new Error("Unable to restore vault");
		}
	}

	async changeMode(password: string) {
		await this.activeVault().changeMode(password);
	}

	async resetVault() {
		const vault = this.vault;
		if (this.status !== "ready" || !vault) throw new Error("Vault unavailable");
		await vault.reset();
		if (vault === this.vault) {
			this.keys.clear();
			this.vaultError = false;
		}
	}

	async password(id: string) {
		const key = this.key(id);
		if (!key) throw new Error("Chat locked");
		const value = await this.activeVault().read(id);
		if (this.key(id) !== key) throw new Error("Chat changed");
		return value;
	}

	private async save(id: string, value: string | undefined) {
		const vault = this.activeVault();
		try {
			await vault.save(id, value);
		} catch {
			if (this.vault === vault) this.failVault();
			throw new Error("Unable to save vault");
		}
	}

	async unlock(id: string, value?: string, current = () => true) {
		const vault = this.activeVault();
		if (!isChannelId(id) || vault.locked) throw new Error("Unable to unlock chat");
		const key = await importPassphrase(value ?? (await vault.read(id)));
		if (this.activeVault() !== vault || !current()) return;
		// Persist protection first. An interrupted first save must leave the
		// chat locked rather than allowing an unencrypted send.
		if (
			(!this.settings.accounts[this.owner] || !this.protected(id)) &&
			!this.updatePolicy({
				protectedChannels: [...new Set([...this.policy.protectedChannels, id])]
			})
		)
			return;
		if (value !== undefined) await this.save(id, value);
		if (this.activeVault() !== vault) return;
		if (
			this.manual(id) &&
			!this.updatePolicy({
				manualLocks: this.policy.manualLocks.filter((channel) => channel !== id)
			})
		)
			return;
		this.keys.set(id, key);
	}

	// Explicitly unlocking a protected chat may clear its manual lock.
	// Re-enabling protection on an off chat must preserve that lock.
	useSaved(id: string, current: () => boolean) {
		return this.protected(id)
			? this.unlock(id, undefined, current)
			: this.enable(id, current);
	}

	async enable(id: string, current = () => true) {
		// A silent toggle has no open dialog to guard a fast send. Persist
		// protection before reading the password, even if the read fails.
		if (!isChannelId(id) || !this.saved(id)) throw new Error("Password unavailable");
		if (
			!this.protected(id) &&
			!this.updatePolicy({
				protectedChannels: [...this.policy.protectedChannels, id]
			})
		)
			return;
		if (!this.manual(id)) await this.unlock(id, undefined, current);
	}

	lock(id: string) {
		if (!this.key(id)) return false;
		this.keys.delete(id);
		return this.updatePolicy({ manualLocks: [...this.policy.manualLocks, id] });
	}

	async forget(id: string) {
		if (!this.saved(id)) return;
		await this.save(id, undefined);
		this.keys.delete(id);
	}

	disable(id: string) {
		if (!this.protected(id)) return false;
		this.keys.delete(id);
		return this.updatePolicy({
			protectedChannels: this.policy.protectedChannels.filter(
				(channel) => channel !== id
			)
		});
	}

	private updatePolicy(changes: Partial<Policy>) {
		if (this.status !== "ready") return false;
		return this.write({
			...this.settings,
			accounts: {
				...this.settings.accounts,
				[this.owner]: { ...this.policy, ...changes }
			}
		});
	}

	private write(next: Settings) {
		try {
			const value = JSON.stringify(next);
			BdApi.Data.save(PLUGIN, "state", value);
			if (BdApi.Data.load(PLUGIN, "state") !== value)
				throw new Error("Save failed");
			this.settings = next;
			return true;
		} catch {
			this.keys.clear();
			this.pendingWrite = next;
			this.state = "write-error";
			return false;
		}
	}
}
