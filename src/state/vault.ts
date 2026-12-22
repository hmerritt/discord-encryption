import { MIN_PASSPHRASE, importPassphrase } from "../lib/crypto";
import { isChannelId } from "../lib/helpers";
import { accessVault } from "./vaultStorage";

type Bytes = Uint8Array<ArrayBuffer>;
type Sealed = { iv: Bytes; data: ArrayBuffer };
type Access = { mode: "automatic"; key: CryptoKey } | { mode: "master"; salt: Bytes };
type VaultRecord = Access & {
	version: 1;
	revision: string;
	check: Sealed;
	entries: Record<string, Sealed>;
};

const random = (size: number) => window.crypto.getRandomValues(new Uint8Array(size));
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function validate(value: unknown): asserts value is VaultRecord {
	const v = value as VaultRecord;
	if (
		!v ||
		v.version !== 1 ||
		typeof v.revision !== "string" ||
		!v.entries ||
		typeof v.entries !== "object" ||
		Array.isArray(v.entries) ||
		!Object.keys(v.entries).every(isChannelId) ||
		(v.mode === "automatic"
			? v.key?.extractable !== false ||
				v.key.algorithm.name !== "AES-GCM" ||
				v.key.usages.length !== 2 ||
				!v.key.usages.includes("encrypt") ||
				!v.key.usages.includes("decrypt")
			: v.mode !== "master" || "key" in v || v.salt?.byteLength !== 16)
	)
		throw new Error("Invalid vault");
	for (const box of [v.check, ...Object.values(v.entries)]) {
		if (box?.iv?.byteLength !== 12 || !(box.data?.byteLength >= 16))
			throw new Error("Invalid vault entry");
	}
}

async function masterKey(password: string, salt: Bytes) {
	return window.crypto.subtle.deriveKey(
		{ name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" },
		await importPassphrase(password),
		{ name: "AES-GCM", length: 256 },
		false,
		["encrypt", "decrypt"]
	);
}

function params(iv: Bytes, context: string[]) {
	return {
		name: "AES-GCM",
		iv,
		additionalData: encoder.encode(JSON.stringify(["Encryption/vault/1", ...context]))
	};
}

async function seal(key: CryptoKey, context: string[], value: string): Promise<Sealed> {
	const iv = random(12);
	const bytes = encoder.encode(value);
	try {
		return {
			iv,
			data: await window.crypto.subtle.encrypt(params(iv, context), key, bytes)
		};
	} finally {
		bytes.fill(0);
	}
}

async function unseal(key: CryptoKey, context: string[], box: Sealed) {
	const clear = new Uint8Array(
		await window.crypto.subtle.decrypt(params(box.iv, context), key, box.data)
	);
	try {
		return decoder.decode(clear);
	} finally {
		clear.fill(0);
	}
}

// Authenticate the index even when the vault has no passwords or every chat
// is locked. Each password is independently bound to its account and chat.
const indexContext = (account: string, record: Omit<VaultRecord, "check">) => [
	account,
	"index",
	record.mode,
	record.revision,
	...Object.keys(record.entries).sort()
];

export class Vault {
	private record?: VaultRecord;
	private key?: CryptoKey;

	constructor(
		private account: string,
		private current: () => boolean
	) {}

	get mode() {
		return this.record?.mode ?? "automatic";
	}
	get locked() {
		return !!this.record && !this.key;
	}
	get channels() {
		return Object.keys(this.record?.entries ?? {});
	}
	has(id: string) {
		return isChannelId(id) && !!this.record?.entries[id];
	}

	private checkSession() {
		if (!this.current() || !isChannelId(this.account))
			throw new Error("Session changed");
	}

	async load() {
		this.checkSession();
		const stored = await accessVault(this.account);
		this.checkSession();
		if (stored === undefined) return;
		validate(stored);
		this.record = stored;
		if (stored.mode === "automatic") {
			await unseal(stored.key, indexContext(this.account, stored), stored.check);
			this.checkSession();
			this.key = stored.key;
		}
	}

	private async verify(password: string) {
		const record = this.record;
		if (record?.mode !== "master") throw new Error("No master password");
		const key = await masterKey(password, record.salt);
		await unseal(key, indexContext(this.account, record), record.check);
		this.checkSession();
		if (this.record !== record) throw new Error("Vault changed");
		return key;
	}

	async unlock(password: string) {
		this.key = await this.verify(password);
	}

	async read(id: string) {
		this.checkSession();
		const record = this.record;
		const key = this.key;
		if (!record || !key || !this.has(id)) throw new Error("Password unavailable");
		const value = await unseal(key, [this.account, id], record.entries[id]);
		this.checkSession();
		if (this.record !== record || value.trim().length < MIN_PASSPHRASE)
			throw new Error("Password unavailable");
		return value;
	}

	// Re-read inside the transaction so another window or a late callback
	// cannot silently replace a newer save. Publish only after commit.
	private async commit(
		previous: VaultRecord | undefined,
		access: Access,
		key: CryptoKey,
		entries: Record<string, Sealed>
	) {
		const header = {
			version: 1 as const,
			revision: window.crypto.randomUUID(),
			...access,
			entries
		};
		const check = await seal(key, indexContext(this.account, header), "");
		const next: VaultRecord = { ...header, check };
		await unseal(key, indexContext(this.account, next), check);
		this.checkSession();
		await accessVault(this.account, (stored) => {
			this.checkSession();
			if (stored !== undefined) validate(stored);
			if ((stored as VaultRecord | undefined)?.revision !== previous?.revision)
				throw new Error("Vault changed");
			return next;
		});
		this.checkSession();
		this.record = next;
		this.key = key;
	}

	private automaticKey() {
		return window.crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
			"encrypt",
			"decrypt"
		]);
	}

	async save(id: string, value: string | undefined) {
		this.checkSession();
		if (this.locked || !isChannelId(id)) throw new Error("Vault unavailable");
		const previous = this.record;
		const key = this.key ?? (await this.automaticKey());
		const access: Access =
			previous?.mode === "master"
				? { mode: "master", salt: previous.salt }
				: { mode: "automatic", key };
		const entries = { ...previous?.entries };
		if (value === undefined) delete entries[id];
		else {
			if (value.trim().length < MIN_PASSPHRASE) throw new Error("Invalid password");
			entries[id] = await seal(key, [this.account, id], value);
		}
		await this.commit(previous, access, key, entries);
	}

	async changeMode(password: string) {
		this.checkSession();
		const previous = this.record;
		const removing = previous?.mode === "master";
		if (removing) await this.verify(password);
		const salt = random(16);
		const key = removing
			? await this.automaticKey()
			: await masterKey(password, salt);
		const access: Access = removing
			? { mode: "automatic", key }
			: { mode: "master", salt };
		const entries: Record<string, Sealed> = {};
		for (const id of Object.keys(previous?.entries ?? {})) {
			const value = await this.read(id);
			const context = [this.account, id];
			entries[id] = await seal(key, context, value);
			if ((await unseal(key, context, entries[id])) !== value)
				throw new Error("Conversion failed");
		}
		await this.commit(previous, access, key, entries);
	}

	async reset() {
		this.checkSession();
		const previous = this.record;
		await accessVault(this.account, (stored) => {
			this.checkSession();
			if (
				previous &&
				stored !== undefined &&
				(stored as VaultRecord).revision !== previous.revision
			)
				throw new Error("Vault changed");
			return undefined;
		});
		this.checkSession();
		this.record = undefined;
		this.key = undefined;
	}
}
