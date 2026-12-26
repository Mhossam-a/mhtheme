import { doctype_icon } from "./shapes";
import { __ } from "./text";

frappe.provide("mhtheme");

export const boot = frappe.boot.mhtheme || { enabled: 0, prefs: {}, areas: [] };
export const prefs = boot.prefs;
export const esc = (value) => frappe.utils.escape_html(String(value ?? ""));

// Drawn here, not taken from Frappe's sets, because versions 15 and 16 name their icons differently.
const PATHS = {
	home: "M3.5 9.5L10 4l6.5 5.5M5.5 8.5V16h9V8.5",
	pin: "M10 3.2l2 4.3 4.7.6-3.5 3.2.9 4.7L10 13.7 5.9 16l.9-4.7L3.3 8.1 8 7.5z",
	plus: "M10 4.5v11M4.5 10h11",
	look: "M2.5 10S5.2 5 10 5s7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5zM10 12.2a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4z",
	close: "M5.5 5.5l9 9M14.5 5.5l-9 9",
	check: "M4.5 10.5l3.5 3.5 7.5-8",
	up: "M5 12l5-5 5 5",
	down: "M5 8l5 5 5-5",
	search: "M9 14.500a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11zM13.200 13.200L17 17",
	filter: "M4 6h12M6.5 10h7M9 14h2",
};
export const icon = (name) =>
	`<svg class="mh-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;

export function save_prefs(changes) {
	Object.assign(prefs, changes);
	const args = Object.fromEntries(
		Object.entries(changes).map(([k, v]) => [k, typeof v === "string" || typeof v === "number" ? v : JSON.stringify(v)])
	);
	return frappe.xcall("mhtheme.prefs.save", args);
}

export function setup_prefs() {
	apply_density();
}

export function density() {
	return prefs.density || boot.density;
}

export function apply_density() {
	document.documentElement.setAttribute("data-mh-density", density());
}

export function money(value, currency) {
	return format_currency(value, currency, 0);
}

// ---- recently opened, kept in this browser only
const recent_key = () => `mhtheme:recent:${frappe.boot.sitename || ""}:${frappe.session.user}`;

export function recent() {
	try {
		return JSON.parse(localStorage.getItem(recent_key())) || [];
	} catch {
		return [];
	}
}

export function remember(doctype, name, title) {
	const rest = recent().filter((r) => r.doctype !== doctype || r.name !== name);
	try {
		localStorage.setItem(
			recent_key(),
			JSON.stringify([{ doctype, name, title, at: Date.now() }, ...rest].slice(0, 12))
		);
	} catch {
		// Storage can be full or turned off. The list is a convenience, so carry on without it.
	}
}

export function status_pill(doc, doctype) {
	const indicator = frappe.get_indicator(doc, doctype);
	if (!indicator) return "";
	return `<span class="indicator-pill no-indicator-dot ${esc(indicator[1])}">${esc(__(indicator[0]))}</span>`;
}

Object.assign(mhtheme, { doctype_icon, boot, prefs, esc, icon, money, recent });
