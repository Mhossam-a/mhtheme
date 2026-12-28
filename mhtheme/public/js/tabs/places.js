// What a route is as a tab: which one it belongs to, its name and its picture.
import { doctype_picture, module_picture } from "../icons";
import { flow_of_doctype, flow_of_key, flow_of_module } from "../flow/registry";
import { __ } from "../text";

export const TODAY = "mh-today";

// The sidebar already has a good name for a list, in the plural and in the words of the site.
function list_name(doctype) {
	const find = (items) => {
		for (const item of items || []) {
			if (item.type === "Link" && item.link_type === "DocType" && item.link_to === doctype) return item.label;
			const inside = find(item.nested_items);
			if (inside) return inside;
		}
	};
	const sidebars = frappe.boot.module_sidebars || {};
	const first = [flow_of_doctype(doctype)?.module, frappe.app?.sidebar?.current_module];
	for (const module of [...first, ...Object.keys(sidebars)]) {
		const name = find(sidebars[module]?.items);
		if (name) return name;
	}
	return window.__(doctype);
}

const module_name = (module) => frappe.boot.module_sidebars?.[module]?.label || window.__(module);
const part = (module) => frappe.scrub(module || frappe.app?.sidebar?.current_module || "");

// `inside` is a page that belongs to the tab it was opened from, like the print of a document.
export function place(route = frappe.get_route()) {
	const [kind, a, b] = route || [];
	if (!kind || is_outside(kind)) return null;
	if (kind === TODAY) return { key: TODAY, label: __("Today"), icon: "days", part: "" };
	if ((kind === "Form" || kind === "print") && a && b) return document_place(a, route.slice(2).join("/"), kind === "print");
	if (kind === "List" || kind === "Tree") return { key: `List/${a}`, label: list_name(a), icon: doctype_picture(a) || "list", part: part(flow_of_doctype(a)?.module) };
	if (kind === "query-report") return { key: `report/${a}`, label: window.__(a), icon: "rep", part: part() };
	if (kind === "mh-home") {
		const module = flow_of_key(a)?.module;
		return module ? { key: `home/${a}`, label: module_name(module), icon: module_picture(module) || "home", part: part(module) } : null;
	}
	if (kind === "Workspaces") {
		const name = route[route.length - 1];
		const page = frappe.workspaces?.[frappe.router.slug(name)];
		return { key: `Workspaces/${name}`, label: window.__(page?.title || name), icon: module_picture(name) || "home", part: part(flow_of_module(name)?.module) };
	}
	const title = $(frappe.container.page).find(".page-head .title-text").first().text().trim();
	const own = frappe.boot.page_info?.[kind]?.title;
	return { key: a ? `${kind}/${a}` : kind, label: a ? window.__(a) : title || window.__(own || frappe.unscrub?.(kind) || kind), icon: kind === "dashboard-view" ? "rep" : "page", part: part() };
}

// The page of all apps and the first setup stand outside the work, and show no tabs. Ours are not listed in
// the sidebar either, but they are where the work starts.
export const is_outside = (kind) => kind === "setup-wizard" || (!kind.startsWith("mh-") && !!frappe.boot.page_info?.[kind]?.system_page);

function document_place(doctype, name, inside) {
	const doc = frappe.get_doc(doctype, name);
	const meta = frappe.get_meta(doctype);
	const found = { key: `Form/${doctype}/${name}`, doctype, name, inside, icon: doctype_picture(doctype) || "page", part: part(flow_of_doctype(doctype)?.module), kind: window.__(doctype) };
	if (meta?.issingle) return { ...found, label: window.__(doctype) };
	if (doc?.__islocal) return { ...found, label: __("New: {0}", [window.__(doctype)]) };
	const title = strip_html(String(doc?.[meta?.title_field] || "")).trim();
	// Two orders of one customer have the same title, so the number at the end of the name tells them apart.
	const number = meta?.is_submittable && title && title !== name && name.match(/\d+(-\d{1,2})?$/)?.[0];
	return { ...found, label: title || name, small: number || "" };
}
