import { prefs, save_prefs, icon } from "./core";
import { __ } from "./text";

const LAYOUT = ["Section Break", "Column Break", "Tab Break", "Fold", "Heading", "HTML", "Button"];

export function setup_essentials() {
	$(document).on("form-refresh", (e, frm) => {
		add_button(frm);
		apply(frm);
	});
}

const is_on = (frm) => prefs.essentials.includes(frm.doctype);

function add_button(frm) {
	if (frm.meta.issingle || frm.mh_essentials_button) return refresh_button(frm);
	frm.mh_essentials_button = $(
		`<button type="button" class="mh-essentials-button">${icon("filter")}<span></span></button>`
	).on("click", () => {
		const essentials = is_on(frm)
			? prefs.essentials.filter((d) => d !== frm.doctype)
			: [...prefs.essentials, frm.doctype];
		save_prefs({ essentials });
		apply(frm);
	});
	const $tabs = $(frm.layout.wrapper).find(".form-tabs-list").first();
	if ($tabs.length) $tabs.append(frm.mh_essentials_button);
	else $(frm.layout.wrapper).prepend(frm.mh_essentials_button.addClass("alone"));
	refresh_button(frm);
}

function refresh_button(frm, hidden = 0) {
	const on = is_on(frm);
	frm.mh_essentials_button
		?.attr({ "aria-pressed": on, title: __("Shows required fields and fields that have a value") })
		.find("span")
		.text(on ? (hidden ? __("Essentials, {0} hidden", [hidden]) : __("Essentials")) : __("Essentials"));
}

function has_value(frm, field) {
	const value = frm.doc[field.df.fieldname];
	if (Array.isArray(value)) return value.length > 0;
	if (["Check", "Int", "Float", "Currency", "Percent"].includes(field.df.fieldtype)) return !!flt(value);
	return value !== undefined && value !== null && value !== "";
}

function apply(frm) {
	const on = is_on(frm);
	const $wrapper = $(frm.layout.wrapper).toggleClass("mh-essentials", on);
	$wrapper.find(".mh-extra").removeClass("mh-extra");
	let hidden = 0;
	if (on) {
		for (const field of frm.fields) {
			const df = field.df;
			if (!field.$wrapper || LAYOUT.includes(df.fieldtype) || df.reqd || df.bold || has_value(frm, field)) continue;
			// A field in an open edit must not vanish under the cursor.
			if (field.$wrapper[0].contains(document.activeElement)) continue;
			field.$wrapper.addClass("mh-extra");
			if (!field.$wrapper.hasClass("hide-control")) hidden++;
		}
		$wrapper.find(".form-section").each((i, section) => {
			const controls = [...section.querySelectorAll(".frappe-control")];
			const useful = controls.some(
				(c) => !c.classList.contains("mh-extra") && !c.classList.contains("hide-control")
			);
			if (controls.length && !useful) section.classList.add("mh-extra");
		});
	}
	refresh_button(frm, hidden);
}
