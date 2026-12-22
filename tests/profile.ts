import { IDBFactory } from "fake-indexeddb";
import { webcrypto } from "node:crypto";
import { vi } from "vitest";

// A new profile for each test. Restarts within a test keep the same database.
export function profile() {
	vi.stubGlobal("crypto", webcrypto);
	vi.stubGlobal("indexedDB", new IDBFactory());
	let id = "101";
	const listeners = new Set<() => void>();
	const users = {
		getCurrentUser: () => (id ? { id } : null),
		addChangeListener: (listener: () => void) => listeners.add(listener),
		removeChangeListener: (listener: () => void) => listeners.delete(listener)
	};
	return {
		getStore: (name: string) => (name === "UserStore" ? users : undefined),
		switchAccount: (next: string) => {
			id = next;
			listeners.forEach((listener) => listener());
		},
		listeners
	};
}
