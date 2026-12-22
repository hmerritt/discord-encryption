import { PLUGIN } from "../config";
import { isChannelId } from "../lib/helpers";

type Settings = {
	version: 1;
	protectedChannels: string[];
	ignoredRelease: string | null;
};

const fresh = (): Settings => ({
	version: 1,
	protectedChannels: [],
	ignoredRelease: null
});
const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

function readSettings(raw: unknown): { settings: Settings; legacy: boolean } {
	if (raw == null) return { settings: fresh(), legacy: false };
	const data: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
	if (!isRecord(data)) throw new Error("Invalid settings");
	if (data.version === 0 && isRecord(data.state) && isRecord(data.state.channel)) {
		// Carry forward only the protection policy. Never hydrate secrets or runtime config.
		const settings = fresh();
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
		data.version !== 1 ||
		!Array.isArray(data.protectedChannels) ||
		!data.protectedChannels.every(isChannelId) ||
		!(data.ignoredRelease === null || typeof data.ignoredRelease === "string")
	)
		throw new Error("Unknown settings");
	return {
		settings: {
			version: 1,
			protectedChannels: [...data.protectedChannels],
			ignoredRelease: data.ignoredRelease
		},
		legacy: false
	};
}

export class ChannelStore {
	private settings = fresh();
	private readonly keys = new Map<string, CryptoKey>();
	private generation = 0;
	status: "loading" | "ready" | "legacy" | "invalid" | "unavailable" | "write-error" =
		"loading";

	async load() {
		const generation = ++this.generation;
		this.status = "loading";
		this.keys.clear();
		let raw: unknown;
		try {
			raw = await BdApi.Data.load(PLUGIN, "state");
		} catch {
			if (generation === this.generation) this.status = "unavailable";
			return;
		}
		if (generation !== this.generation) return;
		try {
			const { settings, legacy } = readSettings(raw);
			this.settings = settings;
			this.status = legacy ? "legacy" : "ready";
		} catch {
			this.status = "invalid";
		}
	}

	clear() {
		this.generation++;
		this.keys.clear();
		this.settings = fresh();
		this.status = "loading";
	}

	get ignoredRelease() {
		return this.settings.ignoredRelease;
	}
	get hasProtectedChats() {
		return this.settings.protectedChannels.length > 0;
	}
	protected(id: string) {
		return this.settings.protectedChannels.includes(id);
	}
	key(id: string) {
		return this.status === "ready" ? this.keys.get(id) : undefined;
	}

	// Only an explicit user action may replace a legacy or unreadable record.
	recover() {
		if (this.status === "legacy") return this.write(this.settings);
		if (this.status === "invalid") return this.write(fresh());
		return false;
	}

	dismiss(version: string) {
		return (
			this.status === "ready" &&
			this.write({ ...this.settings, ignoredRelease: version })
		);
	}

	unlock(id: string, key: CryptoKey) {
		if (this.status !== "ready" || !isChannelId(id)) return false;
		if (
			!this.protected(id) &&
			!this.write({
				...this.settings,
				protectedChannels: [...this.settings.protectedChannels, id]
			})
		)
			return false;
		this.keys.set(id, key);
		return true;
	}

	forget(id: string) {
		this.keys.delete(id);
	}

	disable(id: string) {
		if (this.status !== "ready" || !this.protected(id)) return false;
		if (
			!this.write({
				...this.settings,
				protectedChannels: this.settings.protectedChannels.filter(
					(channel) => channel !== id
				)
			})
		)
			return false;
		this.keys.delete(id);
		return true;
	}

	private write(next: Settings) {
		// BetterDiscord's Data API is synchronous. Verify writes before changing the lock.
		try {
			const value = JSON.stringify(next);
			BdApi.Data.save(PLUGIN, "state", value);
			if (BdApi.Data.load(PLUGIN, "state") !== value)
				throw new Error("Save failed");
			this.settings = next;
			this.status = "ready";
			return true;
		} catch {
			this.keys.clear();
			this.status = "write-error";
			return false;
		}
	}
}
