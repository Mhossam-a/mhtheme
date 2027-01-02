// How the desk looks for one person: its colour, its font, light or dark, and how close things stand. It opens from a
// button at the top of every page, and the same choices stand in "Switch Theme", where the way back is when the theme is off.
import { apply_density, density, prefs, save_prefs } from "./core";
import { font_cards, pick_look, scheme_cards, site_look } from "./looks";
import { apply_motion, motion } from "./motion";
import { apply_tabs, tabs_on } from "./tabs";
import { __ } from "./text";

export function setup_appearance() {
	const Switcher = frappe.ui.ThemeSwitcher;
	if (!Switcher) return;
	const setup_dialog = Switcher.prototype.setup_dialog;
	Switcher.prototype.setup_dialog = function () {
		setup_dialog.call(this);
		const { $body } = this.dialog;
		if (!prefs.off) $body.append(choices(), spacing(), extras());
		look().appendTo($body);
		if (frappe.model.can_write("Mhtheme Settings")) settings(() => this.dialog.hide()).appendTo($body.find(".mh-look-switch"));
	};
}

// ---- the button at the top of the page

export function setup_look_button() {
	const button = () =>
		$(`<button type="button" class="mh-look-button" aria-haspopup="dialog" aria-expanded="false" title="${__("Appearance")}">${BRUSH}<span>${__("Appearance")}</span></button>`).on("click", (e) => toggle(e.currentTarget));
	$(".mh-tabs").append(button());
	// The desktop has a bar of its own, and a person without tabs has the bar of the page.
	const place = () => {
		const $bar = $(".desktop-navbar.mh-has-find");
		if ($bar.length && !$bar.find(".mh-look-button").length) frappe.is_mobile() ? button().appendTo($bar) : button().prependTo($bar.children(".flex").last());
		// The bar of a page has no room for it on a phone, where the first page has the button.
		if (frappe.is_mobile()) return;
		if (!tabs_on()) {
			$(".page-head .page-actions:visible").each((i, el) => $(el).children(".mh-look-button").length || button().prependTo(el));
		} else $(".page-head .mh-look-button").remove();
	};
	$(document).on("page-change desktop_screen mh-tabs-change", () => setTimeout(place));
	place();
}

let $panel, from;

function toggle(button) {
	if ($panel) return shut();
	from = button;
	$panel = $(`<div class="mh-look-panel" role="dialog" aria-label="${__("Appearance")}"></div>`).append(mode(), choices(), spacing(), foot()).appendTo(document.body);
	const at = button.getBoundingClientRect();
	const wide = Math.min(372, window.innerWidth - 20);
	const end = frappe.utils.is_rtl() ? at.left : at.right - wide;
	$panel.css({ width: wide, top: at.bottom + 8, left: Math.max(10, Math.min(end, window.innerWidth - wide - 10)), maxHeight: window.innerHeight - at.bottom - 18 });
	button.setAttribute("aria-expanded", "true");
	$panel.find("button, input").first().trigger("focus");
	document.addEventListener("pointerdown", outside, true);
	document.addEventListener("keydown", escape, true);
	$(document).one("page-change.mh-look", shut);
}

function shut() {
	$panel?.remove();
	$panel = null;
	from?.setAttribute("aria-expanded", "false");
	$(document).off("page-change.mh-look");
	document.removeEventListener("pointerdown", outside, true);
	document.removeEventListener("keydown", escape, true);
}
const outside = (e) => !e.target.closest(".mh-look-panel, .mh-look-button") && shut();
function escape(e) {
	if (e.key !== "Escape") return;
	e.stopPropagation();
	shut();
	from?.focus();
}

// ERPNext keeps this one itself, on the user.
function mode() {
	const now = document.documentElement.getAttribute("data-theme-mode") || "light";
	const option = (value, label) => `<button type="button" data-mode="${value}" aria-pressed="${now === value}">${label}</button>`;
	return $(`<div class="mh-look-modes" role="group" aria-label="${__("Light or dark")}">${option("light", __("Light"))}${option("dark", __("Dark"))}${option("automatic", __("As the device"))}</div>`).on("click", "button", (e) => {
		const { mode } = e.currentTarget.dataset;
		$(e.delegateTarget).children().each((i, el) => el.setAttribute("aria-pressed", el === e.currentTarget));
		document.documentElement.setAttribute("data-theme-mode", mode);
		frappe.ui.set_theme();
		frappe.xcall("frappe.core.doctype.user.user.switch_theme", { theme: frappe.utils.to_title_case(mode) });
	});
}

function choices() {
	const $box = $('<div class="mh-looks"></div>');
	const draw = () => {
		const site = site_look();
		const chosen = prefs.scheme || prefs.font;
		$box.empty().append(
			scheme_cards(prefs.scheme || site.scheme, (value) => pick_look("scheme", value).then(draw)),
			font_cards(prefs.font || site.font, (value) => pick_look("font", value).then(draw)),
			chosen ? $(`<button type="button" class="mh-link">${__("Back to the color and font of the site")}</button>`).on("click", () => pick_look("scheme", "").then(() => pick_look("font", "")).then(draw)) : ""
		);
	};
	draw();
	return $box;
}

function foot() {
	const $foot = look();
	$foot.append(`<small>${__("To come back to the theme: your picture, then Switch Theme.")}</small>`);
	if (frappe.model.can_write("Mhtheme Settings")) settings(shut).insertBefore($foot.find("small"));
	return $foot;
}

export async function use_theme(on) {
	await save_prefs({ off: on ? 0 : 1 });
	// The page is loaded again from the server, so nothing of the other look is left behind.
	window.location.assign("/desk");
}

function look() {
	return $(`<div class="mh-look-switch" style="margin: 12px 0"><button type="button" class="btn btn-default btn-sm">${
		prefs.off ? __("Use the look of the theme") : __("Use the original ERPNext look")
	}</button></div>`).on("click", "button:not([data-settings])", () => use_theme(!!prefs.off));
}

function settings(close) {
	return $(`<button type="button" class="btn btn-default btn-sm" data-settings>${__("Settings for the whole site")}</button>`).on("click", (e) => {
		e.stopPropagation();
		close();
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
			$(document).trigger("mh-tabs-change");
		}
	);
}

const BRUSH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.300-1-1.600-1-2.700 0-.9.700-1.600 1.700-1.600H17a4 4 0 0 0 4-4C21 6.300 17 3 12 3Z"/><path d="M7.500 12h.01M9.500 7.800h.01M14.500 7.800h.01"/></svg>';

Object.assign(mhtheme, { use_theme });
