// The first page of people: what waits for an answer, who is away, and the dates that are coming.
import { esc } from "../core";
import { short_date, waiting_requests } from "../words";
import { __ } from "../text";
import { comma, failed, skeleton } from "../flow/parts";
import { Days } from "./days";
import { open_request, request_list, show_all } from "./request";

const COMING = { joins: () => __("First day at work"), contract: () => __("Contract ends"), confirm: () => __("Probation ends"), leaves: () => __("Last day at work") };

export class PeopleHome {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title() });
		$el.on("click", "[data-request]", (e) => open_request(this.data.requests[e.currentTarget.dataset.request], () => this.open()))
			.on("click", "[data-rest-of-them]", show_all(() => this.data.requests))
			.on("click", "[data-go]", (e) => frappe.set_route("mh-home", ...e.currentTarget.dataset.go.split("/")))
			.on("click", "[data-new]", (e) => frappe.new_doc(e.currentTarget.dataset.new))
			.on("click", "[data-employee]", (e) => frappe.set_route("Form", "Employee", e.currentTarget.dataset.employee));
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.people.board");
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		// Someone who answers nothing and keeps no records comes here for themselves.
		if (!this.data.keeps && !this.data.requests.length) {
			this.data = null;
			frappe.route_flags.replace_route = true;
			return frappe.set_route("mh-home", "people", "me");
		}
		this.draw();
	}

	draw() {
		const { requests, coming, keeps, me, may, people } = this.data;
		if (keeps && !people) {
			this.$el.html(no_employees());
			return;
		}
		this.$el.html(`<header class="mh-head"><div><h1>${requests.length ? waiting_requests(requests.length) : __("No request waits for you")}</h1><p class="mh-today">&nbsp;</p></div>
			<div class="mh-start"><button type="button" class="btn mh-quiet" data-go="people/reports">${__("Reports")}</button>
			${me ? `<button type="button" class="btn btn-default" data-go="people/me">${__("My page")}</button>` : ""}
			${may.Employee ? `<button type="button" class="btn btn-default" data-new="Employee">${__("Add an employee")}</button>` : ""}
			${may["Leave Application"] ? `<button type="button" class="btn btn-primary" data-new="Leave Application">${__("New leave")}</button>` : ""}</div></header>
			<div class="${coming.length && requests.length ? "mh-two mh-asks" : "mh-asks"}">
			${requests.length ? request_list(requests) : ""}
			${coming.length ? `<section class="mh-drafts"><h2>${__("Coming this month")}</h2><ul>${coming
				.map((c) => `<li><button type="button" data-employee="${esc(c.name)}"><span><b>${esc(c.who)}</b><span class="mh-dim">${COMING[c.kind]()}</span></span><span>${short_date(c.date)}</span></button></li>`)
				.join("")}</ul></section>` : ""}</div>
			<section class="mh-next"><h2>${__("The next two weeks")}</h2><div></div></section>`);
		const days = new Days(this.$el.find(".mh-next > div"), { on_day: new_leave, changed: () => this.open() });
		days.load(this.data.today, 14).then((grid) => grid && this.$el.find(".mh-today").html(today_text(grid)), () => {});
	}
}

export const no_employees = () => `<div class="mh-empty"><h2>${__("No employees yet")}</h2><p>${__("Add the first one, and their leave, attendance and salary start from here.")}</p>
	${frappe.model.can_create("Employee") ? `<button type="button" class="btn btn-primary" data-new="Employee">${__("Add an employee")}</button>` : ""}</div>`;

export function new_leave(person, date, cell) {
	if (cell || !frappe.model.can_create("Leave Application")) return;
	frappe.new_doc("Leave Application", { employee: person.name, from_date: date, to_date: date });
}

export function today_text(grid) {
	// Someone who sees a part of the company cannot be told that everyone is in.
	if (!grid.keeps) return "";
	const on = (p) => p.cells[grid.today]?.k;
	const away = grid.people.filter((p) => ["leave", "absent"].includes(on(p)));
	if (grid.people.length && grid.people.every((p) => on(p) === "holiday")) return __("Today is a day off.");
	if (!away.length) return grid.more ? "" : __("Nobody is on leave today.");
	return __("Away today: {0}.", [away.slice(0, 5).map((p) => esc(p.who)).join(comma()) + (away.length > 5 ? ` +${away.length - 5}` : "")]);
}
