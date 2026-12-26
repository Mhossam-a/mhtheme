// An employee's own page: what is left of my leave, what I asked for, and what I was paid.
import { esc, money } from "../core";
import { short_date } from "../words";
import { __ } from "../text";
import { failed, skeleton } from "../flow/parts";
import { balances_html } from "./days";
import { about, open_request } from "./request";

const STATES = {
	Approved: () => __("Agreed"),
	Rejected: () => __("Refused"),
	Unpaid: () => __("Agreed, not paid yet"),
	"Partially Paid": () => __("Partly paid"),
	Paid: () => __("Paid"),
};
const state = (r) => (!r.docstatus ? __("Waiting for an answer") : STATES[r.status] ? STATES[r.status]() : __("Agreed"));

export class Me {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: __("My page") });
		$el.on("click", "[data-new]", (e) => frappe.new_doc(e.currentTarget.dataset.new, { employee: this.data.me }))
			.on("click", "[data-mine]", (e) => open_request(this.data.asked[e.currentTarget.dataset.mine], () => this.open()))
			.on("click", "[data-slip]", (e) => frappe.set_route("Form", "Salary Slip", e.currentTarget.dataset.slip))
			.on("click", "[data-check]", async (e) => {
				$(e.currentTarget).prop("disabled", true);
				try {
					this.data.check = await frappe.xcall("mhtheme.people.check", { log_type: e.currentTarget.dataset.check });
				} finally {
					this.draw();
				}
			});
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		try {
			this.data = await frappe.xcall("mhtheme.people.me");
		} catch {
			if (!this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		this.draw();
	}

	draw() {
		const { me, who, balances, asked, slips, holidays, check, may } = this.data;
		if (!me) {
			return this.$el.html(`<div class="mh-empty"><h2>${__("Your user is not linked to an employee")}</h2><p>${__("Ask someone in HR to choose your user in your employee file. Your leave, claims and salary then show here.")}</p></div>`);
		}
		const list = (title, rows, none) => `<section class="mh-drafts"><h2>${title}</h2>${rows.length ? `<ul>${rows.join("")}</ul>` : `<p class="mh-dim">${none}</p>`}</section>`;
		const at = check?.at ? frappe.datetime.str_to_user(check.at).split(" ").slice(1).join(" ") : "";
		this.$el.html(`<header class="mh-head"><div><h1>${esc(who)}</h1><p>${check?.last === "IN" ? __("You came in at {0}.", [at]) : check?.last === "OUT" ? __("You left at {0}.", [at]) : __("Your leave, your requests and your salary.")}</p></div>
			<div class="mh-start">
			${check ? `<button type="button" class="btn btn-default" data-check="${check.last === "IN" ? "OUT" : "IN"}">${check.last === "IN" ? __("I am leaving") : __("I am here")}</button>` : ""}
			${may["Expense Claim"] ? `<button type="button" class="btn btn-default" data-new="Expense Claim">${__("Claim expenses")}</button>` : ""}
			${may["Leave Application"] ? `<button type="button" class="btn btn-primary" data-new="Leave Application">${__("Ask for leave")}</button>` : ""}</div></header>
			<section class="mh-mine"><h2>${__("My leave")}</h2>${balances_html(balances)}</section>
			<div class="mh-two">${list(
				__("What I asked for"),
				asked.map((r, n) => `<li><button type="button" data-mine="${n}"><span><b>${about(r)}</b><span class="mh-dim">${state(r)}</span></span>${r.amount ? `<b>${money(r.amount, r.currency)}</b>` : ""}</button></li>`),
				__("Nothing yet. A leave or a claim shows here until it is answered.")
			)}<div>${list(
				__("My salary"),
				slips.map((s) => `<li><button type="button" data-slip="${esc(s.name)}"><span><b>${short_date(s.start_date, { month: "long" })}</b></span><b>${money(flt(s.rounded_total) || s.net_pay, s.currency)}</b></button></li>`),
				__("Your salary slips show here after they are confirmed.")
			)}${holidays.length ? list(__("Next holidays"), holidays.map((h) => `<li class="mh-plain"><b>${esc(h.name)}</b><span>${short_date(h.date)}</span></li>`), "") : ""}</div></div>`);
	}
}
