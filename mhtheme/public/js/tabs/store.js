// The tabs that are open. They are kept for this window, so two windows can have different ones, and in the
// browser, so they are there tomorrow. Nothing of a document is kept but its name and title.
import { TODAY, place } from "./places";

const MOST = 15;
const key = () => `mhtheme-tabs:${frappe.boot.sitename}:${frappe.session.user}`;
const KEPT = ["key", "label", "small", "icon", "part", "kind", "doctype", "name", "route", "path", "search", "pinned", "used", "scroll"];

export const tabs = [];
// Documents that the person has worked on and not saved. A new form that nobody touched is not one of them.
const touched = new Set();

export const has_today = () => frappe.boot.mhtheme.start !== "erpnext" && !!frappe.boot.page_info?.[TODAY];
export const tab_of = (key) => tabs.find((t) => t.key === key);
export const doc_of = (tab) => (tab.doctype && window.locals?.[tab.doctype]?.[tab.name]) || null;
export const is_unsaved = (tab) => !!doc_of(tab)?.__unsaved;
export const touch = (name) => touched.add(name);

export function would_lose(tab) {
	const doc = doc_of(tab);
	if (!doc?.__unsaved) return false;
	if (!doc.__islocal || touched.has(doc.name)) return true;
	// Made from another document, so it starts with lines that nobody typed.
	return Object.values(doc).some((v) => Array.isArray(v) && v.length > 1) || (doc.items || []).some((r) => r.item_code);
}

export function read() {
	let found;
	try {
		found = JSON.parse(sessionStorage.getItem(key()) || localStorage.getItem(key()) || "[]");
	} catch {
		found = [];
	}
	tabs.length = 0;
	if (has_today()) tabs.push({ ...place([TODAY]), route: [TODAY], path: `/desk/${TODAY}`, fixed: true, used: 0 });
	for (const tab of Array.isArray(found) ? found : []) {
		if (!tab?.key || !tab.path?.startsWith("/desk") || !Array.isArray(tab.route) || tab_of(tab.key)) continue;
		if (tab.doctype && !frappe.model.can_read(tab.doctype)) continue;
		// The name of a page is asked again, because the language can be another one now.
		const fresh = tab.doctype || tab.icon === "page" ? null : place(tab.route);
		tabs.push({ ...tab, ...(fresh && fresh.key === tab.key ? { label: fresh.label, icon: fresh.icon } : {}) });
	}
}

export function write() {
	const rows = tabs
		// A document that was never saved exists only until the page is loaded again.
		.filter((t) => !t.fixed && !doc_of(t)?.__islocal && !/^new-/.test(t.name || ""))
		.map((t) => Object.fromEntries(KEPT.filter((k) => t[k]).map((k) => [k, t[k]])));
	try {
		sessionStorage.setItem(key(), JSON.stringify(rows));
		localStorage.setItem(key(), JSON.stringify(rows));
	} catch {
		// A browser that keeps nothing only starts without tabs.
	}
}

export function drop(tab) {
	const at = tabs.indexOf(tab);
	if (at >= 0) tabs.splice(at, 1);
}

// Past a number that nobody can read, the one that was left alone the longest makes room.
export function make_room(current) {
	while (tabs.length > MOST) {
		const [oldest] = tabs.filter((t) => t !== current && !t.fixed && !t.pinned && !is_unsaved(t)).sort((a, b) => a.used - b.used);
		if (!oldest) return;
		drop(oldest);
	}
}
