frappe.provide("mhtheme");

export const boot = frappe.boot.mhtheme || { enabled: 0, prefs: {} };
export const prefs = boot.prefs;
export const esc = (value) => frappe.utils.escape_html(String(value ?? ""));

// The minus stays in front of its number in Arabic too.
export const money = (value, currency) => strip_html(format_currency(value, currency, value % 1 ? null : 0)).replace(/-[\d.,]+/, "\u2066$&\u2069");
export const number = (value) => format_number(flt(value), null, Math.abs(value % 1) > 0.001 ? 2 : 0);

export function setup_prefs() {
	apply_density();
}

export const density = () => prefs.density || boot.density;

export function apply_density() {
	document.documentElement.setAttribute("data-mh-density", density());
}

export async function save_prefs(changes) {
	Object.assign(prefs, changes);
	const args = Object.fromEntries(
		Object.entries(changes).map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : v])
	);
	return frappe.xcall("mhtheme.prefs.save", args);
}

export function status_pill(doc, doctype) {
	const indicator = frappe.get_indicator(doc, doctype);
	if (!indicator) return "";
	return `<span class="indicator-pill no-indicator-dot ${esc(indicator[1])}">${esc(window.__(indicator[0]))}</span>`;
}

// Opens a new document in the sidebar the person is already in.
export const new_doc = (doctype) => frappe.new_doc(doctype);

Object.assign(mhtheme, { boot, prefs });
