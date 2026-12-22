import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { FILENAME, PLUGIN, RELEASES, REPOSITORY, VERSION } from "../../src/config";

export const patchBuild = async (root = process.cwd()) => {
	const path = join(root, FILENAME);
	const url = RELEASES + "/download/" + FILENAME;
	const header = `/**
 * @name         ${PLUGIN}
 * @description  Text encryption for Discord using AES-GCM
 * @version      ${VERSION}
 * @author       hmerritt
 * @website      ${REPOSITORY}
 * @source       ${url}
 * @updateUrl    ${url}
 */
`;
	const source = await readFile(path, "utf8");
	await writeFile(path, header + source.replace(/\r\n/g, "\n"));
};
