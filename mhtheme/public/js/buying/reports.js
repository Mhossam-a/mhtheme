import { esc } from "../core";
import { __ } from "../text";
import { crumb, failed, skeleton } from "./index";

// Each report under the question it answers, with ERPNext's own name below for people who know it.
const GROUPS = () => [
	[
		__("Open work"),
		{
			"Purchase Order Analysis": __("What has not arrived or been billed yet?"),
			"Requested Items to Order and Receive": __("What was requested and not ordered?"),
			"Procurement Tracker": __("Where is each request now?"),
			"Items To Be Requested": __("What is running out and needs a request?"),
		},
	],
	[
		__("Prices and suppliers"),
		{
			"Item-wise Purchase History": __("What did we pay for an item before?"),
			"Supplier Quotation Comparison": __("What did each supplier offer?"),
			"Purchase Analytics": __("How much do we buy from each supplier?"),
		},
	],
	[
		__("Bills and payments"),
		{
			"Accounts Payable": __("What do we owe, and since when?"),
			"Supplier Ledger Summary": __("What is the balance of each supplier?"),
			"Purchase Register": __("Which bills came in this period?"),
		},
	],
	[
		__("Month by month"),
		{
			"Purchase Order Trends": __("How do orders change over time?"),
			"Purchase Receipt Trends": __("How do receipts change over time?"),
			"Purchase Invoice Trends": __("How do bills change over time?"),
			"Item Wise Consumption": __("How much of each item do we use?"),
		},
	],
];

export class Reports {
	constructor($el) {
		Object.assign(this, { $el, title: __("Buying reports") });
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", "buy")).on("click", "[data-report]", (e) =>
			frappe.set_route("query-report", e.currentTarget.dataset.report)
		);
	}

	async open() {
		if (this.drawn) return;
		this.$el.html(skeleton(4));
		let allowed;
		try {
			allowed = await frappe.xcall("mhtheme.buying.reports");
		} catch {
			return this.$el.empty().append(failed(() => this.open()));
		}
		this.drawn = true;
		const groups = GROUPS()
			.map(([title, reports]) => {
				const rows = Object.entries(reports)
					.filter(([name]) => allowed.includes(name))
					.map(([name, question]) => `<li><button type="button" data-report="${esc(name)}"><b>${question}</b><span>${esc(window.__(name))}</span></button></li>`);
				return rows.length ? `<section><h2>${title}</h2><ul>${rows.join("")}</ul></section>` : "";
			})
			.join("");
		this.$el.html(`${crumb(__("Reports"))}<header class="mh-head"><div><h1>${__("What do you want to know?")}</h1></div></header>
			${groups ? `<div class="mh-reports">${groups}</div>` : `<div class="mh-empty"><p>${__("You do not have permission for any buying report.")}</p></div>`}`);
	}
}
