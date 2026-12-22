// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { store } from "../src/state";

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it("restores saved channels and persists subsequent changes in the same format", async () => {
	vi.useFakeTimers();
	const channel = { password: "test", enabled: true };
	const saved = { state: { channel: { chat: channel } }, version: 0 };
	const load = vi.fn(() => JSON.stringify(saved));
	const save = vi.fn();
	vi.stubGlobal("BdApi", { Data: { load, save } });

	await store.persist.rehydrate();
	expect(load).toHaveBeenCalledWith("Encryption", "state");
	expect(store.state.channel.chat).toEqual(channel);
	expect(store.state.config.nameTitle).toBe("Encryption");

	store.setState((state) => ({
		...state,
		channel: { chat: { ...state.channel.chat, enabled: false } }
	}));
	await vi.runAllTimersAsync();

	expect(save).toHaveBeenCalledOnce();
	expect(save).toHaveBeenCalledWith(
		"Encryption",
		"state",
		JSON.stringify({ state: store.state, version: 0 })
	);
	expect(store.state.channel.chat).toEqual({ ...channel, enabled: false });
});
