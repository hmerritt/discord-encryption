import { getChannelId } from "./helpers";
import { log } from "./log";

export type DiscordReactNode = unknown;

export type DiscordMarkdownOptions = {
	allowEmojiLinks?: boolean;
	allowHeading?: boolean;
	allowLinks?: boolean;
	allowList?: boolean;
	channelId?: string;
};

export type DiscordMarkdownParser = {
	parse: (
		plaintext: string,
		inline?: boolean,
		options?: DiscordMarkdownOptions
	) => DiscordReactNode;
	parseTopic: (...args: any[]) => DiscordReactNode;
	parseEmbedTitle: (...args: any[]) => DiscordReactNode;
};

export type DecryptedMessageState = "pending" | "decrypted" | "not-decrypted";

type ReactRoot = {
	render: (node: DiscordReactNode) => void;
	unmount: () => void;
};

type RenderedMessage = {
	id: string;
	ciphertext: string;
	child: Node;
	plaintext?: string;
	root?: ReactRoot;
};

const renderedMessages = new Map<HTMLElement, RenderedMessage>();

let markdownParser: DiscordMarkdownParser | null | undefined;
let warnedAboutFallback = false;

const isMarkdownParser = (value: unknown): value is DiscordMarkdownParser => {
	const parser = value as Partial<DiscordMarkdownParser> | null;
	return (
		!!parser &&
		typeof parser.parse === "function" &&
		typeof parser.parseTopic === "function" &&
		typeof parser.parseEmbedTitle === "function"
	);
};

const warnOnce = (message: string) => {
	if (warnedAboutFallback) return;
	warnedAboutFallback = true;
	log.warn(message);
};

const resolveMarkdownParser = (): DiscordMarkdownParser | null => {
	if (markdownParser !== undefined) return markdownParser;

	try {
		const candidate = BdApi.Webpack.getByKeys(
			"parse",
			"parseTopic",
			"parseEmbedTitle",
			{ searchExports: true }
		);
		markdownParser = isMarkdownParser(candidate) ? candidate : null;
	} catch {
		markdownParser = null;
		warnOnce(
			"Could not resolve Discord's Markdown parser; decrypted messages will use safe plaintext."
		);
	}

	if (!markdownParser) {
		warnOnce(
			"Could not resolve Discord's Markdown parser; decrypted messages will use safe plaintext."
		);
	}
	return markdownParser;
};

// Only restore content while the plugin still owns this exact message and child.
export const ownsRender = (element: HTMLElement) => {
	const entry = renderedMessages.get(element);
	return (
		!!entry &&
		entry.id === element.id &&
		element.childNodes.length === 1 &&
		element.firstChild === entry.child &&
		(entry.plaintext === undefined || entry.child.textContent === entry.plaintext)
	);
};

export const restoreRenderedMessage = (element: HTMLElement) => {
	const entry = renderedMessages.get(element);
	const restore = ownsRender(element);
	renderedMessages.delete(element);
	element.classList.remove("decrypted", "not-decrypted");
	delete element.dataset.encryptionStatus;
	try {
		entry?.root?.unmount();
	} catch {
		log.warn("Could not unmount a message renderer.");
	}
	if (entry && restore) {
		element.replaceChildren(document.createTextNode(entry.ciphertext));
	} else if (
		entry &&
		entry.child.parentNode === element &&
		(entry.plaintext === undefined || entry.child.textContent === entry.plaintext)
	) {
		// A recycled container can keep our old child beside new host content.
		element.removeChild(entry.child);
	}
};

export const cleanupDecryptedMessageRenderer = () => {
	for (const element of renderedMessages.keys()) restoreRenderedMessage(element);
	markdownParser = undefined;
	warnedAboutFallback = false;
};

export const setDecryptedMessageState = (
	element: HTMLElement,
	state: DecryptedMessageState
) => {
	element.classList.toggle("decrypted", state === "decrypted");
	element.classList.toggle("not-decrypted", state === "not-decrypted");
	if (state === "pending") delete element.dataset.encryptionStatus;
	else element.dataset.encryptionStatus = state;
};

export const renderDecryptedMessage = (
	element: HTMLElement,
	plaintext: string,
	ciphertext: string,
	channelId = getChannelId()
) => {
	restoreRenderedMessage(element);

	const rendered: RenderedMessage = {
		id: element.id,
		ciphertext,
		child: document.createTextNode(plaintext),
		plaintext
	};
	const parser = resolveMarkdownParser();

	if (parser) {
		let root: ReactRoot | undefined;
		try {
			const parsed = parser.parse(plaintext, true, {
				allowEmojiLinks: true,
				allowHeading: true,
				allowLinks: true,
				allowList: true,
				channelId
			});
			const mount = document.createElement("div");
			mount.setAttribute("data-encryption-render-root", "");
			mount.style.display = "contents";
			mount.style.whiteSpace = "break-spaces";

			const createRoot = BdApi.ReactDOM?.createRoot;
			if (typeof createRoot !== "function") {
				throw new Error("BdApi.ReactDOM.createRoot is unavailable");
			}

			root = createRoot(mount) as ReactRoot;
			const node = BdApi.React.createElement(BdApi.React.Fragment, null, parsed);

			element.replaceChildren(mount);
			root.render(node);
			rendered.child = mount;
			delete rendered.plaintext;
			rendered.root = root;
		} catch {
			try {
				root?.unmount();
			} catch {
				// The safe plaintext replacement below still removes the failed mount.
			}
			markdownParser = null;
			warnOnce(
				"Discord's Markdown parser failed; decrypted messages will use safe plaintext."
			);
			element.replaceChildren(rendered.child);
		}
	} else {
		element.replaceChildren(rendered.child);
	}

	renderedMessages.set(element, rendered);
	setDecryptedMessageState(element, "decrypted");
};
