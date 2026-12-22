// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import Encryption from "../src";
import { PREFIX, decrypt, importPassphrase, maxBytes } from "../src/lib/crypto";

vi.hoisted(() => {
	// The build replaces these static template tags before packaging.
	Object.assign(globalThis, { html: String.raw, css: String.raw });
});

type Hook = Parameters<typeof BdApi.Patcher.instead>[3];
let hooks: Record<string, (...params: Parameters<Hook>) => Promise<any[]>>;
let plugin: Encryption;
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
const input = () => document.querySelector<HTMLInputElement>(".encryptionDialog input")!;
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
	vi.stubGlobal("crypto", webcrypto);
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
	getStore.mockReturnValueOnce({ getChannelId: () => "22" });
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
		version: 1,
		protectedChannels: ["11"],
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
	expect(lock().dataset.state).toBe("locked");
	await expect(send("locked")).rejects.toThrow();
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
	expect(lock().dataset.state).toBe("off");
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
		name === "SelectedChannelStore" ? selection : undefined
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
	expect(lock().dataset.state).toBe("locked");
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
