// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ChannelStore } from "../src/state/store";
import { profile } from "./profile";

let record: unknown;
const data = {
	load: vi.fn(() => record),
	save: vi.fn((_name: string, _key: string, value: string) => {
		record = value;
	})
};
const first = "first synthetic password",
	second = "second synthetic password";
let client: ReturnType<typeof profile>;
let store: ChannelStore;
beforeEach(() => {
	record = undefined;
	store = new ChannelStore();
	client = profile();
	vi.stubGlobal("BdApi", { Data: data, Webpack: { getStore: client.getStore } });
});
afterEach(() => {
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

it("H1/M2 keeps independent chat keys, stores only lock settings and restores saved chats on restart", async () => {
	await store.load();
	await store.unlock("11", first);
	const initial = store.key("11");
	expect(initial?.extractable).toBe(false);
	expect(store.protected("22")).toBe(false);
	expect(store.key("22")).toBeUndefined();
	await store.unlock("22", second);
	await store.forget("22");
	expect(store.protected("22")).toBe(true);
	expect(store.key("11")).toBe(initial);
	store.disable("22");
	expect(store.protected("11")).toBe(true);
	expect(store.protected("33")).toBe(false);
	expect(JSON.parse(record as string)).toEqual({
		version: 2,
		protectedChannels: [],
		accounts: {
			"101": { protectedChannels: ["11"], manualLocks: [] }
		},
		ignoredRelease: null
	});
	store.clear();
	expect(store.key("11")).toBeUndefined();
	await store.load();
	expect(store.key("11")).not.toBe(initial);
	expect(await store.password("11")).toBe(first);
	expect(store.saved("22")).toBe(false);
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
	await expect(store.unlock("33", first)).rejects.toThrow();
	expect(store.dismiss("9.0.0")).toBe(false);
	expect(data.save).not.toHaveBeenCalled();
	expect(await store.recover()).toBe(true);
	expect(JSON.parse(record as string)).toEqual({
		version: 2,
		accounts: {},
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
	await expect(store.unlock("11", first)).rejects.toThrow();
	expect(store.disable("11")).toBe(false);
	expect(store.dismiss("5.0.0")).toBe(false);
	expect(record).toBe(raw);
	expect(data.save).not.toHaveBeenCalled();
	expect(await store.recover()).toBe(true);
	expect(store.status).toBe("ready");
	expect(store.protected("11")).toBe(false);
});

it("H4 distinguishes a failed read from first install and a failed write from a saved change", async () => {
	data.load.mockImplementationOnce(() => {
		throw new Error("unavailable");
	});
	await store.load();
	expect(store.status).toBe("unavailable");
	expect(await store.recover()).toBe(false);
	expect(data.save).not.toHaveBeenCalled();
	await store.load();
	await store.unlock("11", first);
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

it("inherits version 4.0 protections for each account without copying secrets or silently turning them off", async () => {
	record = JSON.stringify({
		version: 1,
		protectedChannels: ["11"],
		ignoredRelease: "4.2.0"
	});
	await store.load();
	expect(store.protected("11")).toBe(true);
	expect(store.key("11")).toBeUndefined();
	expect(store.ignoredRelease).toBe("4.2.0");
	expect(data.save).not.toHaveBeenCalled();
	await store.unlock("11", first);
	store.disable("11");
	client.switchAccount("202");
	await store.load();
	expect(store.protected("11")).toBe(true);
	expect(store.saved("11")).toBe(false);
	await store.unlock("11", second);
	client.switchAccount("101");
	await store.load();
	expect(store.protected("11")).toBe(false);
	await store.enable("11");
	expect(await store.password("11")).toBe(first);
});

it("respects manual locks across restarts, toggling protection and entering the master password", async () => {
	await store.load();
	await store.unlock("11", first);
	await store.unlock("22", second);
	expect(store.lock("11")).toBe(true);
	expect(store.saved("11")).toBe(true);
	await expect(store.password("11")).rejects.toThrow();
	store.disable("11");
	await store.load();
	expect(store.manual("11")).toBe(true);
	expect(store.protected("11")).toBe(false);
	await store.enable("11");
	expect(store.protected("11")).toBe(true);
	expect(store.key("11")).toBeUndefined();
	await store.changeMode("synthetic vault password");
	await store.load();
	expect(store.vaultLocked).toBe(true);
	expect(store.key("22")).toBeUndefined();
	await store.unlockVault("synthetic vault password");
	expect(await store.password("22")).toBe(second);
	expect(store.key("11")).toBeUndefined();
	await store.unlock("11");
	expect(await store.password("11")).toBe(first);
	expect(store.manual("11")).toBe(false);
	await store.load();
	await store.unlockVault("synthetic vault password");
	expect(await store.password("11")).toBe(first);
});

it("deletes only the selected password and preserves both on and off protection settings", async () => {
	await store.load();
	await store.unlock("11", first);
	await store.unlock("22", second);
	store.disable("22");
	await store.forget("11");
	await store.load();
	expect(store.saved("11")).toBe(false);
	expect(store.protected("11")).toBe(true);
	expect(store.key("11")).toBeUndefined();
	expect(store.saved("22")).toBe(true);
	expect(store.key("22")).toBeUndefined();
	await store.enable("22");
	expect(await store.password("22")).toBe(second);
	store.disable("22");
	await store.forget("22");
	await store.load();
	expect(store.saved("22")).toBe(false);
	expect(store.protected("22")).toBe(false);
});

it("resets a locked vault for the current account alone and preserves manual locks and disabled chats", async () => {
	await store.load();
	await store.unlock("11", first);
	client.switchAccount("202");
	expect(store.status).not.toBe("ready");
	expect(store.key("11")).toBeUndefined();
	await store.load();
	expect(store.saved("11")).toBe(false);
	await store.unlock("11", second);
	await store.unlock("22", first);
	await store.unlock("33", second);
	store.lock("11");
	store.disable("22");
	await store.changeMode("synthetic vault password");
	await store.load();
	expect(store.vaultLocked).toBe(true);
	await store.resetVault();
	await store.load();
	expect(store.mode).toBe("automatic");
	for (const id of ["11", "22", "33"]) {
		expect(store.saved(id)).toBe(false);
		expect(store.key(id)).toBeUndefined();
	}
	expect(store.protected("11")).toBe(true);
	expect(store.manual("11")).toBe(true);
	expect(store.protected("22")).toBe(false);
	expect(store.protected("33")).toBe(true);
	await store.unlock("11", second);
	expect(store.manual("11")).toBe(false);
	client.switchAccount("101");
	await store.load();
	expect(await store.password("11")).toBe(first);
});

it("never opens a shared fallback vault without a current Discord user", async () => {
	client.switchAccount("");
	await store.load();
	expect(store.status).toBe("unavailable");
	await expect(store.unlock("11", first)).rejects.toThrow();
	expect(data.save).not.toHaveBeenCalled();
});

it("keeps protection and manual locks when the local vault is lost", async () => {
	await store.load();
	await store.unlock("11", first);
	await store.unlock("22", second);
	store.lock("22");
	client = profile();
	BdApi.Webpack.getStore = client.getStore;
	await store.load();
	expect(store.key("11")).toBeUndefined();
	expect(store.protected("11")).toBe(true);
	expect(store.manual("22")).toBe(true);
	await store.unlock("11", first);
	expect(await store.password("11")).toBe(first);
});

it("retries a failed manual lock write even when BetterDiscord's cache has already changed", async () => {
	await store.load();
	await store.unlock("11", first);
	data.save.mockImplementationOnce((_name, _key, next) => {
		record = next;
		throw new Error("Storage unavailable");
	});
	expect(store.lock("11")).toBe(false);
	expect(store.status).toBe("write-error");
	expect(store.key("11")).toBeUndefined();
	const before = data.save.mock.calls.length;
	await store.retry();
	expect(data.save.mock.calls).toHaveLength(before + 1);
	expect(store.status).toBe("ready");
	expect(store.manual("11")).toBe(true);
	expect(store.key("11")).toBeUndefined();
});
