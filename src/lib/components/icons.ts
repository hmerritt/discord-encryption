export const iconLockPlus = html`<svg viewBox="0 0 24 24">
	<path
		fill="currentColor"
		d="M18,8H17V6A5,5 0 0,0 12,1A5,5 0 0,0 7,6V8H6A2,2 0 0,0 4,10V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V10A2,2 0 0,0 18,8M8.9,6C8.9,4.29 10.29,2.9 12,2.9C13.71,2.9 15.1,4.29 15.1,6V8H8.9V6M16,16H13V19H11V16H8V14H11V11H13V14H16V16Z"
	/>
</svg>`;

export const eye = html`<svg viewBox="0 0 24 24" aria-hidden="true">
	<path d="M2 12Q12 -4 22 12Q12 28 2 12Z" />
	<circle cx="12" cy="12" r="3.5" />
</svg>`;
export const hide = html`<svg viewBox="0 0 24 24" aria-hidden="true">
	<path d="M2 12Q12 -4 22 12Q12 28 2 12ZM3 3L21 21" />
	<circle cx="12" cy="12" r="3.5" />
</svg>`;
export const copy = html`<svg viewBox="0 0 24 24" aria-hidden="true">
	<rect x="8" y="8" width="12" height="13" rx="2" />
	<path d="M15 5V4Q15 3 14 3H5Q3 3 3 5V14Q3 16 5 16" />
</svg>`;
export const check = html`<svg viewBox="0 0 24 24" aria-hidden="true">
	<path d="M4 12L9 17L20 6" />
</svg>`;
export const more = html`<svg viewBox="0 0 24 24" aria-hidden="true">
	<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4" />
</svg>`;
export const arrow = html`<svg viewBox="0 0 24 24" aria-hidden="true">
	<path d="M4 12H20M13 5L20 12L13 19" />
</svg>`;

export function icon(button: HTMLButtonElement, label: string, svg: string) {
	button.classList.add("icon");
	button.title = label;
	button.setAttribute("aria-label", label);
	button.innerHTML = svg;
	return button;
}
