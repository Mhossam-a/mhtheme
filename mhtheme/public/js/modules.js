// The shell around every page: which module the person is in, and how each module opens.
// Those in flow/registry.js have pages of their own. The others open as ERPNext ships them.
import { patch_apps } from "./apps";
import { boot, esc } from "./core";
import { doctype_picture, icon_picture, module_picture, picture } from "./icons";
import { setup_status } from "./status";
import { __ } from "./text";
import { flow_of_doctype, flow_of_key, flow_of_module, home_module, start_page } from "./flow/registry";

// Documents people start themselves. The others are made from the one before them.
export const START = ["Material Request", "Purchase Order", "Purchase Receipt", "Supplier", "Item", "Quotation", "Sales Order", "Delivery Note", "Sales Invoice", "Customer", "Stock Entry", "Stock Reconciliation", "Payment Entry", "Journal Entry", "Work Order", "BOM", "Project", "Task", "Timesheet", "Asset", "Issue", "Warranty Claim", "Quality Inspection", "Non Conformance",
	"Employee", "Leave Application", "Attendance Request", "Expense Claim", "Employee Advance", "Payroll Entry", "Additional Salary", "Salary Structure Assignment"];

export function patch_shell() {
	patch_start();
	patch_sidebar();
	patch_dock();
	patch_apps();
	setup_status();
	patch_alerts();
}

// A payroll says the same thing once for every employee, and the pile of notes covers the button that comes
// next. The same words within a few seconds are shown once.
function patch_alerts() {
	const { show_alert } = frappe;
	const seen = {};
	frappe.show_alert = frappe.toast = function (message, ...rest) {
		const text = typeof message === "string" ? message : message?.message;
		const last = typeof text === "string" && seen[text];
		if (last && Date.now() - last.at < 4000) return last.out;
		const out = show_alert.call(this, message, ...rest);
		if (typeof text === "string") seen[text] = { at: Date.now(), out };
		return out;
	};
}

export function setup_modules() {
	$(document).on("page-change", follow);
	follow();
}

export const module_of_page = (route = frappe.get_route()) => (route?.[0] === "mh-home" ? flow_of_key(route[1])?.module : null);
const is_today = () => frappe.get_route()?.[0] === "mh-today";

// The desk opens on the work of the day. ERPNext's page of apps keeps its own address, /desk/desktop.
function patch_start() {
	if (boot.start !== "erpnext") frappe.re_route[""] = "mh-today";
	const { all_apps_item } = frappe.ui.SidebarHeader.prototype;
	frappe.ui.SidebarHeader.prototype.all_apps_item = function () {
		return { ...all_apps_item.call(this), href: "/desk/desktop" };
	};
}

function patch_sidebar() {
	const Sidebar = frappe.ui.Sidebar;
	const shell_for_route = Sidebar.prototype.shell_for_route;
	// Without this ERPNext does not know which sidebar belongs to the page, and shows the last one.
	Sidebar.prototype.shell_for_route = function (route) {
		const module = module_of_page(route);
		if (module && frappe.boot.module_sidebars?.[module]) return module;
		const shell = shell_for_route.call(this, route);
		// ERPNext keeps the sidebar on screen for any document of the same app, so an order opened
		// from Setup would stay beside the setup pages. A buying document belongs in Buying.
		const home = ["Form", "List"].includes(route?.[0]) && flow_of_doctype(route[1])?.module;
		const lost = shell && home && !this.shell_can_show(shell, route, { listed_only: true });
		return lost && this.shell_can_show(home, route) ? home : shell;
	};
	const { default_shell } = Sidebar.prototype;
	Sidebar.prototype.default_shell = function () {
		const shell = default_shell.call(this);
		return (frappe.boot.module_sidebars?.[shell]?.app === "frappe" && home_module()) || shell;
	};
	const open_landing = Sidebar.prototype.open_landing;
	Sidebar.prototype.open_landing = function (module, options) {
		const flow = flow_of_module(module);
		if (!flow) return open_landing.call(this, module, options);
		frappe.set_route("mh-home", flow.key);
		return true;
	};
	const make_sidebar = Sidebar.prototype.make_sidebar;
	Sidebar.prototype.make_sidebar = function (...args) {
		const out = make_sidebar.apply(this, args);
		dress(this);
		return out;
	};
	const get_route = frappe.ui.sidebar_item.get_route;
	frappe.ui.sidebar_item.get_route = function (item, edit_mode, shell) {
		const module = shell || frappe.app?.sidebar?.current_module;
		const is_home = item.link_type === "Workspace" && flow_of_module(module);
		if (!is_home || item.link_to !== (is_home.workspace || module) || edit_mode) return get_route.call(this, item, edit_mode, shell);
		return `/desk/${frappe.router.shell_slug(module)}/mh-home/${is_home.key}`;
	};
}

