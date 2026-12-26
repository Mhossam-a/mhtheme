import { esc } from "../core";
import { __ } from "../text";
import { crumb, failed, skeleton } from "./parts";

// Each report under the question it answers, with ERPNext's own name below for people who know it.
// The questions are in the description of each module.
export class Reports {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.reports_title() });
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", flow.key)).on("click", "[data-report]", (e) =>
			frappe.set_route("query-report", e.currentTarget.dataset.report)
		);
	}

	async open() {
		if (this.drawn) return;
		this.$el.html(skeleton(4));
		let allowed;
		try {
			allowed = await frappe.xcall(this.flow.reports_from || `${this.flow.api}.reports`);
		} catch {
			return this.$el.empty().append(failed(() => this.open()));
		}
		this.drawn = true;
		const groups = this.flow
			.reports()
			.map(([title, reports]) => {
				const rows = Object.entries(reports)
					.filter(([name]) => allowed.includes(name))
					.map(([name, question]) => `<li><button type="button" data-report="${esc(name)}"><b>${question}</b><span>${esc(window.__(name))}</span></button></li>`);
				return rows.length ? `<section><h2>${title}</h2><ul>${rows.join("")}</ul></section>` : "";
			})
			.join("");
		this.$el.html(`${crumb(this.flow, __("Reports"))}<header class="mh-head"><div><h1>${__("What do you want to know?")}</h1></div></header>
			${groups ? `<div class="mh-reports">${groups}</div>` : `<div class="mh-empty"><p>${__("You do not have permission for any of these reports.")}</p></div>`}`);
	}
}
