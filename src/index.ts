import { LockControls } from "./lib/components/encryptionButton";
import { PassphraseDialog } from "./lib/components/encryptionInput";
import { UpdatePanel } from "./lib/components/updatePanel";
import { getAccountId, getChannelId, notify } from "./lib/helpers";
import { MessageReader } from "./lib/messageReader";
import { SendGuard } from "./lib/sending";
import { styles } from "./lib/styles";
import { ChannelStore } from "./state/store";

// A stopped instance is never reused. Late callbacks cannot reach the next session.
class Session {
	private store = new ChannelStore();
	private prompt = new PassphraseDialog(this.store, () => this.changed());
	private controls = new LockControls(this.store, this.prompt);
	private guard = new SendGuard(
		this.store,
		() => this.prompt.open,
		() => this.controls.channel
	);
	private reader = new MessageReader(this.store);
	private updates = new UpdatePanel();
	private style = document.createElement("style");
	private stopped = false;
	private selection?: { removeChangeListener(listener: () => void): void };
	private users?: { removeChangeListener(listener: () => void): void };
	private onAccount = () => {
		if (this.stopped || this.store.account === getAccountId()) return;
		this.prompt.close();
		this.guard.invalidate();
		const pending = this.store.load();
		this.reader.refresh();
		this.controls.refresh();
		void pending.then(() => this.changed());
	};
	private onSelection = () => {
		if (this.controls.channel !== getChannelId()) this.switch();
	};
	private checkedUpdates = false;

	async start() {
		this.guard.install();
		const users = BdApi.Webpack.getStore?.("UserStore");
		if (
			typeof users?.addChangeListener === "function" &&
			typeof users?.removeChangeListener === "function"
		) {
			users.addChangeListener(this.onAccount);
			this.users = users;
		}
		const selection = BdApi.Webpack.getStore?.("SelectedChannelStore");
		if (
			typeof selection?.addChangeListener === "function" &&
			typeof selection?.removeChangeListener === "function"
		) {
			selection.addChangeListener(this.onSelection);
			this.selection = selection;
		}
		this.style.textContent = styles;
		document.head.append(this.style);
		this.controls.start();
		this.reader.start();
		await this.store.load();
		if (this.stopped) return;
		this.changed();
	}

	private changed() {
		if (this.stopped) return;
		this.guard.invalidate();
		this.reader.refresh();
		this.controls.refresh();
		if (this.store.status !== "ready") {
			notify("Sending paused. Use the encryption lock to review settings.");
		} else if (this.store.vaultError) {
			notify(
				"Saved passwords unavailable. Protected chats are locked. Use the lock to retry."
			);
		} else if (!this.checkedUpdates) {
			this.checkedUpdates = true;
			void this.updates.check(this.store, () => this.changed());
		}
	}

	switch() {
		if (this.stopped) return;
		if (this.store.account !== getAccountId()) return this.onAccount();
		this.prompt.close();
		this.guard.invalidate();
		this.controls.refresh();
		this.reader.refresh();
	}

	stop() {
		this.stopped = true;
		this.store.clear();
		this.updates.stop();
		this.controls.stop();
		this.reader.stop();
		this.style.remove();
		this.guard.stop();
		this.selection?.removeChangeListener(this.onSelection);
		this.users?.removeChangeListener(this.onAccount);
	}
}

export default class Encryption {
	private session?: Session;
	start() {
		if (this.session) return;
		const session = new Session();
		this.session = session;
		return session.start().catch((error) => {
			if (this.session !== session) return;
			this.stop();
			notify("Encryption could not start. Messages are not protected.");
			throw error;
		});
	}
	onSwitch() {
		this.session?.switch();
	}
	stop() {
		const session = this.session;
		this.session = undefined;
		session?.stop();
	}
}