// The colour of the page. A module of another app has the colour of the rail it stands in when that rail has
// one, as with an app that adds to Frappe HR, and otherwise one of its own that never changes.
function mark(module = "") {
	const { app } = frappe.boot.module_sidebars?.[module] || {};
	let name = frappe.scrub(module || "");
	if (app && !["erpnext", "hrms", "frappe"].includes(app)) {
		const beside = frappe.app?.sidebar?.dock?.app?.app_name === "hrms" || frappe.boot.dock?.hrms?.some((d) => d.link_to === module);
		name = beside ? "hr_setup" : `other_${[...module].reduce((n, c) => n + c.charCodeAt(0), 0) % 4}`;
	}
	document.documentElement.setAttribute("data-mh-module", name);
}

// Each document has its picture and, where people start one, a button for a new one.
function dress(sidebar) {
	if (!is_today()) mark(sidebar.current_module);
	const items = (list) => list.flatMap((i) => [i, ...items(i.nested_items || [])]);
	const by_path = {};
	for (const item of items(sidebar.sidebar_items || frappe.boot.module_sidebars[sidebar.current_module]?.items || [])) {
		if (item.type === "Link") by_path[frappe.ui.sidebar_item.get_route(item, false, sidebar.current_module)] ||= item;
	}
	for (const el of sidebar.$sidebar[0].querySelectorAll(".sidebar-item-label")) el.classList.toggle("mh-long", el.scrollWidth > el.clientWidth + 1);
	sidebar.$items_container.find(".sidebar-item-icon[item-icon]").each((i, icon) => {
		const name = icon_picture(icon.getAttribute("item-icon"));
		if (name && icon.children.length) $(icon).html(picture(name));
	});
	sidebar.$sidebar.find("a.item-anchor[href]").each((i, a) => {
		const item = by_path[a.getAttribute("href")];
		if (!item) return;
		const name = item.link_type === "DocType" ? doctype_picture(item.link_to) : item.link_type === "Workspace" && item.link_to === sidebar.current_module ? "home" : null;
		const $icon = $(a).find(".sidebar-item-icon");
		if (name && $icon.children().length) $icon.html(picture(name));
		if (item.link_type !== "DocType" || !START.includes(item.link_to) || !frappe.model.can_create(item.link_to)) return;
		$(`<button type="button" class="mh-new" aria-label="${esc(__("New: {0}", [window.__(item.link_to)]))}">${picture("plus")}</button>`)
			.on("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				start(item.link_to);
			})
			.appendTo($(a).parent());
	});
}

// Goods come and go for an order, so their documents start from the list of orders that wait.
export function start(doctype) {
	if (frappe.is_mobile()) frappe.app.sidebar.close();
	const page = start_page(doctype);
	if (page) return frappe.set_route(...page);
	frappe.new_doc(doctype);
}

function patch_dock() {
	const make_dock_item = frappe.ui.Dock.prototype.make_dock_item;
	frappe.ui.Dock.prototype.make_dock_item = function (entry) {
		const $item = make_dock_item.call(this, entry);
		const name = module_picture(entry.module);
		if ($item && name) $item.attr("data-mh-part", frappe.scrub(entry.module)).find(".dock-item-icon").html(picture(name));
		return $item;
	};
}

function follow() {
	const today = is_today();
	document.documentElement.classList.toggle("mh-on-today", today);
	mark(today ? "" : frappe.app?.sidebar?.current_module);
	// On a phone the first tab is this page.
	if (today) setTimeout(() => $('frappe-mobile-nav-item[to="/desk"]').attr("active", ""));
}
