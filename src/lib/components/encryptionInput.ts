import { ChannelStore } from "../../state/store";
import { MIN_PASSPHRASE } from "../crypto";
import { channelFor, focusComposer, getAccountId, getChannelId } from "../helpers";
import { arrow, check, copy, eye, hide, icon, more } from "./icons";
import { lockPopover } from "./lockPopover";
import { type PasswordForm, passwordForm, wipe } from "./passwordForm";

type Page =
	"chat" | "more" | "change" | "vault" | "setup" | "remove" | "reset" | "forget";
type Intent = "settings" | "toggle" | "retry";

export class PassphraseDialog {
	private dialog?: HTMLDialogElement;
	private leaving?: HTMLDialogElement;
	private owner?: HTMLButtonElement;
	private detach?: (fade: boolean) => void;
	private busy = false;
	constructor(
		private store: ChannelStore,
		private changed: () => void
	) {}
	get open() {
		return !!this.dialog || this.busy;
	}

	checkAnchor() {
		if (
			this.owner &&
			(!this.owner.isConnected || channelFor(this.owner) !== getChannelId())
		)
			this.close();
	}

	close(fade = false) {
		this.leaving?.remove();
		this.leaving = undefined;
		if (!this.dialog) return;
		wipe(this.dialog);
		this.detach?.(fade);
		if (this.dialog.isConnected) this.leaving = this.dialog;
		this.detach = undefined;
		this.owner = undefined;
		this.dialog = undefined;
	}

	show(id: string, owner: HTMLButtonElement, intent: Intent = "settings") {
		const store = this.store;
		if (this.open || store.status === "loading") return;
		this.close();
		const account = getAccountId();
		const dialog = document.createElement("dialog");
		this.owner = owner;
		this.dialog = dialog;
		dialog.className = "encryptionDialog";
		const close = (restoreFocus = true) => {
			if (this.dialog !== dialog) return;
			this.close(true);
			if (restoreFocus && owner.isConnected && id === getChannelId())
				owner.focus({ preventScroll: true });
		};
		const finish = () => {
			if (this.dialog === dialog) {
				close(false);
				if (
					owner.isConnected &&
					id === getChannelId() &&
					account === getAccountId()
				)
					focusComposer(owner);
			}
			this.changed();
		};
		const focus = () =>
			(
				dialog.querySelector<HTMLInputElement>("input:not([readonly])") ?? dialog
			).focus({ preventScroll: true });
		const render = (page: Page) => {
			dialog.scrollTop = 0;
			paint(page);
			if (dialog.isConnected) focus();
		};
		const paint = (page: Page) => {
			dialog.setAttribute("aria-label", "Encryption settings");
			const ui = passwordForm(
				dialog,
				() =>
					this.dialog === dialog &&
					owner.isConnected &&
					channelFor(owner) === id &&
					id === getChannelId() &&
					account === getAccountId(),
				close,
				finish,
				(busy) => {
					this.busy = busy;
				},
				() => {
					if (!store.vaultError || page === "reset") return false;
					this.changed();
					render("chat");
					return true;
				}
			);
			const { heading, button, run, field, submit } = ui;
			if (store.status === "missing") {
				heading(
					"Chat protection settings are missing",
					"Saved passwords remain on this device. Sending is paused. Restore your settings and retry, or mark every saved chat as protected and locked. Review any chats that had no saved password."
				);
				button("Retry", () =>
					run(() => store.load(), "Could not load settings.")
				);
				button("Protect saved chats", () =>
					run(() => store.recover(), "Could not restore protection.")
				);
				return;
			}
			if (store.status !== "ready") {
				const legacy = store.status === "legacy";
				const invalid = store.status === "invalid";
				heading(
					"Encryption settings need attention",
					legacy
						? "Back up your old settings first. Upgrading removes legacy passwords and keeps protected chats locked. Old messages need the previous version."
						: invalid
							? "Back up the unreadable settings before resetting. This removes protection settings for all accounts. Saved passwords stay encrypted. You will need to review chat protection again."
							: store.status === "write-error"
								? "Could not save your settings. Sending is paused. Check storage and retry this change before restarting Discord."
								: "Could not confirm the Discord account or access settings. Sending is paused. Check BetterDiscord storage and retry."
				);
				button(
					legacy
						? "Remove passwords and upgrade"
						: invalid
							? "Reset all settings"
							: "Retry",
					() =>
						run(
							() => (legacy || invalid ? store.recover() : store.retry()),
							"Could not load settings."
						)
				);
				return;
			}

			if (page === "reset") {
				heading(
					"Reset this account’s vault?",
					"Permanently delete all saved passwords for this Discord account on this device and return to automatic unlock. Chat protection and manual locks stay in place. You need each original chat password to read old messages."
				);
				button("Delete all saved passwords", () =>
					run(
						() => store.resetVault(),
						"Reset failed. Check storage and try again."
					)
				).className = "danger";
				return;
			}
			if (store.vaultError) {
				heading(
					"Saved passwords unavailable",
					"Protected chats are locked. Check local storage and retry before considering a reset."
				);
				button("Retry", () => run(() => store.load(), "Could not reopen vault."));
				button("Reset vault", () => render("reset"));
				return;
			}
			if (page === "more") {
				ui.form.className = "menu";
				if (store.key(id)) {
					button("Lock now", () => {
						store.lock(id);
						finish();
					});
					button("Change passphrase", () => render("change"));
				} else if (store.protected(id)) {
					button("Turn protection off", () => {
						store.disable(id);
						finish();
					});
				}
				if (store.vaultLocked) button("Reset vault", () => render("reset"));
				else {
					button("Vault settings", () => render("vault"));
					if (store.saved(id))
						button("Forget password", () => render("forget")).className =
							"danger";
				}
				button("Back", () => render("chat"));
				return;
			}
			if (store.vaultLocked) {
				const master = field("Master password");
				const confirm = submit(
					"Unlock vault",
					master,
					async (value) => {
						await store.unlockVault(value);
						if (
							!ui.current() ||
							intent !== "toggle" ||
							store.key(id) ||
							!store.saved(id)
						)
							return;
						await store.useSaved(id, ui.current);
					},
					"Could not unlock saved passwords. Check your master password and try again.",
					undefined,
					() => {
						if (intent === "toggle" && store.saved(id)) return finish();
						this.changed();
						render("chat");
					}
				);
				this.entry(ui, master, confirm, render);
				return;
			}
			if (page === "vault") {
				const automatic = store.mode === "automatic";
				heading(
					"Saved passwords on this device",
					automatic
						? "Automatic unlock is on. Anyone with access to this Discord profile could use the local key. Set a master password to require it once per session."
						: "This account requires a master password once per session. Switching to automatic unlock stores a local key in this Discord profile.",
					() => render("more")
				);
				ui.form.className = "menu";
				button(automatic ? "Set master password" : "Use automatic unlock", () =>
					render(automatic ? "setup" : "remove")
				);
				button("Reset vault", () => render("reset")).className = "danger";
				return;
			}
			if (page === "setup" || page === "remove") {
				const setup = page === "setup";
				heading(
					setup ? "Set master password" : "Use automatic unlock",
					setup
						? "Choose a unique master password of at least " +
								MIN_PASSPHRASE +
								" characters. If you forget it, the only option is to reset the vault and lose saved passwords."
						: "Confirm your current master password. Saved chats will open automatically after restart, except those you locked manually."
				);
				const master = field(setup ? "New master password" : "Master password");
				submit(
					setup ? "Save master password" : "Confirm automatic unlock",
					master,
					(value) => store.changeMode(value),
					"Could not switch modes. Check the password and local storage. The previous mode is unchanged.",
					setup ? field("Confirm master password") : undefined
				);
				return;
			}
			if (page === "forget") {
				heading(
					"Forget this chat password?",
					"Delete the saved password and hide decrypted messages. Protection stays as set. Keep a copy if you need to read old messages."
				);
				button("Delete chat password", () =>
					run(() => store.forget(id), "Could not delete password.")
				).className = "danger";
				return;
			}

			if (page === "change" || !store.saved(id)) {
				const changing = page === "change";
				const input = field(changing ? "New chat passphrase" : "Chat passphrase");
				input.placeholder =
					(changing ? "New passphrase" : "Passphrase") +
					" (" +
					MIN_PASSPHRASE +
					"+)";
				input.title = "At least " + MIN_PASSPHRASE + " characters";
				const confirm = submit(
					changing ? "Change passphrase" : "Unlock",
					input,
					(value) => store.unlock(id, value, ui.current),
					"Unable to use this passphrase. Check that Web Crypto is available."
				);
				this.entry(ui, input, confirm, render);
				return;
			}
			if (store.key(id)) this.savedPassword(ui, id);
			else {
				const protectedChat = store.protected(id);
				const failure =
					"Could not use the saved password. Retry or forget this password.";
				if (intent === "retry") ui.error.textContent = failure;
				button(protectedChat ? "Unlock" : "Turn protection on", () =>
					run(() => store.useSaved(id, ui.current), failure)
				).className = "primary";
				ui.form.className = "compact";
			}
			this.more(ui, render);
		};
		render("chat");
		this.detach = lockPopover(dialog, owner, close);
		focus();
	}

