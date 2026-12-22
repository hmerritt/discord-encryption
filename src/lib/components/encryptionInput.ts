import { ChannelStore } from "../../state/store";
import { MIN_PASSPHRASE } from "../crypto";
import { getAccountId, getChannelId } from "../helpers";
import { type PasswordForm, passwordForm, wipe } from "./passwordForm";

type Page = "chat" | "vault" | "setup" | "remove" | "reset" | "forget";

export class PassphraseDialog {
	private dialog?: HTMLDialogElement;
	constructor(
		private store: ChannelStore,
		private changed: () => void
	) {}
	get open() {
		return !!this.dialog;
	}

	close() {
		if (!this.dialog) return;
		wipe(this.dialog);
		this.dialog.remove();
		this.dialog = undefined;
	}

	show(id: string, owner: HTMLButtonElement, quickUnlock = false) {
		const store = this.store;
		if (this.open || store.status === "loading") return;
		const account = getAccountId();
		const dialog = document.createElement("dialog");
		this.dialog = dialog;
		dialog.className = "encryptionDialog";
		const close = () => {
			if (this.dialog !== dialog) return;
			this.close();
			if (owner.isConnected && id === getChannelId()) owner.focus();
		};
		dialog.oncancel = (event) => {
			event.preventDefault();
			if (!dialog.querySelector("form")?.inert) close();
		};
		dialog.onclose = close;

		const render = (page: Page) => {
			const finish = () => {
				close();
				this.changed();
			};
			const ui = passwordForm(
				dialog,
				() =>
					this.dialog === dialog &&
					id === getChannelId() &&
					account === getAccountId(),
				close,
				finish,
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
			if (store.vaultLocked) {
				heading(
					"Unlock saved passwords",
					"Enter the master password for this account. Manually locked chats will stay locked."
				);
				const master = field("Master password");
				button("Reset vault", () => render("reset"));
				if (store.protected(id))
					button("Turn protection off", () => {
						store.disable(id);
						finish();
					});
				submit(
					"Unlock vault",
					master,
					(value) => store.unlockVault(value),
					"Could not unlock the vault. Check your master password and try again."
				);
				return;
			}
			if (page === "vault") {
				const automatic = store.mode === "automatic";
				heading(
					"Saved passwords on this device",
					automatic
						? "Automatic unlock is on. Anyone with access to this Discord profile could use the local key. Set a master password to require it once per session."
						: "This account requires a master password once per session. Switching to automatic unlock stores a local key in this Discord profile."
				);
				button("Back", () => render("chat"));
				button(automatic ? "Set master password" : "Use automatic unlock", () =>
					render(automatic ? "setup" : "remove")
				);
				button("Reset vault", () => render("reset"));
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

			this.chat(ui, id, finish, render, quickUnlock && page === "chat");
		};
		document.body.append(dialog);
		render("chat");
		if (typeof dialog.showModal === "function") dialog.showModal();
		else dialog.open = true;
	}

	private chat(
		ui: PasswordForm,
		id: string,
		finish: () => void,
		render: (page: Page) => void,
		quickUnlock: boolean
	) {
		const store = this.store;
		const { heading, button, field, submit, run, form, title, help } = ui;
		const active = !!store.key(id);
		const saved = store.saved(id);
		const protectedChat = store.protected(id);
		const mode =
			store.mode === "master"
				? "Master password required each session."
				: "Automatic unlock is on.";
		heading(
			active
				? "Chat protected"
				: protectedChat
					? "Chat locked"
					: "Protect this chat",
			active
				? "Only typed text is encrypted. " + mode
				: saved
					? protectedChat
						? "Unlock with the saved password to read and send protected text."
						: "Protection is off. Turning it on reuses the saved password and keeps any manual lock."
					: "Only typed text is encrypted. Confirm a shared passphrase of at least " +
						MIN_PASSPHRASE +
						" characters to save it on this device. " +
						mode
		);
		button("Vault settings", () => render("vault"));
		if (protectedChat)
			button("Turn protection off", () => {
				store.disable(id);
				finish();
			});
		if (saved) button("Forget password", () => render("forget"));
		if (saved && !active) {
			const unlock = () =>
				run(
					() => (protectedChat ? store.unlock(id) : store.enable(id)),
					"Could not use the saved password. Retry or forget this password."
				);
			button(protectedChat ? "Unlock" : "Turn protection on", unlock).className =
				"primary";
			if (quickUnlock && protectedChat) void unlock();
			return;
		}
		const input = field(active ? "New chat passphrase" : "Chat passphrase");
		const confirm = submit(
			active ? "Change passphrase" : "Unlock",
			input,
			(value) => store.unlock(id, value),
			"Unable to use this passphrase. Check that Web Crypto is available."
		);
		if (active) {
			const lock = button("Lock now", () => {
				store.lock(id);
				finish();
			});
			lock.className = "lockNow";
			title.before(lock);
			const edit = document.createElement("div");
			edit.className = "passwordRow";
			help.after(edit);
			edit.append(input, confirm);
			this.savedPassword(ui, id);
			form.classList.add("activeChat");
		}
	}

	private savedPassword(ui: PasswordForm, id: string) {
		const { button, run, field, current, help } = ui;
		const store = this.store;
		const revealed = field("Saved password");
		revealed.autofocus = false;
		revealed.readOnly = true;
		revealed.type = "text";
		const mask = "••••••••••••";
		revealed.placeholder = mask;
		const reveal = button("Reveal", () => {
			if (revealed.value) {
				revealed.value = "";
				reveal.textContent = "Reveal";
				return;
			}
			void run(
				async () => {
					const value = await store.password(id);
					if (!current()) return;
					revealed.value = value;
					reveal.textContent = "Hide";
				},
				"Could not reveal this password.",
				() => {}
			);
		});
		const copy = button("Copy password", () =>
			run(
				async () => {
					const value = await store.password(id);
					if (current()) await window.navigator.clipboard.writeText(value);
				},
				"Clipboard unavailable. Reveal the password to copy it manually.",
				() => {
					copy.textContent = "Copied";
				}
			)
		);
		const label = document.createElement("strong");
		label.textContent = "Saved password";
		const row = document.createElement("div");
		row.className = "passwordRow";
		row.append(revealed, reveal, copy);
		const note = document.createElement("p");
		note.className = "clipboardNote";
		note.textContent = "Clipboard history may retain copied passwords.";
		help.after(label, row, note);
	}
}
