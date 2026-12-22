// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ChannelStore } from "../src/state/store";

let record: unknown;
const data = {
	load: vi.fn(() => record),
	save: vi.fn((_name: string, _key: string, value: string) => {
		record = value;
	})
};
const first = {} as CryptoKey,
	second = {} as CryptoKey;
let store: ChannelStore;
beforeEach(() => {
	record = undefined;
	store = new ChannelStore();
	vi.stubGlobal("BdApi", { Data: data });
});
afterEach(() => {
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

it("H1/M2 keeps independent chat keys, stores only lock settings and forgets keys on restart", async () => {
	await store.load();
	expect(store.unlock("11", first)).toBe(true);
	expect(store.protected("22")).toBe(false);
	expect(store.key("22")).toBeUndefined();
	store.unlock("22", second);
	store.forget("22");
	expect(store.protected("22")).toBe(true);
	expect(store.key("11")).toBe(first);
	store.disable("22");
	expect(store.protected("11")).toBe(true);
	expect(store.protected("33")).toBe(false);
	expect(data.save).toHaveBeenCalledWith(
		"Encryption",
		"state",
		JSON.stringify({ version: 1, protectedChannels: ["11"], ignoredRelease: null })
	);
	store.clear();
	await store.load();
	expect(store.key("11")).toBeUndefined();
	expect(store.protected("11")).toBe(true);
	expect(store.protected("22")).toBe(false);
});

it("H4/M2 requires consent before replacing legacy secrets and excludes old runtime configuration", async () => {
	record = JSON.stringify({
		version: 0,
		state: {
			channel: {
				"11": { password: "old", enabled: true },
				"22": { password: "other", enabled: false }
			},
			config: { version: { current: "0.0.1" } }
		}
	});
	await store.load();
	expect(store.status).toBe("legacy");
	expect(store.unlock("33", first)).toBe(false);
	expect(store.dismiss("9.0.0")).toBe(false);
	expect(data.save).not.toHaveBeenCalled();
	expect(store.recover()).toBe(true);
	expect(JSON.parse(record as string)).toEqual({
		version: 1,
		protectedChannels: ["11"],
		ignoredRelease: null
	});
});

it.each([
	"incomplete JSON",
	JSON.stringify({ version: 3 }),
	JSON.stringify({ version: 1, protectedChannels: [null], ignoredRelease: null }),
	JSON.stringify({ version: 0, state: { channel: { "11": { enabled: "yes" } } } })
])("H4 preserves unreadable data until confirmed reset (%s)", async (raw) => {
	record = raw;
	await store.load();
	expect(store.status).toBe("invalid");
	expect(store.unlock("11", first)).toBe(false);
	expect(store.disable("11")).toBe(false);
	expect(store.dismiss("5.0.0")).toBe(false);
	expect(record).toBe(raw);
	expect(data.save).not.toHaveBeenCalled();
	expect(store.recover()).toBe(true);
	expect(store.status).toBe("ready");
	expect(store.protected("11")).toBe(false);
});

it("H4 distinguishes a failed read from first install and a failed write from a saved change", async () => {
	data.load.mockImplementationOnce(() => {
		throw new Error("unavailable");
	});
	await store.load();
	expect(store.status).toBe("unavailable");
	expect(store.recover()).toBe(false);
	expect(data.save).not.toHaveBeenCalled();
	await store.load();
	store.unlock("11", first);
	data.save.mockImplementationOnce(() => {
		throw new Error("failed");
	});
	expect(store.disable("11")).toBe(false);
	expect(store.key("11")).toBeUndefined();
	expect(store.status).toBe("write-error");
	await store.load();
	expect(store.protected("11")).toBe(true);
	data.save.mockImplementationOnce(() => {});
	expect(store.disable("11")).toBe(false);
	expect(store.status).toBe("write-error");
});

it("M6 ignores a delayed storage read after stop", async () => {
	let resolve!: (record: unknown) => void;
	record = new Promise((r) => (resolve = r));
	const loading = store.load();
	store.clear();
	resolve({ version: 1, protectedChannels: ["11"], ignoredRelease: null });
	await loading;
	expect(store.protected("11")).toBe(false);
	expect(store.status).not.toBe("ready");
});
