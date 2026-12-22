import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

import pkg from "../package.json";
import { patchBuild } from "../scripts/build/build-lib";
import { FILENAME, VERSION } from "../src/config";

it("L3/L4 produces deterministic metadata without updating BetterDiscord", async () => {
	const root = await mkdtemp(join(tmpdir(), "encryption-build-"));
	const plugins = join(root, "BetterDiscord", "plugins");
	try {
		await mkdir(plugins, { recursive: true });
		vi.stubEnv("APPDATA", root);
		const installed = join(plugins, FILENAME);
		await writeFile(installed, "previous installation");
		const output = join(root, FILENAME);
		const build = async () => {
			await writeFile(output, "module.exports = {};\r\n");
			await patchBuild(root);
			return readFile(output, "utf8");
		};
		const first = await build();
		expect(first).toContain("@version      " + VERSION);
		expect(first).not.toMatch(/compiledOn|\r/);
		expect(await build()).toBe(first);
		expect(await readFile(installed, "utf8")).toBe("previous installation");
		expect(pkg.scripts.build).not.toContain("deploy");
		expect(pkg.scripts.deploy).toContain("deploy.ts");
	} finally {
		vi.unstubAllEnvs();
		await rm(root, { recursive: true, force: true });
	}
});

it("L4 pins CI actions, limits permissions and checks the shipped artifact after building", async () => {
	const workflow = await readFile(".github/workflows/build.yml", "utf8");
	const actions = workflow.split("\n").filter((line) => line.includes("uses:"));
	expect(actions.length).toBeGreaterThanOrEqual(2);
	for (const action of actions) expect(action).toMatch(/@[0-9a-f]{40}(?:\s|$)/);
	expect(workflow).toMatch(/permissions:\s+contents: read/);
	expect(workflow).toContain("persist-credentials: false");
	expect(workflow).toMatch(
		/yarn build\s+git diff --exit-code -- encryption\.plugin\.js/
	);
});
