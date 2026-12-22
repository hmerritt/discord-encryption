export const styles = css`
	button.encryptionButton {
		appearance: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		align-self: center;
		flex: 0 0 36px;
		width: 36px;
		height: 36px;
		padding: 0;
		/* Offset Discord's attachment padding without moving the text field. */
		margin: 0;
		margin-inline: -10px 18px;
		border: 0;
		border-radius: 8px;
		outline: none;
		box-shadow: none;
		background: transparent;
		color: var(--interactive-normal, var(--text-muted, #b9bbbe));
		cursor: pointer;
		transition: color 180ms ease;
	}
	.encryptionButton svg {
		width: 22px;
		height: 22px;
	}
	.encryptionButton[data-state="on"] {
		color: #43b581;
	}
	.encryptionButton[data-state="locked"],
	.encryptionButton[data-state="blocked"] {
		color: #f6bd60;
	}
	.encryptionButton:hover svg {
		filter: brightness(1.12);
	}
	.encryptionButton:focus-visible svg {
		transform: scale(1.15);
		filter: brightness(1.18);
	}
	.encryptionDialog,
	.encryptionUpdate {
		color: var(--text-normal, #eceef5);
		background: var(--background-floating, var(--background-surface-higher, #242529));
		box-shadow: 0 4px 18px #0003;
	}
	dialog.encryptionDialog {
		position: fixed;
		z-index: 10000;
		margin: 0;
		padding: 0;
		width: min(312px, 100vw - 16px);
		max-width: none;
		border-radius: 10px;
		overflow: auto;
		font: 14px/1.4 var(--font-primary, "Segoe UI", sans-serif);
	}
	.encryptionDialog,
	.encryptionDialog button,
	.encryptionDialog input {
		box-sizing: border-box;
		border: 0;
		outline: none;
	}
	.encryptionDialog[inert] {
		pointer-events: none;
	}
	.encryptionDialog form {
		margin: 0;
		padding: 16px;
	}
	.encryptionDialog h2 {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
	}
	.encryptionDialog p {
		margin: 8px 0 12px;
	}
	.encryptionDialog :is(h2, p):empty {
		display: none;
	}
	.encryptionDialog [role="alert"] {
		margin: 10px 0 0;
		color: var(--text-danger, #f38290);
		font-size: 13px;
	}
	.encryptionDialog .actions,
	.encryptionUpdate {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
	}
	.encryptionDialog button,
	.encryptionDialog input {
		appearance: none;
		padding: 8px 10px;
		border-radius: 6px;
		font: inherit;
		color: inherit;
		box-shadow: none;
		background: transparent;
	}
	.encryptionDialog input {
		display: block;
		width: 100%;
		min-width: 0;
		margin: 0 0 8px;
		user-select: text;
		background: var(--background-secondary, #8882);
	}
	.encryptionDialog button {
		cursor: pointer;
		font-weight: 500;
	}
	.encryptionDialog button.danger {
		color: var(--text-danger, #f38290);
	}
	.encryptionDialog button.primary,
	.encryptionDialog form:not(.compact) button[type="submit"] {
		background: #4752c4;
		color: #fff;
	}
	.encryptionDialog button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.encryptionDialog .menu {
		padding: 6px;
	}
	.encryptionDialog .menu .actions {
		display: grid;
		justify-content: stretch;
		gap: 1px;
	}
	.encryptionDialog .menu button {
		text-align: left;
	}
	.encryptionDialog .menu h2:not(:empty) {
		margin: 10px 10px 0;
	}
	.encryptionDialog .menu p:not(:empty) {
		margin: 6px 10px 8px;
	}
	.encryptionDialog .compact {
		padding: 0;
	}
	.encryptionDialog .compact .actions {
		flex-wrap: nowrap;
		gap: 4px;
		height: 50px;
		padding: 0 8px;
		border-radius: 10px;
	}
	.encryptionDialog .compact .primary {
		flex: 1;
	}
	.encryptionDialog .compact [role="alert"] {
		margin: 0;
		padding: 10px 14px;
	}
	.encryptionDialog .saved .actions,
	.encryptionDialog .entry .actions {
		color: #082d22;
		background: #43b581;
		transition: background-color 180ms ease;
	}
	.encryptionDialog .entry .actions:has(button[type="submit"]:disabled) {
		background: #ff526b;
		color: #360913;
	}
	.encryptionDialog .compact input {
		flex: 1;
		width: 0;
		margin: 0;
		padding: 7px 4px;
		background: transparent;
		font-weight: 500;
	}
	.encryptionDialog .compact input::placeholder {
		color: inherit;
		opacity: 1;
	}
	.encryptionDialog .saved input:placeholder-shown {
		font-size: 16px;
		letter-spacing: 1.5px;
	}
	.encryptionDialog button.icon {
		display: grid;
		place-items: center;
		flex: 0 0 36px;
		height: 36px;
		padding: 0;
	}
	.encryptionDialog .icon svg {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.9;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.encryptionDialog button:enabled:hover,
	.encryptionDialog button:focus-visible,
	.encryptionDialog input[readonly]:focus-visible {
		background: color-mix(in srgb, currentColor 12%, transparent);
	}
	.encryptionDialog button.primary:focus-visible,
	.encryptionDialog button.primary:hover,
	.encryptionDialog
		form:not(.compact)
		button[type="submit"]:is(:hover, :focus-visible) {
		background: #3942ad;
	}
	@media (prefers-reduced-motion: reduce) {
		.encryptionButton,
		.encryptionDialog .entry .actions {
			transition: none;
		}
	}
	.encryptionUpdate {
		padding: 20px;
		border-radius: 12px;
		border: 1px solid #81848a;
		box-shadow: 0 8px 32px #0005;
		position: fixed;
		right: 20px;
		top: 48px;
		z-index: 9999;
	}
	.encryptionUpdate button {
		border: 1px solid #81848a;
		border-radius: 6px;
		padding: 8px 12px;
		color: inherit;
		background: transparent;
		cursor: pointer;
	}
	.encryptionUpdate a {
		color: var(--text-link, #8bcfff);
	}
	div[data-encryption-status="decrypted"] {
		color: #43b581 !important;
		white-space: break-spaces;
	}
	div[data-encryption-status="not-decrypted"] {
		color: #ff536e !important;
	}
`;
