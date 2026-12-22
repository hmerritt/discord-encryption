import pkg from "../package.json";

export const PLUGIN = "Encryption";
export const VERSION = pkg.version;
export const FILENAME = "encryption.plugin.js";
export const REPOSITORY = "https://github.com/hmerritt/discord-encryption";
export const RELEASES = REPOSITORY + "/releases/latest";
export const RELEASE_API =
	"https://api.github.com/repos/hmerritt/discord-encryption/releases/latest";