	private more(ui: PasswordForm, render: (page: Page) => void) {
		icon(
			ui.button("More", () => render("more")),
			"More",
			more
		);
	}

	private entry(
		ui: PasswordForm,
		input: HTMLInputElement,
		confirm: HTMLButtonElement,
		render: (page: Page) => void
	) {
		ui.form.className = "compact entry";
		const reveal = ui.button("Show entry", () => {
			const masked = input.type === "password";
			input.type = masked ? "text" : "password";
			icon(reveal, masked ? "Hide entry" : "Show entry", masked ? hide : eye);
			input.focus();
		});
		icon(reveal, "Show entry", eye);
		icon(confirm, confirm.textContent!, arrow);
		ui.controls.prepend(reveal, input);
		this.more(ui, render);
	}

	private savedPassword(ui: PasswordForm, id: string) {
		const { button, run, field, current, controls } = ui;
		ui.form.className = "compact saved";
		const revealed = field("Saved password");
		revealed.autofocus = false;
		revealed.readOnly = true;
		revealed.type = "text";
		revealed.placeholder = "••••••••••••";
		const reveal = button("Reveal", () => {
			if (revealed.value) {
				revealed.value = "";
				icon(reveal, "Reveal", eye);
				return;
			}
			void run(
				async () => {
					const value = await this.store.password(id);
					if (!current()) return;
					revealed.value = value;
					icon(reveal, "Hide", hide);
				},
				"Could not reveal this password.",
				() => {}
			);
		});
		icon(reveal, "Reveal", eye);
		controls.append(revealed);
		const clipboard = button("Copy password", () =>
			run(
				async () => {
					const value = await this.store.password(id);
					if (current()) await window.navigator.clipboard.writeText(value);
				},
				"Clipboard unavailable. Reveal the password to copy it manually.",
				() => {
					icon(clipboard, "Copied", check);
					window.setTimeout(() => {
						if (current()) resetCopy();
					}, 1400);
				}
			)
		);
		const resetCopy = () => {
			icon(clipboard, "Copy password", copy);
			clipboard.title = "Copy password · Clipboard history may retain a copy.";
		};
		resetCopy();
	}
}
