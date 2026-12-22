// v2 binds protected text to its destination and uses a fixed, versioned KDF profile.
export const PREFIX = "#!enc/v2/";
export const MIN_PASSPHRASE = 12;
const SALT = 16;
const IV = 12;
const TAG = 16;
const encoder = new TextEncoder();

export async function importPassphrase(value: string) {
	if (value.trim().length < MIN_PASSPHRASE)
		throw new Error("Choose a longer passphrase.");
	const bytes = encoder.encode(value);
	try {
		return await window.crypto.subtle.importKey("raw", bytes, "PBKDF2", false, [
			"deriveKey"
		]);
	} finally {
		bytes.fill(0);
	}
}

function derive(
	material: CryptoKey,
	salt: Uint8Array<ArrayBuffer>,
	operation: "encrypt" | "decrypt"
) {
	return window.crypto.subtle.deriveKey(
		{ name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" },
		material,
		{ name: "AES-GCM", length: 256 },
		false,
		[operation]
	);
}

const params = (iv: Uint8Array<ArrayBuffer>, channel: string) => ({
	name: "AES-GCM",
	iv,
	additionalData: encoder.encode(PREFIX + channel),
	tagLength: TAG * 8
});

export const encodedLength = (bytes: number) =>
	PREFIX.length + 4 * Math.ceil((SALT + IV + TAG + bytes) / 3);
export const maxBytes = (limit: number) =>
	3 * Math.floor((limit - PREFIX.length) / 4) - SALT - IV - TAG;

export async function encrypt(plaintext: string, material: CryptoKey, channel: string) {
	const salt = window.crypto.getRandomValues(new Uint8Array(SALT));
	const iv = window.crypto.getRandomValues(new Uint8Array(IV));
	const key = await derive(material, salt, "encrypt");
	const data = await window.crypto.subtle.encrypt(
		params(iv, channel),
		key,
		encoder.encode(plaintext)
	);
	const bundle = new Uint8Array(SALT + IV + data.byteLength);
	bundle.set(salt);
	bundle.set(iv, SALT);
	bundle.set(new Uint8Array(data), SALT + IV);
	return PREFIX + window.btoa(String.fromCharCode(...bundle));
}

export async function decrypt(message: string, material: CryptoKey, channel: string) {
	if (!message.startsWith(PREFIX) || message.length > 4000)
		throw new Error("Unsupported message");
	const bundle = Uint8Array.from(window.atob(message.slice(PREFIX.length)), (c) =>
		c.charCodeAt(0)
	);
	if (bundle.length <= SALT + IV + TAG) throw new Error("Incomplete message");
	const key = await derive(material, bundle.slice(0, SALT), "decrypt");
	const bytes = await window.crypto.subtle.decrypt(
		params(bundle.slice(SALT, SALT + IV), channel),
		key,
		bundle.slice(SALT + IV)
	);
	return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
