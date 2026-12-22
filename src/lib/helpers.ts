export const isChannelId = (id: unknown): id is string =>
	typeof id === "string" && /^\d{1,20}$/.test(id);

export const getAccountId = (): string => {
	const id = BdApi.Webpack.getStore?.("UserStore")?.getCurrentUser?.()?.id;
	return isChannelId(id) ? id : "";
};

export const getChannelId = (): string => {
	// Linked messages end in a message ID, not the destination.
	const route = /^\/channels\/(?:@me|\d+)\/(\d+)(?:\/\d+)?\/?$/.exec(
		window.location.pathname
	)?.[1];
	const selected = BdApi.Webpack.getStore?.("SelectedChannelStore")?.getChannelId?.();
	if (selected != null && (!isChannelId(selected) || (route && selected !== route)))
		return "";
	return selected ?? (isChannelId(route) ? route : "");
};

export const channelFor = (element: Element) => {
	const explicit = element
		.closest("[data-channel-id]")
		?.getAttribute("data-channel-id");
	if (explicit != null) return isChannelId(explicit) ? explicit : "";
	const message = element.closest('[id^="chat-messages-"]');
	return message?.id.match(/^chat-messages-(\d+)-\d+$/)?.[1] ?? getChannelId();
};

export function focusComposer(owner: HTMLButtonElement) {
	const input = owner
		.closest('form,[class*="channelTextArea"]')
		?.querySelector<HTMLElement>('[role="textbox"]');
	(input ?? owner).focus({ preventScroll: true });
}

export const notify = (message: string) =>
	BdApi.UI.showToast(message, { type: "error", timeout: 6000 });
