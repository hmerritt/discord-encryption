import { ChannelStore } from "../../state/store";
import { MIN_PASSPHRASE, importPassphrase } from "../crypto";
import { getChannelId } from "../helpers";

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
		const input = this.dialog.querySelector("input");
		if (input) input.value = "";
		this.dialog.remove();
		this.dialog = undefined;
	}

	show(id: string, owner: HTMLButtonElement) {
		if (this.open || this.store.status === "loading") return;
		const dialog = document.createElement("dialog");
		this.dialog = dialog;
		dialog.className = "encryptionDialog";
		const form = document.createElement("form");
		const title = document.createElement("h2");
		const help = document.createElement("p");
		const controls = document.createElement("div");
		const error = document.createElement("p");
		error.setAttribute("role", "alert");
		form.append(title, help, error, controls);
		dialog.append(form);
		const button = (text: string, action?: () => void) => {
			const b = document.createElement("button");
			b.type = action ? "button" : "submit";
			b.textContent = text;
			if (action) b.onclick = action;
			controls.append(b);
			return b;
		};
		const current = () => this.dialog === dialog && id === getChannelId();
		const close = () => {
			if (this.dialog !== dialog) return;
			this.close();
			if (owner.isConnected && id === getChannelId()) owner.focus();
		};
		const finish = () => {
			close();
			this.changed();
		};
		button("Cancel", close);
		dialog.oncancel = (evt) => {
			evt.preventDefault();
			close();
		};
		dialog.onclose = close;

		if (this.store.status !== "ready") {
			const legacy = this.store.status === "legacy";
			const invalid = this.store.status === "invalid";
			title.textContent = "Encryption settings need attention";
			help.textContent = legacy
				? "Version 4 keeps passphrases only until you stop the plugin. Back up your old settings first. Continuing removes saved passwords and keeps protected chats locked. Old messages need the previous version."
				: invalid
					? "Settings are unreadable or from an unknown version. Back them up before resetting. Reset removes all saved data and turns protection off in every chat."
					: "Could not access your settings. Sending is paused. Retry after checking BetterDiscord storage.";
			button(
				legacy
					? "Remove passwords and upgrade"
					: invalid
						? "Reset all settings"
						: "Retry",
				async () => {
					if (!current()) return;
					if (legacy || invalid) this.store.recover();
					else await this.store.load();
					finish();
				}
			);
		} else {
			title.textContent = this.store.key(id)
				? "Change chat passphrase"
				: "Protect this chat";
			help.textContent =
				"Use a shared passphrase of at least " +
				MIN_PASSPHRASE +
				" characters. Only text is encrypted. Re-enter it after restarting the plugin.";
			const input = document.createElement("input");
			input.type = "password";
			input.autocomplete = "new-password";
			input.placeholder = "Chat passphrase";
			input.setAttribute("aria-label", "Chat passphrase");
			input.autofocus = true;
			form.insertBefore(input, error);
			if (this.store.protected(id)) {
				button("Turn protection off", () => {
					if (current()) {
						this.store.disable(id);
						finish();
					}
				});
				if (this.store.key(id))
					button("Lock now", () => {
						if (current()) {
							this.store.forget(id);
							finish();
						}
					});
			}
			const confirm = button(this.store.key(id) ? "Change passphrase" : "Unlock");
			confirm.disabled = true;
			input.oninput = () => {
				error.textContent = "";
				confirm.disabled = input.value.trim().length < MIN_PASSPHRASE;
			};
			form.onsubmit = async (evt) => {
				evt.preventDefault();
				if (!current() || confirm.disabled) return;
				confirm.disabled = true;
				input.disabled = true;
				try {
					const key = await importPassphrase(input.value);
					if (!current()) return;
					this.store.unlock(id, key);
					finish();
				} catch {
					if (!current()) return;
					input.disabled = false;
					error.textContent =
						"Unable to use this passphrase. Check that Web Crypto is available.";
					confirm.disabled = false;
				}
			};
		}
		dialog.setAttribute("aria-label", title.textContent);
		document.body.append(dialog);
		if (typeof dialog.showModal === "function") dialog.showModal();
		else dialog.open = true;
	}
}
