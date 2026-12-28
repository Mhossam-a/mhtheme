import { prefs, density, apply_density, save_prefs } from "./core";
import { apply_motion, motion } from "./motion";
import { apply_tabs, tabs_on } from "./tabs";
import { __ } from "./text";

// Adds the choices of each person next to light and dark, in the dialog people already use for the look of the desk.
// The off switch is here even when the theme is off, so there is always a way back.
export function setup_appearance() {
	const Switcher = frappe.ui.ThemeSwitcher;
	if (!Switcher) return;
	const setup_dialog = Switcher.prototype.setup_dialog;
	Switcher.prototype.setup_dialog = function () {
		setup_dialog.call(this);
		if (!prefs.off) {
			spacing().appendTo(this.dialog.$body);
			extras().appendTo(this.dialog.$body);
		}
		look().appendTo(this.dialog.$body);
		if (frappe.model.can_write("Mhtheme Settings")) settings(this.dialog).appendTo(this.dialog.$body.find(".mh-look-switch"));
	};
}

export async function use_theme(on) {
	await save_prefs({ off: on ? 0 : 1 });
	// The page is loaded again from the server, so nothing of the other look is left behind.
	window.location.assign("/desk");
}

function look() {
	return $(`<div class="mh-look-switch" style="margin: 12px 0"><button type="button" class="btn btn-default btn-sm">${
		prefs.off ? __("Use the look of the theme") : __("Use the original ERPNext look")
	}</button></div>`).on("click", "button", () => use_theme(!!prefs.off));
}

function settings(dialog) {
	return $(`<button type="button" class="btn btn-default btn-sm" data-settings>${__("Theme settings")}</button>`).on("click", (e) => {
		e.stopPropagation();
		dialog.hide();
		$(".modal.show").modal("hide");
		frappe.set_route("Form", "Mhtheme Settings");
	});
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

function extras() {
	const option = (name, on, label) => `<label><input type="checkbox" name="${name}" ${on ? "checked" : ""}>${label}</label>`;
	return $(`<fieldset class="mh-density">${frappe.is_mobile() ? "" : option("tabs", tabs_on(), __("Tabs for the open pages"))}${option("motion", motion(), __("Light motion"))}</fieldset>`).on(
		"change",
		"input",
		({ target }) => {
			save_prefs({ [target.name]: target.checked ? "on" : "off" });
			target.name === "tabs" ? apply_tabs() : apply_motion();
		}
	);
}

Object.assign(mhtheme, { use_theme });
