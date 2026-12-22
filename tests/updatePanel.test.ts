// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RELEASES, RELEASE_API } from "../src/config";
import { UpdatePanel, newerRelease } from "../src/lib/components/updatePanel";
import { ChannelStore } from "../src/state/store";
import { profile } from "./profile";

let store: ChannelStore, panel: UpdatePanel;
const mockFetch = vi.fn();
const changed = vi.fn();
const check = () => panel.check(store, changed);

beforeEach(async () => {
	let saved: unknown;
	vi.stubGlobal("BdApi", {
		Webpack: { getStore: profile().getStore },
		Data: {
			load: () => saved,
			save: (_name: string, _key: string, data: string) => {
				saved = data;
			}
		}
	});
	vi.stubGlobal("fetch", mockFetch);
	store = new ChannelStore();
	await store.load();
	panel = new UpdatePanel();
});
afterEach(() => {
	panel.stop();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

it("M7 handles multi-digit versions and ignores prerelease, malformed and older tags", () => {
	expect(newerRelease("v3.10.0", "3.8.0")).toBe("3.10.0");
	expect(newerRelease("10.0.0", "9.9.9")).toBe("10.0.0");
	for (const invalid of [
		"4.0.0",
		"3.99.9",
		"4.0.1-beta",
		"v5x0x0",
		"4.0.01",
		undefined
	])
		expect(newerRelease(invalid, "4.0.0")).toBeUndefined();
});

it("M7 only skips an explicitly dismissed release and never links to response-provided URLs", async () => {
	mockFetch.mockResolvedValue({
		ok: true,
		json: async () => ({ tag_name: "v4.10.0", html_url: "https://example.invalid" })
	});
	await check();
	expect(mockFetch).toHaveBeenCalledWith(
		RELEASE_API,
		expect.objectContaining({ credentials: "omit" })
	);
	const anchor = document.querySelector("a")!;
	anchor.addEventListener("click", (e) => e.preventDefault());
	anchor.click();
	expect(anchor.href).toBe(RELEASES);
	expect(store.ignoredRelease).toBeNull();
	document.querySelector("button")!.click();
	await store.load();
	await check();
	expect(document.querySelector("aside")).toBeNull();
	mockFetch.mockResolvedValue({
		ok: true,
		json: async () => ({ tag_name: "v4.11.0" })
	});
	await check();
	expect(document.querySelector("aside")?.textContent).toContain("4.11.0");
});

it("M7 ignores HTTP errors, malformed data and network failures", async () => {
	mockFetch
		.mockResolvedValueOnce({ ok: false, json: () => ({ tag_name: "v9.0.0" }) })
		.mockResolvedValueOnce({ ok: true, json: () => ({ tag_name: "bad" }) })
		.mockRejectedValueOnce(new Error());
	await check();
	await check();
	await check();
	expect(document.querySelector("aside")).toBeNull();
	expect(store.ignoredRelease).toBeNull();
});

it("M6 ignores an update arriving after shutdown", async () => {
	let finish!: (value: unknown) => void;
	mockFetch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
	const running = check();
	panel.stop();
	finish({ ok: true, json: () => ({ tag_name: "v5.0.0" }) });
	await running;
	expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true);
	expect(document.querySelector("aside")).toBeNull();
});
