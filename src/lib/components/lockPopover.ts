// Keep the settings outside Discord's clipped composer without changing host styles.
export function lockPopover(
	dialog: HTMLDialogElement,
	owner: HTMLButtonElement,
	dismiss: (restoreFocus: boolean) => void
) {
	const position = () => {
		const anchor = owner.getBoundingClientRect();
		const edge = 8;
		// Leave room for the composer's own vertical padding around the icon.
		const above = anchor.top - 16;
		const below = anchor.bottom + 16;
		const left = anchor.left + anchor.width / 2 - 26;
		const rightLimit = window.innerWidth - dialog.offsetWidth - edge;
		dialog.style.left = Math.max(edge, Math.min(left, rightLimit)) + "px";
		// Prefer the space above the lock, including as the menu changes height.
		const flip =
			above < dialog.scrollHeight + edge && window.innerHeight - below > above;
		dialog.style.bottom = flip ? "auto" : window.innerHeight - above + "px";
		dialog.style.top = flip ? below + "px" : "auto";
		dialog.style.maxHeight =
			Math.max(0, (flip ? window.innerHeight - below : above) - edge) + "px";
	};
	const outside = (event: Event) => {
		const path = event.composedPath();
		// Wait for click or contextmenu on the lock so a right-click can close it.
		if (event.type === "pointerdown" && path.includes(owner)) return;
		if (!path.includes(dialog)) dismiss(false);
	};
	const escape = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return;
		event.preventDefault();
		event.stopPropagation();
		dismiss(true);
	};

	dialog.open = true;
	document.body.append(dialog);
	owner.setAttribute("aria-expanded", "true");
	position();
	const observer = window.ResizeObserver && new window.ResizeObserver(position);
	observer?.observe(dialog);
	observer?.observe(owner);
	observer?.observe(owner.parentElement!);
	window.addEventListener("resize", position);
	document.addEventListener("scroll", position, true);
	document.addEventListener("pointerdown", outside, true);
	document.addEventListener("click", outside, true);
	document.addEventListener("keydown", escape, true);

	const motion =
		!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches &&
		dialog.animate?.(
			[
				{ opacity: 0, transform: "translateY(10px)" },
				{ opacity: 1, transform: "none" }
			],
			{ duration: 280, easing: "ease", fill: "both" }
		);
	return (fade: boolean) => {
		owner.setAttribute("aria-expanded", "false");
		observer?.disconnect();
		window.removeEventListener("resize", position);
		document.removeEventListener("scroll", position, true);
		document.removeEventListener("pointerdown", outside, true);
		document.removeEventListener("click", outside, true);
		document.removeEventListener("keydown", escape, true);
		dialog.inert = true;
		if (fade && motion) {
			motion.onfinish = () => dialog.remove();
			motion.reverse();
		} else dialog.remove();
	};
}
