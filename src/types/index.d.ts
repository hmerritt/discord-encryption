type Original = (...args: any[]) => any;
type PluginAPI = {
	Data: {
		load(plugin: string, key: string): unknown;
		save(plugin: string, key: string, value: string): void;
	};
	Patcher: {
		instead(
			owner: string,
			module: object,
			method: string,
			callback: (instance: unknown, args: any[], original: Original) => unknown
		): (() => void) | null;
		unpatchAll(owner: string): void;
	};
	UI: { showToast(message: string, options: { type: string; timeout: number }): void };
	Webpack: {
		getByKeys(...keys: any[]): any;
		getStore?(name: string): any;
	};
	React: any;
	ReactDOM?: {
		createRoot(container: Element): { render(node: unknown): void; unmount(): void };
	};
};
declare global {
	var BdApi: PluginAPI;
	function css(template: TemplateStringsArray, ...args: any[]): string;
	function html(template: TemplateStringsArray, ...args: any[]): string;
}
export {};
