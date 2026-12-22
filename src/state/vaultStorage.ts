// Keep each account's entire encrypted vault in one record. The database never
// receives a plaintext password. Crypto runs outside the short IDB transaction.
const database = "BetterDiscord.Encryption";
const storeName = "vaults";

function openDatabase() {
	return new Promise<IDBDatabase>((resolve, reject) => {
		const request = window.indexedDB.open(database, 1);
		let blocked = false;
		request.onupgradeneeded = () => request.result.createObjectStore(storeName);
		request.onblocked = () => {
			blocked = true;
			reject(new Error("Vault storage blocked"));
		};
		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			if (blocked) request.result.close();
			else resolve(request.result);
		};
	});
}

export async function accessVault(
	account: string,
	change?: (stored: unknown) => unknown
): Promise<unknown> {
	const db = await openDatabase();
	try {
		return await new Promise<unknown>((resolve, reject) => {
			const tx = db.transaction(storeName, change ? "readwrite" : "readonly");
			const store = tx.objectStore(storeName);
			const request = store.get(account);
			let result: unknown;
			tx.onabort = () => reject(new Error("Vault transaction failed"));
			tx.oncomplete = () => resolve(result);
			request.onsuccess = () => {
				result = request.result;
				if (!change) return;
				try {
					result = change(result);
					if (result === undefined) store.delete(account);
					else store.put(result, account);
				} catch {
					tx.abort();
				}
			};
		});
	} finally {
		db.close();
	}
}
