export const styles = css`
	.encryptionButton {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin: 0 6px;
		padding: 5px;
		color: var(--text-muted, #b9bbbe);
		font-size: 12px;
		white-space: nowrap;
		cursor: pointer;
	}
	.encryptionButton svg {
		width: 20px;
		height: 20px;
		fill: currentColor;
	}
	.encryptionButton[data-state="on"] {
		color: #43b581;
	}
	.encryptionButton[data-state="locked"],
	.encryptionButton[data-state="blocked"] {
		color: #f6bd60;
	}
	.encryptionDialog,
	.encryptionUpdate {
		color: var(--text-normal, #eceef5);
		background: var(--background-floating, #242529);
		padding: 20px;
		border-radius: 12px;
		border: 1px solid #81848a;
		box-shadow: 0 8px 32px #0005;
	}
	.encryptionDialog {
		margin: auto;
		width: min(420px, 85vw);
		max-height: 85vh;
		overflow: auto;
	}
	.encryptionDialog::backdrop {
		background: #0009;
	}
	.encryptionDialog h2 {
		margin: 0;
		font-size: 18px;
		line-height: 32px;
		font-weight: 600;
	}
	.encryptionDialog p {
		margin: 12px 0;
		line-height: 1.5;
	}
	.encryptionDialog [role="alert"] {
		color: #f38290;
	}
	.encryptionDialog form > div,
	.encryptionUpdate {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
	}
	.encryptionDialog button,
	.encryptionUpdate button,
	.encryptionDialog input {
		border: 1px solid #81848a;
		border-radius: 6px;
		padding: 8px 12px;
		color: inherit;
		background: transparent;
	}
	.encryptionDialog input {
		width: 100%;
		box-sizing: border-box;
		margin-bottom: 8px;
	}
	.encryptionDialog input[readonly] {
		font-family: monospace;
	}
	.encryptionDialog .passwordRow {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		margin-top: 8px;
	}
	.encryptionDialog .passwordRow input {
		min-width: 0;
		margin: 0;
	}
	.encryptionDialog .passwordRow:has(button[type="submit"]) {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.encryptionDialog .activeChat .actions {
		margin-top: 18px;
		padding-top: 12px;
		border-top: 1px solid #81848a66;
		justify-content: space-between;
	}
	.encryptionDialog .activeChat .actions button {
		border: none;
		padding: 4px 0;
		font-size: 13px;
	}
	.encryptionDialog .lockNow {
		float: right;
	}
	.encryptionDialog .clipboardNote {
		margin: 6px 0 18px;
		font-size: 13px;
		color: var(--text-muted, #b9bbbe);
	}
	.encryptionDialog button:hover:not(:disabled) {
		text-decoration: underline;
	}
	.encryptionDialog button.danger {
		background: #a32937;
		color: white;
	}
	.encryptionDialog button.primary,
	.encryptionDialog button[type="submit"] {
		background: #4752c4;
		color: #fff;
	}
	.encryptionDialog button:disabled {
		opacity: 0.55;
	}
	.encryptionDialog button,
	.encryptionUpdate button {
		cursor: pointer;
	}
	.encryptionDialog button:focus-visible,
	.encryptionButton:focus-visible,
	.encryptionDialog input:focus-visible {
		outline: 2px solid #789bff;
	}
	.encryptionUpdate {
		position: fixed;
		right: 20px;
		top: 48px;
		z-index: 9999;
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
