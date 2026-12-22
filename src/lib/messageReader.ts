import { ChannelStore } from "../state/store";
import { PREFIX, decrypt } from "./crypto";
import {
	cleanupDecryptedMessageRenderer,
	ownsRender,
	renderDecryptedMessage,
	restoreRenderedMessage,
	setDecryptedMessageState
} from "./decryptedMessageRenderer";
import { channelFor, getChannelId } from "./helpers";

const selector = 'div[class*="messageContent"], div[id^="message-content-"]';
type Job = {
	element: HTMLElement;
	id: string;
	channel: string;
	key: CryptoKey;
	message: string;
	rendered: boolean;
};

export class MessageReader {
	// Keep failures as well as successes until the message, channel or key changes.
	private tracked = new Map<HTMLElement, Job>();
	private queue = new Set<Job>();
	private running = 0;
	private observer = new MutationObserver((records) => this.observe(records));
	constructor(private store: ChannelStore) {}

	start() {
		this.observer.observe(document.body, {
			subtree: true,
			childList: true,
			characterData: true,
			attributes: true,
			attributeFilter: ["id", "data-channel-id"]
		});
		this.refresh();
	}
	stop() {
		this.observer.disconnect();
		this.clear();
		cleanupDecryptedMessageRenderer();
	}
	private clear() {
		this.queue.clear();
		for (const element of this.tracked.keys()) restoreRenderedMessage(element);
		this.tracked.clear();
	}
	refresh() {
		this.clear();
		if (this.store.key(getChannelId()))
			document
				.querySelectorAll<HTMLElement>(selector)
				.forEach((el) => this.check(el));
	}

	private observe(records: MutationRecord[]) {
		const changed = new Set<HTMLElement>();
		const collect = (node: Node) => {
			if (!(node instanceof HTMLElement)) return;
			if (node.matches(selector)) changed.add(node);
			node.querySelectorAll<HTMLElement>(selector).forEach((el) => changed.add(el));
		};
		for (const record of records) {
			const node = record.target;
			const parent = node instanceof HTMLElement ? node : node.parentElement;
			const message = parent?.closest<HTMLElement>(selector);
			if (message) changed.add(message);
			if (record.type === "attributes") collect(node);
			record.addedNodes.forEach(collect);
			record.removedNodes.forEach(collect);
			if (node instanceof HTMLElement && this.tracked.has(node)) changed.add(node);
		}
		for (const el of changed) this.check(el);
	}

	private check(element: HTMLElement) {
		const channel = channelFor(element);
		const key = this.store.key(channel);
		const visible =
			element.isConnected &&
			element.matches(selector) &&
			channel === getChannelId();
		const previous = this.tracked.get(element);
		if (previous) {
			if (
				visible &&
				key === previous.key &&
				element.id === previous.id &&
				previous.channel === channel &&
				(previous.rendered
					? ownsRender(element)
					: element.textContent?.trim() === previous.message)
			)
				return;
			this.tracked.delete(element);
			this.queue.delete(previous);
			restoreRenderedMessage(element);
		}
		if (!visible || !key) return;
		const message = element.textContent?.trim();
		if (!message?.startsWith(PREFIX)) return;
		const job = { element, id: element.id, channel, key, message, rendered: false };
		this.tracked.set(element, job);
		this.queue.add(job);
		this.drain();
	}
	private current(job: Job) {
		const { element, channel, key, message } = job;
		return (
			this.tracked.get(element) === job &&
			element.isConnected &&
			element.id === job.id &&
			this.store.key(channel) === key &&
			getChannelId() === channel &&
			channelFor(element) === channel &&
			element.textContent?.trim() === message
		);
	}

	private drain() {
		while (this.running < 2 && this.queue.size) {
			const job = this.queue.values().next().value!;
			this.queue.delete(job);
			if (!this.current(job)) continue;
			this.running++;
			void this.process(job).finally(() => {
				this.running--;
				this.drain();
			});
		}
	}
	private async process(job: Job) {
		const { element, message, key, channel } = job;
		try {
			const text = await decrypt(message, key, channel);
			if (!this.current(job)) return;
			renderDecryptedMessage(element, text, message, channel);
			job.rendered = true;
		} catch {
			if (this.current(job)) setDecryptedMessageState(element, "not-decrypted");
		}
	}
}
