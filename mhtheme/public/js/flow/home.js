import { __ } from "../text";
import { first_flow, flow_of_key } from "./registry";

// The address says what is open: mh-home/buy, mh-home/buy/receive, mh-home/sell/reports.
export class Home {
	constructor(page) {
		this.page = page;
		this.$root = $('<div class="mh-home"></div>').appendTo(page.main);
		this.views = {};
		page.add_menu_item(__("ERPNext's own page"), () => frappe.set_route("Workspaces", this.flow.workspace || this.flow.module));
		// Something was answered in a dialog, and the page behind it still shows it as waiting.
		$(document).on("mh-changed", () => frappe.get_route()[0] === "mh-home" && this.view?.open(this.rest));
		frappe.router.on("change", () => frappe.get_route()[0] === "mh-home" && this.show());
	}

	show() {
		const [, module, name = "", ...rest] = frappe.get_route();
		const flow = module ? flow_of_key(module) : first_flow();
		if (!flow) return frappe.set_route("");
		if (!module) {
			frappe.route_flags.replace_route = true;
			return frappe.set_route("mh-home", flow.key);
		}
		const key = name in flow.views ? name : "";
		const place = [flow.key, key, ...rest].join("/");
		// The router reads the first address twice, and that must not load the page twice.
		if (this.place === place && Date.now() - this.at < 400) return;
		Object.assign(this, { place, flow, at: Date.now() });
		const view = (this.views[`${flow.key}/${key}`] ||= new flow.views[key]($("<div>").appendTo(this.$root), flow));
		this.$root.children().prop("hidden", true);
		view.$el.prop("hidden", false);
		this.page.set_title(view.title);
		Object.assign(this, { view, rest });
		view.open(rest);
	}
}
