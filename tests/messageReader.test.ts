// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PREFIX, decrypt } from "../src/lib/crypto";
import { MessageReader } from "../src/lib/messageReader";
import { ChannelStore } from "../src/state/store";
import { profile } from "./profile";

vi.mock("../src/lib/crypto", async (importOriginal) => ({
	...(await importOriginal<typeof import("../src/lib/crypto")>()),
	decrypt: vi.fn()
}));
vi.mock("../src/lib/log", () => ({ log: { warn: vi.fn() } }));

let store: ChannelStore, reader: MessageReader;
const key = "synthetic reader password";
const decode = vi.mocked(decrypt);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function delayedText() {
	let resolve!: (text: string) => void;
	const promise = new Promise<string>((accept) => {
		resolve = accept;
	});
	return { promise, resolve };
}
const add = (suffix: string) => {
	const element = document.createElement("div");
	element.className = "messageContent_test";
	element.id = "message-content-" + suffix;
	element.textContent = PREFIX + suffix;
	document.body.append(element);
	return element;
};

beforeEach(async () => {
	let saved: unknown;
	vi.stubGlobal("BdApi", {
		Data: {
			load: () => saved,
			save: (_name: string, _key: string, value: string) => {
				saved = value;
			}
		},
		Webpack: { getByKeys: () => null, getStore: profile().getStore }
	});
	window.history.replaceState(null, "", "/channels/50/11");
	store = new ChannelStore();
	await store.load();
	await store.unlock("11", key);
	reader = new MessageReader(store);
	decode.mockResolvedValue("readable");
	reader.start();
});
afterEach(() => {
	reader.stop();
	document.body.replaceChildren();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

it("M4 clears plaintext, failure indicators and pending work when locking or stopping", async () => {
	const pending = delayedText();
	decode
		.mockResolvedValueOnce("visible")
		.mockRejectedValueOnce(new Error())
		.mockReturnValueOnce(pending.promise);
	const a = add("1"),
		b = add("2"),
		c = add("3");
	await tick();
	expect(a.textContent).toBe("visible");
	expect(b.classList.contains("not-decrypted")).toBe(true);
	store.lock("11");
	reader.refresh();
	pending.resolve("too late");
	await tick();
	expect(a.textContent).toBe(PREFIX + "1");
	expect(b.classList.contains("not-decrypted")).toBe(false);
	expect(c.textContent).toBe(PREFIX + "3");
	expect(document.querySelector(".decrypted")).toBeNull();
	await store.unlock("11");
	decode.mockRejectedValue(new Error());
	reader.refresh();
	await tick();
	expect(b.classList.contains("not-decrypted")).toBe(true);
	reader.stop();
	expect(document.querySelector(".not-decrypted")).toBeNull();
});

it("M5 renders late history and never restores over reused elements or edited text nodes", async () => {
	const el = add("11");
	await tick();
	expect(el.textContent).toBe("readable");
	el.textContent = "replacement";
	await tick();
	expect(el.classList.contains("decrypted")).toBe(false);
	expect(el.textContent).toBe("replacement");
	el.textContent = PREFIX + "edited";
	await tick();
	expect(el.textContent).toBe("readable");
	el.firstChild!.textContent = "newer content";
	await tick();
	expect(el.classList.contains("decrypted")).toBe(false);
	reader.stop();
	expect(el.textContent).toBe("newer content");
});

it("M5 removes the plugin's own child when the host reuses a container", async () => {
	const el = add("a");
	await tick();
	el.id = "message-content-b";
	el.append("replacement");
	await tick();
	expect(el.textContent).toBe("replacement");
	expect(el.dataset.encryptionStatus).toBeUndefined();
});

it("M5 ignores a late result for a replaced or detached message", async () => {
	const pending = delayedText();
	decode.mockReturnValue(pending.promise);
	const a = add("a"),
		b = add("b");
	await tick();
	a.textContent = "host edit";
	b.remove();
	pending.resolve("too late");
	await tick();
	expect(a.textContent).toBe("host edit");
	expect(b.textContent).toBe(PREFIX + "b");
});

it("L1 limits concurrent work and skips unrelated chats", async () => {
	const pending = delayedText();
	decode.mockReturnValue(pending.promise);
	add("a");
	add("b");
	add("c");
	add("d").dataset.channelId = "22";
	await tick();
	expect(decode).toHaveBeenCalledTimes(2);
	pending.resolve("ok");
	await tick();
	expect(decode).toHaveBeenCalledTimes(3);
});

it("L1/M4 remembers failures until the ciphertext or key changes", async () => {
	decode.mockRejectedValueOnce(new Error());
	const el = add("a");
	await tick();
	el.textContent = PREFIX + "a";
	document.body.append(document.createElement("div"));
	await tick();
	expect(decode).toHaveBeenCalledOnce();
	await store.unlock("11", "another reader password");
	reader.refresh();
	await tick();
	expect(decode).toHaveBeenCalledTimes(2);
	expect(el.textContent).toBe("readable");
	store.disable("11");
	reader.refresh();
	expect(el.textContent).toBe(PREFIX + "a");
});

it("M5 cleans the previous React root without clobbering a host replacement", async () => {
	const unmount = vi.fn();
	BdApi.Webpack.getByKeys = () => ({
		parse: vi.fn(),
		parseTopic: vi.fn(),
		parseEmbedTitle: vi.fn()
	});
	BdApi.ReactDOM = { createRoot: () => ({ render: vi.fn(), unmount }) };
	BdApi.React = { createElement: vi.fn() };
	const el = add("a");
	await tick();
	expect(el.querySelector("[data-encryption-render-root]")).toBeTruthy();
	el.textContent = "edited";
	await tick();
	expect(unmount).toHaveBeenCalledOnce();
	reader.stop();
	expect(el.textContent).toBe("edited");
});
