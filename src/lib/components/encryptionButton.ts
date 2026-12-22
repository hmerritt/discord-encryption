import { ChannelStore } from "../../state/store";
import {
	channelFor,
	focusComposer,
	getAccountId,
	getChannelId,
	notify
} from "../helpers";
import { PassphraseDialog } from "./encryptionInput";
import { iconLockPlus } from "./icons";

const anchors = '[class*="attachWrapper"]';
const composer = 'form,[class*="channelTextArea"]';
const warning =
	"Only typed text is encrypted. File uploads, stickers and other message types are unsupported.";

export class LockControls {
	channel = "";
	private prompt: PassphraseDialog;
	private pending?: symbol;
	private buttons = new Map<HTMLElement, HTMLButtonElement>();
	private observer = new MutationObserver((records) => {
		for (const record of records) {
			if (
				record.type === "attributes" ||
				[...record.addedNodes, ...record.removedNodes].some(
					(node) =>
						node instanceof HTMLElement &&
						(node.matches(anchors) ||
							node.querySelector(anchors) ||
							node.classList.contains("encryptionButton"))
				)
			) {
				this.refresh();
				return;
			}
		}
	});
	constructor(
		private store: ChannelStore,
		private changed: () => void
	) {
		this.prompt = new PassphraseDialog(store, changed);
	}

	get busy() {
		return !!this.pending || this.prompt.open;
	}

	reset() {
		this.pending = undefined;
		this.prompt.close();
	}

	start() {
		this.observer.observe(document.body, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["data-channel-id"]
		});
		for (const event of ["paste", "drop", "change", "click"])
			document.addEventListener(event, this.guardFile, true);
		this.refresh();
	}

	stop() {
		this.observer.disconnect();
		for (const event of ["paste", "drop", "change", "click"])
			document.removeEventListener(event, this.guardFile, true);
		this.reset();
		for (const button of this.buttons.values()) button.remove();
		this.buttons.clear();
	}

	private guardFile = (event: Event) => {
		const target = event.target;
		if (!(target instanceof Element)) return;
		const container = target.closest(composer);
		if (!container?.querySelector(anchors)) return;
		const id = channelFor(target);
		if (
			!this.busy &&
			!this.store.sendingPaused &&
			id &&
			!this.store.protected(id) &&
			!this.store.protected(getChannelId())
		)
			return;
		const files =
			(event as ClipboardEvent).clipboardData?.files ??
			(event as DragEvent).dataTransfer?.files;
		if (!files?.length && !target.matches('input[type="file"]')) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		if (target instanceof HTMLInputElement && target.type === "file")
			target.value = "";
		notify(warning);
	};

	private async toggle(id: string, owner: HTMLButtonElement) {
		const store = this.store;
		if (this.busy) return;
		if (store.key(id)) {
			store.disable(id);
			this.changed();
			if (document.activeElement === owner) focusComposer(owner);
			return;
		}
		if (
			store.status !== "ready" ||
			store.vaultError ||
			store.vaultLocked ||
			!store.saved(id)
		) {
			this.prompt.show(id, owner, "toggle");
			return;
		}

		const account = getAccountId();
		const token = Symbol();
		this.pending = token;
		const current = () =>
			this.pending === token && account === getAccountId() && id === getChannelId();
		try {
			await store.useSaved(id, current);
		} catch {
			if (current() && owner.isConnected && channelFor(owner) === id)
				this.prompt.show(id, owner, "retry");
		} finally {
			if (this.pending === token) {
				this.pending = undefined;
				this.changed();
				if (store.key(id) && document.activeElement === owner)
					focusComposer(owner);
			}
		}
	}

	refresh() {
		for (const [anchor, button] of this.buttons) {
			if (
				!anchor.isConnected ||
				!button.isConnected ||
				anchor.parentElement !== button.parentElement
			) {
				button.remove();
				this.buttons.delete(anchor);
			}
		}
		const selected = getChannelId();
		this.prompt.checkAnchor();
		this.channel = selected;
		for (const anchor of document.querySelectorAll<HTMLElement>(anchors)) {
			let button = this.buttons.get(anchor);
			if (!button) {
				button = document.createElement("button");
				button.type = "button";
				button.className = "encryptionButton";
				button.innerHTML = iconLockPlus;
				button.setAttribute("aria-haspopup", "dialog");
				button.setAttribute("aria-expanded", "false");
				this.buttons.set(anchor, button);
				anchor.after(button);
			}
			const id = channelFor(anchor);
			const ready =
				!this.store.sendingPaused &&
				(!this.store.vaultError || !this.store.protected(id));
			const state =
				!ready || !selected || selected !== id
					? "blocked"
					: this.store.key(id)
						? "on"
						: this.store.protected(id)
							? "locked"
							: "off";
			const label =
				state === "blocked"
					? "Sending paused"
					: state === "locked"
						? this.store.vaultLocked
							? "Unlock vault"
							: "Unlock"
						: state === "on"
							? "On"
							: "Off";
			button.dataset.state = state;
			button.title =
				"Encryption · " + label + ". Right-click for settings. " + warning;
			button.setAttribute("aria-label", button.title);
			button.disabled = this.store.status === "loading" || !id || selected !== id;
			const owner = button;
			const activate = (settings: boolean) => {
				if (
					owner.disabled ||
					!owner.isConnected ||
					channelFor(anchor) !== id ||
					getChannelId() !== id
				) {
					this.refresh();
					return;
				}
				if (this.pending) return;
				if (settings) this.prompt.show(id, owner);
				else void this.toggle(id, owner);
			};
			button.onclick = () => activate(false);
			button.oncontextmenu = (event) => {
				event.preventDefault();
				event.stopPropagation();
				activate(true);
			};
			button.onkeydown = (event) => {
				if (
					event.key === "ContextMenu" ||
					(event.shiftKey && event.key === "F10")
				) {
					event.preventDefault();
					activate(true);
				}
			};
		}
	}
}
