// Lists beside each other, each with a title, a count and rows. The first ones show, the rest on request.
import { esc } from "../core";
import { __ } from "../text";

const FIRST = 6;

// `opened` holds the keys of the lists that the person asked to see in full.
export function lane(key, title, rows, draw, opened, extra = "") {
	if (!rows?.length) return "";
	const shown = opened.has(key) || rows.length <= FIRST + 1 ? rows : rows.slice(0, FIRST);
	return `<section><h2>${title} <b>${rows.length}</b>${extra}</h2><ul>${shown.map((r, n) => draw(r, n)).join("")}</ul>
		${shown.length < rows.length ? `<button type="button" class="mh-rest" data-rest="${key}">${__("Show {0} more", [rows.length - shown.length])}</button>` : ""}</section>`;
}

export const lanes = (parts) => {
	const some = parts.filter(Boolean);
	return some.length ? `<div class="mh-lanes mh-hands" style="--mh-lanes: ${Math.min(some.length, 3)}">${some.join("")}</div>` : "";
};

// One row: what it is and opens, notes under it, and one button for what comes next.
export function lane_row({ doctype, name, title, notes = [], button = "" }) {
	const open = `data-doctype="${esc(doctype)}" data-name="${esc(name)}"`;
	return `<li><button type="button" class="mh-who" ${open}><b>${title}</b><span>${notes.filter(Boolean).join(frappe.utils.is_rtl() ? "، " : ", ")}</span></button>${button}</li>`;
}

export const open_row = (e) => frappe.set_route("Form", e.currentTarget.dataset.doctype, e.currentTarget.dataset.name);
