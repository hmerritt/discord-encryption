// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import Encryption from "../src";
import { PREFIX, decrypt, importPassphrase, maxBytes } from "../src/lib/crypto";
import { profile } from "./profile";

vi.hoisted(() => {
	// The build replaces these static template tags before packaging.
	Object.assign(globalThis, { html: String.raw, css: String.raw });
});

type Hook = Parameters<typeof BdApi.Patcher.instead>[3];
let hooks: Record<string, (...params: Parameters<Hook>) => Promise<any[]>>;
let plugin: Encryption;
let client: ReturnType<typeof profile>;
let saved: unknown;
const secret = "a synthetic passphrase";
const toast = vi.fn();
const original = vi.fn((...args: any[]) => args);
const actions = { sendMessage: vi.fn(), editMessage: vi.fn(), uploadFiles: vi.fn() };
const getStore = vi.fn((_name: string): any => undefined);
const install = vi.fn(
	(
		_owner: string,
		_module: object,
		method: string,
		hook: Hook
	): null | (() => void) => {
		hooks[method] = async (...params) => (await hook(...params)) as any[];
		return () => {
			delete hooks[method];
		};
	}
);
const send = (content: string, channel = "11", extra = {}) =>
	hooks.sendMessage(null, [channel, { content, ...extra }], original);
const lock = () => document.querySelector<HTMLButtonElement>(".encryptionButton")!;
const input = () =>
	document.querySelector<HTMLInputElement>('.encryptionDialog input[type="password"]')!;
const control = (label: string) =>
	Array.from(
		document.querySelectorAll<HTMLButtonElement>(".encryptionDialog button")
	).find((el) => el.textContent === label)!;
