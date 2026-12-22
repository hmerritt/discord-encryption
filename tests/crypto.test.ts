// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
	MIN_PASSPHRASE,
	PREFIX,
	decrypt,
	encodedLength,
	encrypt,
	importPassphrase,
	maxBytes
} from "../src/lib/crypto";

beforeEach(() => {
	vi.stubGlobal("crypto", webcrypto);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

it("H3 rejects blank and short secrets and uses non-exportable keys", async () => {
	await expect(importPassphrase(" ".repeat(16))).rejects.toThrow();
	await expect(importPassphrase("x".repeat(MIN_PASSPHRASE - 1))).rejects.toThrow();
	const key = await importPassphrase("synthetic test key");
	expect(key.extractable).toBe(false);
	expect(key.usages).toEqual(["deriveKey"]);
});

it("round trips Unicode and literal markers with randomized, channel-specific v2 messages", async () => {
	const key = await importPassphrase("a synthetic test passphrase");
	const body = PREFIX + "example\n🔒";
	const first = await encrypt(body, key, "11");
	const second = await encrypt(body, key, "11");
	expect(first.startsWith(PREFIX)).toBe(true);
	expect(first).not.toBe(second);
	expect(first.length).toBe(encodedLength(new TextEncoder().encode(body).length));
	expect(await decrypt(first, key, "11")).toBe(body);
	await expect(decrypt(first, key, "22")).rejects.toThrow();
	await expect(
		decrypt(first, await importPassphrase("another synthetic passphrase"), "11")
	).rejects.toThrow();
	await expect(decrypt(PREFIX + "AQ==", key, "11")).rejects.toThrow();
	await expect(decrypt("#!enc/old", key, "11")).rejects.toThrow();
});

it.each([2000, 4000])("M8 predicts the last accepted payload for limit %i", (limit) => {
	const max = maxBytes(limit);
	expect(encodedLength(max)).toBeLessThanOrEqual(limit);
	expect(encodedLength(max + 1)).toBeGreaterThan(limit);
});
