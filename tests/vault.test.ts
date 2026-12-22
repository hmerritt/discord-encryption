// @vitest-environment jsdom
import { IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Vault } from "../src/state/vault";
import { accessVault } from "../src/state/vaultStorage";
import { profile } from "./profile";

const first = "  synthetic chat 🔒  ";
const second = "other chat secret";
const master = "synthetic master password";
const snapshot = async (account = "101") =>
	(await accessVault(account)) as {
		mode: string;
		revision: string;
		key?: CryptoKey;
		salt?: Uint8Array;
		entries: Record<string, { iv: Uint8Array; data: ArrayBuffer }>;
	};
const readVault = async (account = "101") => {
	const vault = new Vault(account, () => true);
	await vault.load();
	return vault;
};

beforeEach(() => {
	profile();
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("persists a non-exportable automatic key and randomized, separately encrypted chat passwords", async () => {
	const vault = await readVault();
	expect(await snapshot()).toBeUndefined();
	await vault.save("11", first);
	await vault.save("22", first);
	const before = await snapshot();
	expect(before.key?.extractable).toBe(false);
	expect(before.key?.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
	expect(before.entries["11"].iv).not.toEqual(before.entries["22"].iv);
	expect(new Uint8Array(before.entries["11"].data)).not.toEqual(
		new Uint8Array(before.entries["22"].data)
	);
	expect(JSON.stringify(before)).not.toContain("synthetic");
	expect(new TextDecoder().decode(before.entries["11"].data)).not.toContain(
		"synthetic"
	);
	await vault.save("11", first);
	expect((await snapshot()).entries["11"].iv).not.toEqual(before.entries["11"].iv);
	const restarted = await readVault();
	expect(await restarted.read("11")).toBe(first);
	await restarted.save("11", second);
	expect(await (await readVault()).read("11")).toBe(second);
	expect(await restarted.read("22")).toBe(first);
});

it("removes automatic access, rejects wrong master passwords without erasing anything and verifies before changing back", async () => {
	const vault = await readVault();
	await vault.save("11", first);
	await vault.changeMode(master);
	const record = await snapshot();
	expect(record.mode).toBe("master");
	expect(record).not.toHaveProperty("key");
	expect(record.salt?.byteLength).toBe(16);
	expect(JSON.stringify(record)).not.toContain("synthetic");
	await vault.save("22", second);
	const restarted = await readVault();
	expect(restarted.locked).toBe(true);
	await expect(restarted.read("11")).rejects.toThrow();
	await expect(restarted.save("11", second)).rejects.toThrow();
	for (let i = 0; i < 3; i++)
		await expect(restarted.unlock("incorrect master")).rejects.toThrow();
	expect(restarted.locked).toBe(true);
	await restarted.unlock(master);
	expect(await restarted.read("11")).toBe(first);
	expect(await restarted.read("22")).toBe(second);
	await expect(restarted.changeMode("incorrect master")).rejects.toThrow();
	expect((await snapshot()).mode).toBe("master");
	await restarted.changeMode(master);
	const automatic = await readVault();
	expect(automatic.locked).toBe(false);
	expect((await snapshot()).key?.extractable).toBe(false);
	expect(await automatic.read("11")).toBe(first);
	expect(await automatic.read("22")).toBe(second);
});

it("authenticates an empty vault and never stores the master password as a chat secret", async () => {
	const vault = await readVault();
	await vault.changeMode(master);
	const reopened = await readVault();
	await expect(reopened.unlock(first)).rejects.toThrow();
	await reopened.unlock(master);
	expect(reopened.has("11")).toBe(false);
	await reopened.save("11", second);
	expect(await reopened.read("11")).toBe(second);
});

it("aborts a failed change in either direction without replacing the last successful save", async () => {
	const vault = await readVault();
	await vault.save("11", first);
	const put = vi.spyOn(IDBObjectStore.prototype, "put");
	for (const mode of ["automatic", "master"]) {
		const revision = (await snapshot()).revision;
		put.mockImplementationOnce(() => {
			throw new Error("Storage full");
		});
		await expect(vault.changeMode(master)).rejects.toThrow();
		expect((await snapshot()).revision).toBe(revision);
		expect(vault.mode).toBe(mode);
		const reopened = await readVault();
		if (reopened.locked) await reopened.unlock(master);
		expect(await reopened.read("11")).toBe(first);
		await vault.changeMode(master);
	}
});

it("rejects corrupt records, cross-account copies and swapped chat entries", async () => {
	const vault = await readVault();
	await vault.save("11", first);
	await vault.save("22", second);
	const original = await snapshot();
	await accessVault("202", () => original);
	await expect(readVault("202")).rejects.toThrow();
	await accessVault("101", () => ({
		...original,
		entries: { "11": original.entries["22"], "22": original.entries["11"] }
	}));
	const swapped = await readVault();
	await expect(swapped.read("11")).rejects.toThrow();
	await expect(swapped.changeMode(master)).rejects.toThrow();
	await accessVault("101", () => ({ ...original, entries: {} }));
	await expect(readVault()).rejects.toThrow();
	await accessVault("101", () => ({ version: 5 }));
	await expect(readVault()).rejects.toThrow();
});

it("rejects stale saves from a previous snapshot and work finishing after session teardown", async () => {
	const a = await readVault();
	const b = await readVault();
	await a.save("11", first);
	await expect(b.save("11", second)).rejects.toThrow();
	let current = true;
	const oldSession = new Vault("101", () => current);
	await oldSession.load();
	const saving = oldSession.save("11", second);
	current = false;
	await expect(saving).rejects.toThrow();
	await expect(oldSession.read("11")).rejects.toThrow();
	expect(await (await readVault()).read("11")).toBe(first);
});

it("keeps saved passwords on a failed reset and rejects reset of a newer snapshot", async () => {
	const vault = await readVault();
	await vault.save("11", first);
	vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementationOnce(() => {
		throw new Error("failed");
	});
	await expect(vault.reset()).rejects.toThrow();
	expect(await vault.read("11")).toBe(first);
	const newer = await readVault();
	await newer.save("11", second);
	await expect(vault.reset()).rejects.toThrow();
	expect(await (await readVault()).read("11")).toBe(second);
});