const move = (channel: string) => {
	window.history.replaceState(null, "", "/channels/@me/" + channel);
	plugin.onSwitch();
};
function fill(value: string) {
	input().value = value;
	input().dispatchEvent(new Event("input", { bubbles: true }));
}
async function unlock() {
	lock().click();
	fill(secret);
	control("Unlock").click();
	await vi.waitFor(() => expect(lock().dataset.state).toBe("on"));
}
beforeEach(() => {
	hooks = {};
	saved = undefined;
	client = profile();
	getStore.mockImplementation(client.getStore);
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => ({ ok: false }))
	);
	vi.stubGlobal("BdApi", {
		Webpack: {
			getByKeys: (name: string) => (name === "sendMessage" ? actions : null),
			getStore
		},
		UI: { showToast: toast },
		Data: {
			load: () => saved,
			save: (_name: string, _key: string, value: string) => {
				saved = value;
			}
		},
		Patcher: {
			instead: install,
			unpatchAll: () => {
				hooks = {};
			}
		}
	});
	plugin = new Encryption();
	document.body.innerHTML =
		'<main><form><div class="attachWrapper_a"></div><div role="textbox"></div></form></main><input id="search" role="textbox">';
	move("11");
});
afterEach(() => {
	plugin.stop();
	document.body.replaceChildren();
	vi.restoreAllMocks();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

it("H1/H2 updates reused and replaced controls, blocks mismatches and respects linked messages", async () => {
	await plugin.start();
	await unlock();
	const before = lock();
	window.history.replaceState(null, "", "/channels/@me/22");
	await expect(send("before the navigation hook", "22")).rejects.toThrow();
	move("22");
	expect(lock()).toBe(before);
	expect(lock().dataset.state).toBe("off");
	await expect(send("other channel", "11")).rejects.toThrow();
	expect(original).not.toHaveBeenCalled();
	await send("normal", "22");
	expect(original).toHaveBeenLastCalledWith("22", { content: "normal" });
	move("11/9999");
	expect(lock().dataset.state).toBe("on");
	await expect(send("mismatch", "22")).rejects.toThrow();
	await expect(send("unknown", "")).rejects.toThrow();
	document
		.querySelector('[class*="attachWrapper"]')!
		.replaceWith(document.createElement("aside"));
	const anchor = document.createElement("div");
	anchor.className = "attachWrapper_new";
	document.querySelector("form")!.append(anchor);
	await vi.waitFor(() => expect(lock()).not.toBe(before));
	expect(lock().dataset.state).toBe("on");
	expect(document.querySelectorAll(".encryptionButton")).toHaveLength(1);
	getStore.mockImplementation((name) =>
		name === "SelectedChannelStore"
			? { getChannelId: () => "22" }
			: client.getStore(name)
	);
	await expect(send("wrong route")).rejects.toThrow();
});

it("H3/M1/M2 keeps edits private and requires explicit confirmation, including pasted text", async () => {
	await plugin.start();
	const logs = [
		vi.spyOn(console, "log"),
		vi.spyOn(console, "warn"),
		vi.spyOn(console, "error"),
		vi.spyOn(console, "debug")
	];
	lock().click();
	expect(lock().dataset.state).toBe("off");
	await expect(send("private")).rejects.toThrow();
	fill("abc");
	expect(control("Unlock").disabled).toBe(true);
	fill(secret);
	expect(control("Unlock").disabled).toBe(false);
	expect(saved).toBeUndefined();
	control("Cancel").click();
	expect(saved).toBeUndefined();
	expect(original).not.toHaveBeenCalled();
	await unlock();
	expect(JSON.parse(saved as string)).toEqual({
		version: 2,
		protectedChannels: [],
		accounts: { "101": { protectedChannels: ["11"], manualLocks: [] } },
		ignoredRelease: null
	});
	lock().click();
	fill("a replacement secret");
	control("Cancel").click();
	const [, payload] = await send("private");
	expect(await decrypt(payload.content, await importPassphrase(secret), "11")).toBe(
		"private"
	);
	for (const spy of logs)
		expect(JSON.stringify(spy.mock.calls)).not.toMatch(
			/synthetic passphrase|replacement secret|private/
		);
	expect("logn" in window).toBe(false);
	plugin.stop();
	await plugin.start();
	expect(lock().dataset.state).toBe("on");
	const [, restored] = await send("after restart");
	expect(await decrypt(restored.content, await importPassphrase(secret), "11")).toBe(
		"after restart"
	);
	lock().click();
	control("Turn protection off").click();
	expect(lock().dataset.state).toBe("off");
});

it("H3/L2 discards stale prompt handlers, keeps unrelated focus and styles local", async () => {
	await plugin.start();
	lock().click();
	fill(secret);
	const old = input();
	const submit = control("Unlock");
	move("22");
	expect(old.value).toBe("");
	submit.click();
	expect(saved).toBeUndefined();
	const search = document.querySelector<HTMLInputElement>("#search")!;
	search.focus();
	move("11");
	expect(document.activeElement).toBe(search);
	const unrelated = document.createElement("form");
	unrelated.style.overflow = "hidden";
	unrelated.style.position = "absolute";
	document.body.append(unrelated);
	expect(getComputedStyle(unrelated).overflow).toBe("hidden");
	expect(getComputedStyle(unrelated).position).toBe("absolute");
	lock().click();
	control("Cancel").click();
	lock().click();
	await new Promise((resolve) => setTimeout(resolve, 320));
	expect(input()).toBeTruthy();
});

it("H4/M6 blocks while loading and preserves invalid data until recovery", async () => {
	let resolve!: (value: unknown) => void;
	saved = new Promise((r) => (resolve = r));
	const ready = plugin.start();
	await expect(send("wait")).rejects.toThrow();
	saved = "corrupt";
	resolve(saved);
	await ready;
	expect(lock().dataset.state).toBe("blocked");
	await expect(send("still blocked")).rejects.toThrow();
	expect(original).not.toHaveBeenCalled();
	lock().click();
	control("Cancel").click();
	expect(saved).toBe("corrupt");
	lock().click();
	control("Reset all settings").click();
	await vi.waitFor(() => expect(lock().dataset.state).toBe("off"));
});

it("M3 encrypts quoted markers and edits without mutating drafts or retrying in plaintext", async () => {
	await plugin.start();
	await unlock();
	const draft = { content: PREFIX + "quoted" };
	const [, output] = await hooks.sendMessage(null, ["11", draft], original);
	expect(output).not.toBe(draft);
	expect(output.content).not.toBe(draft.content);
	expect(await decrypt(output.content, await importPassphrase(secret), "11")).toBe(
		draft.content
	);
	const [, messageId, edited] = await hooks.editMessage(
		null,
		["11", "77", { content: "edit" }],
		original
	);
	expect(messageId).toBe("77");
	expect(edited.content.startsWith(PREFIX)).toBe(true);
	vi.stubGlobal("crypto", undefined);
	await expect(send("failure")).rejects.toThrow();
	expect(original).toHaveBeenCalledTimes(2);
});

it("M3 leaves unprotected host actions synchronous and passes the original payload", async () => {
	await plugin.start();
	const upload = install.mock.calls.find(
		([, , method]) => method === "uploadFiles"
	)![3];
	const payload = { channelId: "11", files: [{}] };
	const result = { queued: true };
	expect(upload(null, [payload], () => result)).toBe(result);
	await unlock();
	move("22");
	expect(upload(null, [{ channelId: "22" }], () => result)).toBe(result);
	await expect(upload(null, [payload], original)).rejects.toThrow();
	expect(original).not.toHaveBeenCalled();
});

it("M3 rejects unsupported payloads and file actions and warns on file paste", async () => {
	await plugin.start();
	await unlock();
	for (const extras of [
		{ attachments: [{}] },
		{ stickerIds: ["55"] },
		{ poll: {} },
		{ tts: true }
	])
		await expect(send("caption", "11", extras)).rejects.toThrow();
	await expect(
		hooks.sendMessage(
			null,
			["11", { content: "caption" }, false, { uploads: [{}] }],
			original
		)
	).rejects.toThrow();
	await expect(
		hooks.uploadFiles(null, [{ channelId: "11", files: [{}] }], original)
	).rejects.toThrow();
	const event = new Event("paste", { bubbles: true, cancelable: true });
	Object.defineProperty(event, "clipboardData", { value: { files: [{}] } });
	document.querySelector("form")!.dispatchEvent(event);
	expect(event.defaultPrevented).toBe(true);
	expect(original).not.toHaveBeenCalled();
	expect(toast).toHaveBeenCalled();
});

it("M8 protects the UTF-8 and final encoded limits before forwarding", async () => {
	await plugin.start();
	await unlock();
	const max = maxBytes(2000);
	expect((await send("x".repeat(max)))[1].content.length).toBeLessThanOrEqual(2000);
	await expect(send("x".repeat(max + 1))).rejects.toThrow(/Shorten/);
	await expect(send("🙂".repeat(400))).rejects.toThrow(/Shorten/);
	expect(original).toHaveBeenCalledOnce();
});

it("H2/M6 refreshes when the selected channel settles and removes the listener on stop", async () => {
	let selected = "11";
	let notifyChange!: () => void;
	const selection = {
		getChannelId: () => selected,
		addChangeListener: (listener: () => void) => {
			notifyChange = listener;
		},
		removeChangeListener: vi.fn()
	};
	getStore.mockImplementation((name) =>
		name === "SelectedChannelStore" ? selection : client.getStore(name)
	);
	try {
		await plugin.start();
		await unlock();
		move("22");
		expect(lock().disabled).toBe(true);
		selected = "22";
		notifyChange();
		expect(lock().dataset.state).toBe("off");
		expect(lock().disabled).toBe(false);
		plugin.stop();
		expect(selection.removeChangeListener).toHaveBeenCalledWith(notifyChange);
	} finally {
		getStore.mockReset();
	}
});

it("H4/M2 blocks legacy sends pending consent and keeps protection after upgrading", async () => {
	saved = JSON.stringify({
		state: { channel: { "11": { enabled: true, password: "old" } } },
		version: 0
	});
	await plugin.start();
	await expect(send("before upgrade")).rejects.toThrow();
	lock().click();
	control("Remove passwords and upgrade").click();
	await vi.waitFor(() => expect(lock().dataset.state).toBe("locked"));
	expect(saved).not.toContain("old");
	await expect(send("after upgrade")).rejects.toThrow();
	expect(original).not.toHaveBeenCalled();
	expect(fetch).toHaveBeenCalledOnce();
});

it("M6 rolls back partial startup on a rejected patch and starts only once on retry", async () => {
	install.mockImplementationOnce(() => () => {}).mockReturnValueOnce(null);
	await expect(plugin.start()).rejects.toThrow();
	expect(lock()).toBeNull();
	expect(hooks).toEqual({});
	await plugin.start();
	await plugin.start();
	expect(document.querySelectorAll(".encryptionButton")).toHaveLength(1);
	plugin.stop();
	expect(hooks).toEqual({});
	expect(lock()).toBeNull();
	expect(document.head.querySelector("style")).toBeNull();
});

it("M6 cancels pending sends after a switch or stop, even when restarted", async () => {
	await plugin.start();
	await unlock();
	const first = send("switched");
	move("22");
	move("11");
	await expect(first).rejects.toThrow();
	const second = send("stopped");
	plugin.stop();
	await plugin.start();
	await expect(second).rejects.toThrow();
	expect(original).not.toHaveBeenCalled();
});

const master = "a synthetic master password";
const restart = async () => {
	plugin.stop();
	await plugin.start();
};
const closed = () =>
	vi.waitFor(() => expect(document.querySelector("dialog")).toBeNull(), {
		timeout: 3000
	});
const alertText = () => document.querySelector('[role="alert"]')?.textContent;
async function setMaster() {
	lock().click();
	control("Vault settings").click();
	control("Set master password").click();
	fill(master);
	const repeat = document.querySelector<HTMLInputElement>(
		'[aria-label="Confirm master password"]'
	)!;
	repeat.value = "different long password";
	repeat.dispatchEvent(new Event("input"));
	expect(control("Save master password").disabled).toBe(true);
	repeat.value = master;
	repeat.dispatchEvent(new Event("input"));
	control("Save master password").click();
	await closed();
}

it("reveals and copies only on request, clears revealed text and preserves manual locks across restart", async () => {
	const writeText = vi.fn().mockResolvedValue(undefined);
	vi.stubGlobal("navigator", { clipboard: { writeText } });
	await plugin.start();
	await unlock();
	lock().click();
	const shown = document.querySelector<HTMLInputElement>(
		'[aria-label="Saved password"]'
	)!;
	expect(shown.value).toBe("");
	expect(writeText).not.toHaveBeenCalled();
	control("Reveal").click();
	await vi.waitFor(() => expect(shown.value).toBe(secret));
	control("Hide").click();
	expect(shown.value).toBe("");
	control("Copy password").click();
	await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(secret));
	expect(shown.value).toBe("");
	control("Reveal").click();
	await vi.waitFor(() => expect(shown.value).toBe(secret));
	control("Lock now").click();
	expect(shown.value).toBe("");
	await restart();
	expect(lock().dataset.state).toBe("locked");
	await expect(send("locked")).rejects.toThrow();
	lock().dispatchEvent(new MouseEvent("contextmenu", { cancelable: true }));
	expect(control("Reveal")).toBeUndefined();
	expect(control("Copy password")).toBeUndefined();
	control("Cancel").click();
	lock().click();
	await closed();
	expect(lock().dataset.state).toBe("on");
	await restart();
	expect(lock().dataset.state).toBe("on");
});

it("retains a disabled chat's password and requires a separate confirmed forget", async () => {
	await plugin.start();
	await unlock();
	lock().click();
	control("Turn protection off").click();
	await restart();
	expect(lock().dataset.state).toBe("off");
	expect((await send("ordinary"))[1].content).toBe("ordinary");
	lock().click();
	control("Forget password").click();
	control("Cancel").click();
	lock().click();
	control("Turn protection on").click();
	await closed();
	const [, encrypted] = await send("protected again");
	expect(await decrypt(encrypted.content, await importPassphrase(secret), "11")).toBe(
		"protected again"
	);
	lock().click();
	control("Forget password").click();
	control("Delete chat password").click();
	await closed();
	await restart();
	expect(lock().dataset.state).toBe("locked");
	await expect(send("no saved password")).rejects.toThrow();
	lock().click();
	expect(control("Unlock").disabled).toBe(true);
	expect(control("Reveal")).toBeUndefined();
});

it("opens saved chats once per session, checks the current master password before disabling it and supports automatic unlock again", async () => {
	await plugin.start();
	await unlock();
	move("22");
	await unlock();
	await setMaster();
	expect(saved).not.toContain(master);
	await restart();
	expect(lock().dataset.state).toBe("locked");
	await expect(send("before unlock", "22")).rejects.toThrow();
	lock().click();
	fill(master);
	control("Unlock vault").click();
	await closed();
	expect(lock().dataset.state).toBe("on");
	move("11");
	expect(lock().dataset.state).toBe("on");
	lock().click();
	control("Reveal").click();
	await vi.waitFor(() =>
		expect(
			document.querySelector<HTMLInputElement>('[aria-label="Saved password"]')!
				.value
		).toBe(secret)
	);
	control("Vault settings").click();
	control("Use automatic unlock").click();
	fill("wrong master password");
	control("Confirm automatic unlock").click();
	await vi.waitFor(() => expect(alertText()).toMatch(/previous mode/), {
		timeout: 3000
	});
	fill(master);
	control("Confirm automatic unlock").click();
	await closed();
	await restart();
	expect(lock().dataset.state).toBe("on");
});

it("wrong passwords and cancelled resets never delete saved data, confirmed reset blocks plaintext", async () => {
	await plugin.start();
	await unlock();
	await setMaster();
	await restart();
	lock().click();
	expect(control("Copy password")).toBeUndefined();
	fill("another synthetic password");
	control("Unlock vault").click();
	await vi.waitFor(() => expect(alertText()).toMatch(/Could not unlock/), {
		timeout: 3000
	});
	control("Reset vault").click();
	expect(document.querySelector("dialog")!.textContent).toContain(
		"original chat password"
	);
	control("Cancel").click();
	await restart();
	lock().click();
	fill(master);
	control("Unlock vault").click();
	await closed();
	expect(lock().dataset.state).toBe("on");
	await restart();
	lock().click();
	control("Reset vault").click();
	control("Delete all saved passwords").click();
	await closed();
	await restart();
	expect(lock().dataset.state).toBe("locked");
	await expect(send("must not leak")).rejects.toThrow();
	expect(original).not.toHaveBeenCalled();
	lock().click();
	expect(control("Unlock vault")).toBeUndefined();
	expect(input().value).toBe("");
});

it("clears visible secrets and cancels pending sends on account change, logout and return", async () => {
	await plugin.start();
	await unlock();
	const pending = expect(send("do not forward")).rejects.toThrow();
	lock().click();
	control("Reveal").click();
	const shown = document.querySelector<HTMLInputElement>(
		'[aria-label="Saved password"]'
	)!;
	await vi.waitFor(() => expect(shown.value).toBe(secret));
	client.switchAccount("202");
	expect(shown.value).toBe("");
	expect(document.querySelector("dialog")).toBeNull();
	await expect(send("during change")).rejects.toThrow();
	await vi.waitFor(() => expect(lock().dataset.state).toBe("off"));
	client.switchAccount("");
	await expect(send("signed out")).rejects.toThrow();
	client.switchAccount("101");
	await vi.waitFor(() => expect(lock().dataset.state).toBe("on"));
	await pending;
	expect(original).not.toHaveBeenCalled();
	plugin.stop();
	expect(client.listeners.size).toBe(0);
});

it("blocks affected sends on unavailable storage and offers a retry without overwriting records", async () => {
	await plugin.start();
	await unlock();
	const database = window.indexedDB;
	vi.stubGlobal("indexedDB", undefined);
	await restart();
	await expect(send("unavailable")).rejects.toThrow();
	lock().click();
	expect(control("Reveal")).toBeUndefined();
	vi.stubGlobal("indexedDB", database);
	control("Retry").click();
	await closed();
	expect(lock().dataset.state).toBe("on");
	expect(original).not.toHaveBeenCalled();
});

it("leaves protected chats locked on failed saves and restores the last successful password", async () => {
	await plugin.start();
	await unlock();
	const database = window.indexedDB;
	vi.stubGlobal("indexedDB", undefined);
	lock().click();
	fill("a new synthetic password");
	control("Change passphrase").click();
	await vi.waitFor(() => expect(control("Retry")).toBeDefined());
	control("Cancel").click();
	await expect(send("save failed")).rejects.toThrow();
	vi.stubGlobal("indexedDB", database);
	await restart();
	const [, message] = await send("last successful password");
	expect(await decrypt(message.content, await importPassphrase(secret), "11")).toBe(
		"last successful password"
	);
});

it("pauses instead of treating a surviving vault with missing settings as a new profile", async () => {
	await plugin.start();
	await unlock();
	saved = undefined;
	await restart();
	expect(lock().dataset.state).toBe("blocked");
	await expect(send("missing policy")).rejects.toThrow();
	expect(saved).toBeUndefined();
	lock().click();
	control("Protect saved chats").click();
	await closed();
	expect(lock().dataset.state).toBe("locked");
	await expect(send("still locked")).rejects.toThrow();
	lock().click();
	await closed();
	expect(lock().dataset.state).toBe("on");
	expect(original).not.toHaveBeenCalled();
});

it("persists protection before a failed first vault write, including on the next launch", async () => {
	await plugin.start();
	const database = window.indexedDB;
	vi.stubGlobal("indexedDB", undefined);
	lock().click();
	fill(secret);
	control("Unlock").click();
	await vi.waitFor(() => expect(control("Retry")).toBeDefined());
	control("Cancel").click();
	await expect(send("failed")).rejects.toThrow();
	vi.stubGlobal("indexedDB", database);
	await restart();
	expect(lock().dataset.state).toBe("locked");
	await expect(send("still locked")).rejects.toThrow();
	expect(original).not.toHaveBeenCalled();
});

it("reports a clipboard denial without exposing the saved password and discards pending copies after navigation", async () => {
	const writeText = vi.fn().mockRejectedValue(new Error("Denied"));
	vi.stubGlobal("navigator", { clipboard: { writeText } });
	await plugin.start();
	await unlock();
	lock().click();
	control("Copy password").click();
	await vi.waitFor(() => expect(alertText()).toContain("Clipboard unavailable"));
	expect(document.querySelector("dialog")!.textContent).not.toContain(secret);
	expect(
		document.querySelector<HTMLInputElement>('[aria-label="Saved password"]')!.value
	).toBe("");
	control("Copy password").click();
	move("22");
	await new Promise((resolve) => setTimeout(resolve, 10));
	expect(writeText).toHaveBeenCalledOnce();
});

it("invalidates in-flight protected sends when locking or resetting the vault", async () => {
	await plugin.start();
	await unlock();
	const beforeLock = expect(send("before lock")).rejects.toThrow();
	lock().click();
	control("Lock now").click();
	await beforeLock;
	lock().click();
	await closed();
	const beforeReset = expect(send("before reset")).rejects.toThrow();
	lock().click();
	control("Vault settings").click();
	control("Reset vault").click();
	control("Delete all saved passwords").click();
	await closed();
	await beforeReset;
	expect(original).not.toHaveBeenCalled();
});
