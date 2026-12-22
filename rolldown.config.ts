import { defineConfig } from "rolldown";

import { cssMinify, htmlMinify } from "./scripts/minify";
import { FILENAME } from "./src/config";

// https://rollupjs.org/introduction/
export default defineConfig({
	input: "src/index.ts",
	tsconfig: "tsconfig.json",
	plugins: [cssMinify(), htmlMinify()],
	resolve: {
		extensions: [".ts", ".js", ".tsx", ".jsx"]
	},
	output: {
		file: FILENAME,
		format: "cjs",
		sourcemap: false,
		minify: true
	},
	watch: {
		include: "src/**"
	}
});
