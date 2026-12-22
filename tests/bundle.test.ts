// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

import { FILENAME, VERSION } from "../src/config";
import { profile } from "./profile";

it("loads the shipped CommonJS plugin, guards a real text round trip and restores it on shutdown", async () => {
	const source = readFileSync(FILENAME, "utf8");
	expect(source).toContain("@version      " + VERSION);
	const module = { exports: null as any };
	let send!: Parameters<typeof BdApi.Patcher.instead>[3];
	let saved: string | undefined;
	const remove = vi.fn();
	const host = {
		UI: { showToast: vi.fn() },
		Data: {
			load: () => saved,
			save: (_p: string, _k: string, val: string) => {
				saved = val;
			}
		},
		Patcher: {
			instead: (_p: string, _obj: object, _name: string, hook: typeof send) => {
				send = hook;
				return remove;
			},
			unpatchAll: remove
		},
		Webpack: {
			getStore: profile().getStore,
			getByKeys: (name: string) =>
				name === "sendMessage" ? { sendMessage: vi.fn() } : null
		}
	};
	document.body.innerHTML =
		'<main><form><div class="attachWrapper_a"></div></form></main>';
	window.history.replaceState(null, "", "/channels/123/456");
	let plugin;
	try {
		runInNewContext(source, {
			module,
			document,
			window,
			MutationObserver,
			HTMLElement,
			Element,
			HTMLInputElement,
			AbortController,
			TextEncoder,
			TextDecoder,
			BdApi: host,
			fetch: vi.fn(async () => ({ ok: false }))
		});
		plugin = new module.exports();
		await plugin.start();
		const button = document.querySelector<HTMLButtonElement>(".encryptionButton")!;
		expect(button.querySelector("svg")).not.toBeNull();
		expect(button.textContent?.trim()).toBe("");
		button.click();
		const field = document.querySelector<HTMLInputElement>("dialog input")!;
		field.value = "synthetic bundle passphrase";
		field.dispatchEvent(new Event("input"));
		document.querySelector<HTMLButtonElement>("dialog button[type=submit]")!.click();
		await vi.waitFor(() => expect(button.dataset.state).toBe("on"));
		const draft = { content: "hello 🔐" };
		const outgoing = (await send(
			null,
			["456", draft],
			(_id: string, payload: any) => payload
		)) as typeof draft;
		expect(outgoing.content).toMatch(/^#!enc\/v2\//);
		expect(draft.content).toBe("hello 🔐");
		const msg = document.createElement("div");
		msg.className = "messageContent_example";
		msg.textContent = outgoing.content;
		document.querySelector("main")!.append(msg);
		await vi.waitFor(() => expect(msg.textContent).toBe(draft.content), {
			timeout: 5000
		});
		plugin.stop();
		expect(remove).toHaveBeenCalledOnce();
		expect(msg.textContent).toBe(outgoing.content);
		expect(button.isConnected).toBe(false);
		expect(saved).not.toContain("passphrase");
		await plugin.start();
		const restored = document.querySelector<HTMLButtonElement>(".encryptionButton")!;
		expect(restored.dataset.state).toBe("on");
		await vi.waitFor(() => expect(msg.textContent).toBe(draft.content), {
			timeout: 5000
		});
		restored.click();
		expect(restored.dataset.state).toBe("off");
		expect(document.querySelector("dialog")).toBeNull();
		restored.click();
		await vi.waitFor(() => expect(restored.dataset.state).toBe("on"));
		expect(document.querySelector("dialog")).toBeNull();
		restored.dispatchEvent(new MouseEvent("contextmenu", { cancelable: true }));
		expect(
			document.querySelector('dialog [aria-label="Edit password"]')
		).not.toBeNull();
		restored.dispatchEvent(new MouseEvent("contextmenu", { cancelable: true }));
		expect(document.querySelector("dialog")).toBeNull();
		restored.dispatchEvent(new MouseEvent("contextmenu", { cancelable: true }));
		document
			.querySelector<HTMLButtonElement>('dialog button[aria-label="More"]')!
			.click();
		for (const label of ["Forget password", "Delete chat password"])
			Array.from(document.querySelectorAll<HTMLButtonElement>("dialog button"))
				.find((el) => el.textContent === label)!
				.click();
		await vi.waitFor(() => expect(restored.dataset.state).toBe("locked"));
		expect(msg.textContent).toBe(outgoing.content);
		plugin.stop();
		await plugin.start();
		expect(
			document.querySelector<HTMLElement>(".encryptionButton")!.dataset.state
		).toBe("locked");
		await expect(send(null, ["456", draft], vi.fn())).rejects.toThrow();
	} finally {
		plugin?.stop();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
	}
});
