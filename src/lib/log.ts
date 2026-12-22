// Diagnostics must never receive app state, passphrases, message contents or host errors.
export const log = {
	warn(message: string) {
		console.warn("[Encryption]", message);
	}
};
