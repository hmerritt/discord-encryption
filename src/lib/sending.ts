import { PLUGIN } from "../config";
import { ChannelStore } from "../state/store";
import { encodedLength, encrypt, maxBytes } from "./crypto";
import { getChannelId, isChannelId, notify } from "./helpers";

type Payload = Record<string, unknown>;
const specialFields = [
	"attachments",
	"files",
	"uploads",
	"stickerIds",
	"sticker_ids",
	"stickers",
	"embeds",
	"poll",
	"tts",
	"voiceMessage",
	"components",
	"messageSnapshots",
	"message_snapshots"
];
const hasExtras = (value: unknown) => {
	if (!value || typeof value !== "object") return false;
	const payload = value as Payload;
	return specialFields.some((name) => {
		const part = payload[name];
		return Array.isArray(part) ? part.length > 0 : !!part;
	});
};
async function block(message: string): Promise<never> {
	notify(message);
	throw new Error(message);
}
const textOnly =
	"Only typed message text is protected. Remove files, stickers, or other extras before sending.";
const changed = "The chat or lock changed. Check the destination and try again.";
export const messageLimit = () =>
	BdApi.Webpack.getStore?.("UserStore")?.getCurrentUser?.()?.premiumType === 2
		? 4000
		: 2000;

export class SendGuard {
	private active = false;
	private revision = 0;

	constructor(
		private store: ChannelStore,
		private editing: () => boolean,
		private displayedChannel: () => string
	) {}

	install() {
		const actions = BdApi.Webpack.getByKeys("sendMessage");
		if (typeof actions?.sendMessage !== "function")
			throw new Error("Discord's send action is unavailable.");
		const patch = (target: object, name: string, index: number | null) => {
			const cancel = BdApi.Patcher.instead(
				PLUGIN,
				target,
				name,
				(_, args, original) => this.intercept(args, original, index)
			);
			if (typeof cancel !== "function")
				throw new Error("Could not install the message guard.");
		};
		patch(actions, "sendMessage", 1);
		// Edit and upload actions may be separate modules in different client versions.
		for (const [method, index] of [
			["editMessage", 2],
			["uploadFiles", null],
			["uploadAttachments", null],
			["sendStickers", null]
		] as const) {
			const target =
				typeof actions[method] === "function"
					? actions
					: BdApi.Webpack.getByKeys(method);
			if (typeof target?.[method] === "function") patch(target, method, index);
		}
		this.active = true;
	}

	invalidate() {
		this.revision++;
	}
	stop() {
		this.active = false;
		this.invalidate();
		BdApi.Patcher.unpatchAll(PLUGIN);
	}

	private intercept(
		args: any[],
		original: (...args: any[]) => unknown,
		index: number | null
	) {
		if (!this.active || this.store.status !== "ready" || this.editing())
			return block("Finish checking encryption settings before sending.");
		// Preserve synchronous host actions and their return values when protection is off.
		if (!this.store.hasProtectedChats) return original(...args);
		const target = args[0];
		const id =
			typeof target === "object"
				? (target?.channelId ?? target?.channel_id)
				: target;
		const selected = getChannelId();
		const displayed = this.displayedChannel();
		if (!isChannelId(id) || !selected || !displayed) return block(changed);
		if (
			!this.store.protected(id) &&
			!this.store.protected(selected) &&
			!this.store.protected(displayed)
		)
			return original(...args);
		if (id !== selected || id !== displayed) return block(changed);
		const key = this.store.key(id);
		if (!key) return block("Unlock this chat with its passphrase before sending.");
		if (index === null || args.slice(1).some(hasExtras)) return block(textOnly);
		return this.sendProtected(args, original, index, id, key);
	}

	private async sendProtected(
		args: any[],
		original: (...args: any[]) => unknown,
		index: number,
		id: string,
		key: CryptoKey
	) {
		const payload = args[index];
		if (typeof payload?.content !== "string" || !payload.content)
			return block(textOnly);
		const limit = messageLimit();
		const bytes = new TextEncoder().encode(payload.content).length;
		if (encodedLength(bytes) > limit)
			return block(
				"Message too long for encryption. Shorten it by at least " +
					(bytes - maxBytes(limit)) +
					" UTF-8 bytes."
			);
		const revision = this.revision;
		const copy = { ...payload };
		// Always treat user-supplied text as plaintext. Call the original once with a new payload.
		try {
			copy.content = await encrypt(copy.content, key, id);
		} catch {
			return block("Encryption failed. No message was sent.");
		}
		if (
			!this.active ||
			this.revision !== revision ||
			this.editing() ||
			this.store.key(id) !== key ||
			getChannelId() !== id ||
			this.displayedChannel() !== id
		)
			return block(changed);
		if (copy.content.length > limit || args.slice(1).some(hasExtras))
			return block("Message changed. Review your draft and try again.");
		const outgoing = args.slice();
		outgoing[index] = copy;
		return original(...outgoing);
	}
}
