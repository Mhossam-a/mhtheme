import { boot, prefs, density, apply_density, save_prefs } from "./core";
import { __ } from "./text";

// Adds two choices next to light and dark, in the dialog people already use for the look of the desk.
// The off switch is here even when the theme is off, so there is always a way back.
export function setup_appearance() {
	const Switcher = frappe.ui.ThemeSwitcher;
	if (!Switcher) return;
	const setup_dialog = Switcher.prototype.setup_dialog;
	Switcher.prototype.setup_dialog = function () {
		setup_dialog.call(this);
		if (!prefs.off) spacing().appendTo(this.dialog.$body);
		look().appendTo(this.dialog.$body);
	};
}

export async function use_theme(on) {
	await save_prefs({ off: on ? 0 : 1 });
	// The page is loaded again from the server, so nothing of the other look is left behind.
	window.location.assign(boot.version >= 16 ? "/desk" : "/app");
}

function look() {
	return $(`<div class="mh-look-switch" style="margin: 12px 0"><button type="button" class="btn btn-default btn-sm">${
		prefs.off ? __("Use the look of the theme") : __("Use the original ERPNext look")
	}</button></div>`).on("click", "button", () => use_theme(!!prefs.off));
}

function spacing() {
	const option = (value, label) =>
		`<label><input type="radio" name="mh-density" value="${value}" ${density() === value ? "checked" : ""}>
		<span class="mh-density-sample" data-size="${value}"><i></i><i></i><i></i><i></i></span>${label}</label>`;
	return $(`<fieldset class="mh-density"><legend>${__("Spacing")}</legend>
		${option("comfortable", __("Comfortable"))}${option("compact", __("Compact"))}</fieldset>`).on(
		"change",
		"input",
		(e) => {
			save_prefs({ density: e.target.value });
			apply_density();
		}
	);
}

Object.assign(mhtheme, { use_theme });
