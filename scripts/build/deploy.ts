import { copyFile } from "node:fs/promises";
import { join } from "node:path";

import { FILENAME } from "../../src/config";

const folder =
	process.argv[2] ||
	(process.env.APPDATA && join(process.env.APPDATA, "BetterDiscord", "plugins"));
if (!folder)
	throw new Error(
		"Provide your BetterDiscord plugins directory as the first argument."
	);
await copyFile(FILENAME, join(folder, FILENAME));
console.log("Installed", FILENAME, "in", folder);
