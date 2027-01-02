// The page of Mhtheme Settings: what a site can choose about the theme, shown as it will look.
import { esc } from "./core";
import { module_picture, picture } from "./icons";
import { all_doctypes } from "./flow/registry";
import { font_cards, scheme_cards, site_look } from "./looks";
import { __ } from "./text";

const NAMES = { buying: "Buying", selling: "Selling", stock: "Stock", accounts: "Accounts", manufacturing: "Manufacturing", projects: "Projects", assets: "Assets", crm: "CRM", support: "Support", quality: "Quality" };
const LAYOUT = ["Section Break", "Column Break", "Tab Break", "Fold", "Heading", "HTML", "Button"];
const read = (value, other) => {
	try {
		return value ? JSON.parse(value) : other;
	} catch {
		return other;
	}
};

export function setup_settings() {
	frappe.ui.form.on("Mhtheme Settings", {
		refresh(frm) {
			looks(frm);
			colors(frm);
			kept(frm);
		},
		custom_brand_color: (frm) => looks(frm),
		// The colours and the start page are read when the desk loads.
		after_save: () => setTimeout(() => window.location.reload(), 500),
	});
}

// ---- the colour and the font of the whole site, each shown as it is

function looks(frm) {
	const pick = (field) => (value) => {
		if (field === "scheme") frm.set_value("custom_brand_color", "");
		frm.set_value(field, value);
		looks(frm);
	};
	frm.fields_dict.look_view.$wrapper.empty().append(
		$(`<div class="mh-set"><p>${__("For everyone on the site. Each person can choose another color or font for themselves from the appearance button at the top of every page.")}</p></div>`),
		scheme_cards(frm.doc.custom_brand_color ? "" : frm.doc.scheme || "Cobalt", pick("scheme")),
		font_cards(frm.doc.font || site_look().font, pick("font"))
	);
}

// ---- a tile for every module, which is its own preview

function colors(frm) {
	const ours = frm.doc.__onload?.colors || {};
	const own = read(frm.doc.module_colors, {});
	const name = (key) => (key === "people" ? __("Human resources") : frappe.boot.module_sidebars?.[NAMES[key]]?.label || window.__(NAMES[key]));
	const tiles = Object.entries(ours).map(([key, color]) => {
		const now = own[key] || color;
		const icon = module_picture(key === "people" ? "HR Setup" : NAMES[key]);
		return `<li style="--tile: ${esc(now)}"><label>${icon ? picture(icon) : ""}<b>${esc(name(key))}</b>
			<input type="color" data-key="${key}" value="${esc(now)}" aria-label="${esc(__("Color of {0}", [name(key)]))}"></label>
			${own[key] ? `<button type="button" data-back="${key}">${__("Original color")}</button>` : ""}</li>`;
	});
	const change = (key, value) => {
		const next = { ...read(frm.doc.module_colors, {}) };
		if (value && value !== ours[key]) next[key] = value;
		else delete next[key];
		frm.set_value("module_colors", Object.keys(next).length ? JSON.stringify(next) : "");
		colors(frm);
	};
	$(`<div class="mh-set"><p>${__("Press a module to change its color. One that is too light is made darker, so the words on it stay easy to read.")}</p>
		<ul class="mh-tiles">${tiles.join("")}</ul></div>`)
		.on("input", "input", (e) => e.target.closest("li").style.setProperty("--tile", e.target.value))
		.on("change", "input", (e) => change(e.target.dataset.key, e.target.value))
		.on("click", "[data-back]", (e) => change(e.currentTarget.dataset.back))
		.appendTo(frm.fields_dict.module_colors_view.$wrapper.empty());
}

// ---- the fields of each document that are never behind "more fields"

const label_of = (doctype, fieldname) => {
	const df = frappe.meta.get_docfield(doctype, fieldname);
	return df ? window.__(df.label || fieldname, null, doctype) : fieldname;
};

async function kept(frm) {
	const now = () => read(frm.doc.kept_fields, frm.doc.__onload?.kept || {});
	const save = (next) => {
		frm.set_value("kept_fields", JSON.stringify(next));
		kept(frm);
	};
	const offered = all_doctypes().filter((d) => frappe.model.can_read(d));
	const shown = Object.keys(now()).filter((d) => offered.includes(d));
	await Promise.all(shown.map((d) => frappe.model.with_doctype(d)));
	const $box = frm.fields_dict.kept_fields_view.$wrapper;
	const rows = shown.map((doctype) => {
		const fields = now()[doctype];
		const others = frappe.get_meta(doctype).fields
			.filter((df) => df.label && !df.hidden && !LAYOUT.includes(df.fieldtype) && !fields.includes(df.fieldname))
			.map((df) => [df.fieldname, window.__(df.label, null, doctype)])
			.sort((a, b) => a[1].localeCompare(b[1]));
		return `<li data-doctype="${esc(doctype)}"><b>${esc(window.__(doctype))}</b><div>${fields
			.map((f) => `<span class="mh-chip">${esc(label_of(doctype, f))}<button type="button" data-drop="${esc(f)}" aria-label="${esc(__("Remove {0}", [label_of(doctype, f)]))}">${picture("close")}</button></span>`)
			.join("")}<select data-add aria-label="${esc(__("Add a field to {0}", [window.__(doctype)]))}"><option value="">${__("Add a field")}</option>${others
			.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`)
			.join("")}</select></div></li>`;
	});
	const more = offered.filter((d) => !shown.includes(d)).map((d) => [d, window.__(d)]).sort((a, b) => a[1].localeCompare(b[1]));
	$(`<div class="mh-set"><p>${__("Documents open with the essential fields only. The fields here are always among them, even when they are empty.")}</p>
		<ul class="mh-kept-list">${rows.join("")}</ul>
		<div class="mh-set-foot"><select data-more aria-label="${esc(__("Add a document"))}"><option value="">${__("Add a document")}</option>${more
			.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`)
			.join("")}</select>${frm.doc.kept_fields ? `<button type="button" data-reset>${__("Back to the original list")}</button>` : ""}</div></div>`)
		.on("click", "[data-drop]", (e) => {
			const { doctype } = e.currentTarget.closest("li").dataset;
			const next = { ...now(), [doctype]: now()[doctype].filter((f) => f !== e.currentTarget.dataset.drop) };
			if (!next[doctype].length) delete next[doctype];
			save(next);
		})
		.on("change", "[data-add]", (e) => {
			const { doctype } = e.currentTarget.closest("li").dataset;
			save({ ...now(), [doctype]: [...now()[doctype], e.currentTarget.value] });
		})
		.on("change", "[data-more]", (e) => save({ ...now(), [e.currentTarget.value]: [] }))
		.on("click", "[data-reset]", () => {
			frm.set_value("kept_fields", "");
			kept(frm);
		})
		.appendTo($box.empty());
}
