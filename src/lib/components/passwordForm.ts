import { MIN_PASSPHRASE } from "../crypto";

export function wipe(dialog: HTMLDialogElement) {
	for (const field of dialog.querySelectorAll("input")) field.value = "";
}

// A page owns its fields and callbacks. Replacing it invalidates async results
// from the previous page, including a pending reveal or clipboard request.
export function passwordForm(
	dialog: HTMLDialogElement,
	isCurrent: () => boolean,
	close: () => void,
	finish: () => void,
	setBusy: (busy: boolean) => void,
	onFailure: () => boolean
) {
	wipe(dialog);
	const form = document.createElement("form");
	form.autocomplete = "off";
	form.onsubmit = (event) => event.preventDefault();
	const title = document.createElement("h2");
	const help = document.createElement("p");
	const controls = document.createElement("div");
	controls.className = "actions";
	const error = document.createElement("p");
	error.setAttribute("role", "alert");
	form.append(title, help, controls, error);
	dialog.replaceChildren(form);

	const current = () => dialog.contains(form) && isCurrent();
	const heading = (text: string, detail: string, back?: () => void) => {
		title.textContent = text;
		help.textContent = detail;
		dialog.setAttribute("aria-label", text);
		button(back ? "Back" : "Cancel", back ?? close);
	};
	const field = (label: string) => {
		const input = document.createElement("input");
		input.type = "password";
		input.autocomplete = "new-password";
		input.placeholder = label;
		input.setAttribute("aria-label", label);
		input.autofocus = !form.querySelector("input");
		form.insertBefore(input, controls);
		return input;
	};
	const button = (label: string, action?: () => void) => {
		const b = document.createElement("button");
		b.type = action ? "button" : "submit";
		b.textContent = label;
		if (action)
			b.onclick = () => {
				if (current() && !form.inert) action();
			};
		controls.append(b);
		return b;
	};
	const run = async (
		action: () => Promise<unknown>,
		failure: string,
		success: () => void = finish
	) => {
		if (!current() || form.inert) return;
		error.textContent = "";
		form.inert = true;
		setBusy(true);
		try {
			await action();
			if (current()) success();
			else finish();
		} catch {
			if (!current()) finish();
			else if (!onFailure()) error.textContent = failure;
		} finally {
			form.inert = false;
			setBusy(false);
		}
	};
	const submit = (
		label: string,
		input: HTMLInputElement,
		action: (value: string) => Promise<unknown>,
		failure: string,
		repeat?: HTMLInputElement,
		success?: () => void
	) => {
		const confirm = button(label);
		confirm.disabled = true;
		const validate = () => {
			const mismatch = repeat && input.value !== repeat.value;
			error.textContent = mismatch && repeat.value ? "Passwords do not match." : "";
			confirm.disabled = !!mismatch || input.value.trim().length < MIN_PASSPHRASE;
		};
		input.oninput = validate;
		if (repeat) repeat.oninput = validate;
		form.onsubmit = (event) => {
			event.preventDefault();
			if (!current() || form.inert || confirm.disabled) return;
			const value = input.value;
			wipe(dialog);
			confirm.disabled = true;
			void run(() => action(value), failure, success);
		};
		return confirm;
	};
	return { form, controls, error, current, heading, field, button, run, submit };
}
export type PasswordForm = ReturnType<typeof passwordForm>;
