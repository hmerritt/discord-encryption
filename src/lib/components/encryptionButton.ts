import { ChannelStore } from "../../state/store";
import { channelFor, getChannelId, notify } from "../helpers";
import { PassphraseDialog } from "./encryptionInput";
import { iconLockPlus } from "./icons";

const anchors = '[class*="attachWrapper"]';
const composer = 'form,[class*="channelTextArea"]';
const warning =
	"Only typed text is encrypted. File uploads, stickers and other message types are unsupported.";

export class LockControls {
	channel = "";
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
		private prompt: PassphraseDialog
	) {}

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
		this.prompt.close();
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
		this.channel = selected;
		for (const anchor of document.querySelectorAll<HTMLElement>(anchors)) {
			let button = this.buttons.get(anchor);
			if (!button) {
				button = document.createElement("button");
				button.type = "button";
				button.className = "encryptionButton";
				button.innerHTML = iconLockPlus;
				button.append(document.createElement("span"));
				this.buttons.set(anchor, button);
				anchor.after(button);
			}
			const id = channelFor(anchor);
			const ready =
				!this.store.sendingPaused &&
				(!this.store.vaultError || !this.store.protected(id));
			const quick =
				this.store.manual(id) &&
				this.store.saved(id) &&
				!this.store.vaultLocked &&
				this.store.protected(id) &&
				ready;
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
							? "Text only"
							: "Off";
			button.dataset.state = state;
			const span = button.querySelector("span")!;
			if (span.textContent !== label) span.textContent = label;
			button.title =
				"Encryption · " +
				label +
				". " +
				(quick ? "Right-click for settings. " : "") +
				warning;
			button.setAttribute("aria-label", button.title);
			button.disabled = this.store.status === "loading" || !id || selected !== id;
			const owner = button;
			const edit = (unlock: boolean) => {
				if (
					!owner.isConnected ||
					channelFor(anchor) !== id ||
					getChannelId() !== id
				) {
					this.refresh();
					return;
				}
				this.prompt.show(id, owner, unlock);
			};
			button.onclick = () => edit(quick);
			button.oncontextmenu = (event) => {
				event.preventDefault();
				edit(false);
			};
		}
	}
}
