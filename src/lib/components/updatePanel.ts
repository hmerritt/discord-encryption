import { RELEASES, RELEASE_API, VERSION } from "../../config";
import { ChannelStore } from "../../state/store";

// GitHub's latest stable release must have three numeric components.
function parseTag(tag: unknown) {
	if (typeof tag !== "string") return;
	const match =
		/^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:\+[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?$/.exec(
			tag
		);
	if (!match) return;
	const parts = match[1].split(".").map(Number);
	if (parts.every(Number.isSafeInteger)) return { version: match[1], parts };
}

export function newerRelease(tag: unknown, current = VERSION) {
	const candidate = parseTag(tag),
		installed = parseTag(current);
	if (!candidate || !installed) return;
	for (let i = 0; i < 3; i++) {
		if (candidate.parts[i] !== installed.parts[i])
			return candidate.parts[i] > installed.parts[i]
				? candidate.version
				: undefined;
	}
}

export class UpdatePanel {
	private controller = new AbortController();
	private panel?: HTMLElement;

	async check(store: ChannelStore, changed: () => void) {
		const { signal } = this.controller;
		try {
			const response = await fetch(RELEASE_API, {
				signal,
				credentials: "omit",
				referrerPolicy: "no-referrer"
			});
			if (!response.ok || signal.aborted) return;
			const release = await response.json();
			const version = newerRelease(release?.tag_name);
			if (
				!version ||
				release.draft ||
				release.prerelease ||
				signal.aborted ||
				store.status !== "ready" ||
				store.ignoredRelease === version
			)
				return;
			const panel = document.createElement("aside");
			panel.className = "encryptionUpdate";
			const link = document.createElement("a");
			link.textContent = "Encryption " + version + " available";
			link.href = RELEASES;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			const dismiss = document.createElement("button");
			dismiss.textContent = "Skip this version";
			dismiss.onclick = () => {
				if (signal.aborted) return;
				if (!store.dismiss(version)) changed();
				panel.remove();
			};
			panel.append(link, dismiss);
			this.panel = panel;
			document.body.append(panel);
		} catch {
			// Availability of GitHub must never affect sending.
		}
	}

	stop() {
		this.controller.abort();
		this.panel?.remove();
	}
}
