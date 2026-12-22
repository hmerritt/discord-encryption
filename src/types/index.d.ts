import { LogFn, LogLevels, LogStoreType, LognFn } from "../lib/log";

type BdApiPartial = {
	ContextMenu: any;
	DOM: any;
	Data: {
		delete: (pluginName: string, key: string) => void;
		load: (pluginName: string, key?: string) => any;
		save: (pluginName: string, key: string, data: any) => void;
	};
	Patcher: {
		instead(
			caller: string,
			target: object,
			method: string,
			callback: (
				instance: unknown,
				args: any[],
				original: (...args: any[]) => any
			) => unknown
		): () => void;
		after(
			caller: string,
			target: object,
			method: string,
			callback: (instance: unknown, args: any[], result: unknown) => unknown
		): () => void;
		unpatchAll(caller: string): void;
	};
	Plugins: any;
	React: any;
	ReactDOM: {
		createRoot: (container: Element | DocumentFragment) => {
			render: (node: any) => void;
			unmount: () => void;
		};
		[x: string]: any;
	};
	ReactUtils: any;
	Themes: any;
	UI: any;
	Utils: any;
	Webpack: {
		getByKeys: (...args: any[]) => any;
		[x: string]: any;
	};
	[x: string]: any;
};

declare global {
	var BdApi: BdApiPartial;

	var log: LogFn;
	var logn: LognFn;
	var logLevel: LogLevels;
	var logStore: LogStoreType;

	interface Window {
		BdApi: BdApiPartial;

		log: LogFn;
		logn: LognFn;
		logLevel: LogLevels;
		logStore: LogStoreType;
	}

	// Custom template literal tags (used to minify during build)
	function css(template: TemplateStringsArray, ...args: any[]): string;
	function html(template: TemplateStringsArray, ...args: any[]): string;
}

export {};
