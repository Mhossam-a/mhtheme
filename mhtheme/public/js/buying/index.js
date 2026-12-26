import { Board } from "./board";
import { Receive } from "./receive";
import { Compare } from "./compare";
import { Reports } from "./reports";
import { boot } from "../core";
import { __ } from "../text";

const VIEWS = { "": Board, receive: Receive, compare: Compare, reports: Reports };

// The address says what is open: mh-home/buy, mh-home/buy/receive, mh-home/buy/compare/…, mh-home/buy/reports.
export class Home {
	constructor(page) {
		this.page = page;
		this.$root = $('<div class="mh-home"></div>').appendTo(page.main);
		this.views = {};
		page.add_menu_item(__("ERPNext's own Buying page"), () => frappe.set_route("Workspaces", "Buying"));
		frappe.router.on("change", () => frappe.get_route()[0] === "mh-home" && this.show());
	}

	show() {
		const [, module, name = "", ...rest] = frappe.get_route();
		if (!boot.buying) return frappe.set_route("");
		if (!module) {
			frappe.route_flags.replace_route = true;
			return frappe.set_route("mh-home", "buy");
		}
		const key = name in VIEWS ? name : "";
		const place = [key, ...rest].join("/");
		// The router reads the first address twice, and that must not load the page twice.
		if (this.place === place && Date.now() - this.at < 400) return;
		Object.assign(this, { place, at: Date.now() });
		const view = (this.views[key] ||= new VIEWS[key]($("<div>").appendTo(this.$root), this.page));
		this.$root.children().prop("hidden", true);
		view.$el.prop("hidden", false);
		this.page.set_title(view.title);
		view.open(rest);
	}
}

export const skeleton = (rows) =>
	`<div class="mh-wait" role="status" aria-label="${__("Loading")}">${"<div><i></i><i></i><i></i></div>".repeat(rows)}</div>`;

export const failed = (retry) =>
	$(`<div class="mh-empty"><h2>${__("This page did not load")}</h2>
		<p>${__("Check the connection, then try again. Nothing was changed.")}</p>
		<button type="button" class="btn btn-primary">${__("Try again")}</button></div>`).on("click", "button", retry);

export const crumb = (label) =>
	`<nav class="mh-crumb"><button type="button" data-home>${__("Buying")}</button> / ${label}</nav>`;
