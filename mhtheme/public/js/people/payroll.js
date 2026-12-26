// Payroll is one job a month. This page says how far this month is, and what would go wrong before it starts.
import { esc, money, number } from "../core";
import { short_date } from "../words";
import { __ } from "../text";
import { failed, skeleton } from "../flow/parts";
import { act, open_draft } from "../flow/actions";
import { on_step, steps_box, verb } from "../flow/line";

const month_name = (date) => short_date(date, { month: "long" });
const FIRST = 5;

export class Payroll {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title() });
		$el.on("click", "[data-step]", (e) => on_step(this.run_of(e), e.currentTarget.dataset.step))
			.on("click", "[data-run]", (e) => {
				const run = this.run_of(e);
				frappe.set_route("Form", run.doctype, run.name);
			})
			.on("click", "[data-next]", (e) => {
				const run = e.currentTarget.dataset.next ? this.data.runs[e.currentTarget.dataset.next] : this.run_of(e);
				act(run.steps[run.current].action);
			})
			.on("click", "[data-begin]", () => open_draft("mhtheme.pay.payroll_draft", { start: this.data.month.from }))
			.on("click", "[data-salary]", (e) => frappe.new_doc("Salary Structure Assignment", { employee: e.currentTarget.dataset.salary, from_date: this.data.month.from }))
			.on("click", "[data-new]", (e) => frappe.new_doc(e.currentTarget.dataset.new))
			.on("click", "[data-account]", () => frappe.set_route("Form", this.data.account.doctype, this.data.account.name))
			.on("click", "[data-go]", (e) => frappe.set_route("mh-home", ...e.currentTarget.dataset.go.split("/")))
			.on("click", "[data-all]", () => {
				this.all = true;
				this.draw();
			});
	}

	run_of(e) {
		return this.data.runs[$(e.currentTarget).closest("[data-n]").data("n")];
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		try {
			this.data = await frappe.xcall("mhtheme.pay.payroll");
		} catch {
			if (!this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		this.draw();
	}

	draw() {
		const { runs, month, people, without, may } = this.data;
		const name = month_name(month.from);
		// The oldest one that is not finished comes first, whatever month it is.
		const open = runs.map((r, n) => ({ r, n })).filter(({ r }) => r.current).pop();
		const run = open?.r;
		const TITLES = {
			slips: () => __("The slips of {0} are not ready", [month_name(run.from)]),
			confirm: () => __("The slips of {0} wait for you to confirm them", [month_name(run.from)]),
			pay: () => __("The salaries of {0} are not paid yet", [month_name(run.from)]),
		};
		const title = run ? TITLES[run.current]() : month.started ? __("The payroll of {0} is finished", [name]) : __("The payroll of {0} has not started", [name]);
		const ready = people - without.length;
		const text = run ? this.sum(run) : month.started ? "" : !people ? __("There are no employees yet.") : __("{0} of {1} employees have a salary set.", [number(ready), number(people)]);
		const words = run && verb(run.steps[run.current]);
		const begin = !month.started && ready && may["Payroll Entry"];
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${text}</p></div><div class="mh-start">
			<button type="button" class="btn mh-quiet" data-go="payroll/reports">${__("Reports")}</button>
			${may["Additional Salary"] ? `<button type="button" class="btn btn-default" data-new="Additional Salary">${__("Add or deduct an amount")}</button>` : ""}
			${begin ? `<button type="button" class="btn ${run ? "btn-default" : "btn-primary"}" data-begin>${__("Start the payroll of {0}", [name])}</button>` : ""}
			${words ? `<button type="button" class="btn btn-primary" data-next="${open.n}">${esc(words[1])}</button>` : ""}</div></header>
			${run ? `<div class="mh-run" data-n="${open.n}">${steps_box(run)}</div>` : ""}
			<div class="mh-two">${this.before()}${this.past(open?.n)}</div>`);
	}

	sum(run) {
		return [__("{0} employees", [number(run.people)]), run.amount ? __("{0} to be paid", [money(run.amount, run.currency)]) : ""].filter(Boolean).join(frappe.utils.is_rtl() ? "، " : ", ");
	}

	// Found now, these take a minute. Found after the slips are made, they mean starting again.
	before() {
		const { without, waiting, structures, may, people, account } = this.data;
		const rows = [];
		if (account) {
			const why = account.doctype === "Company" ? __("Choose the account that holds salaries until they are paid, in the company's settings.") : __("Set the type of {0} to Payable.", [esc(account.name)]);
			rows.push(`<li><button type="button" data-account><span><b>${__("The account for unpaid salaries is not ready")}</b><span class="mh-dim">${why}</span></span><span class="mh-do">${__("Open it")}</span></button></li>`);
		}
		if (!structures && people && may["Salary Structure"]) {
			rows.push(`<li><button type="button" data-new="Salary Structure"><span><b>${__("There is no salary structure")}</b><span class="mh-dim">${__("It says what a salary is made of. One can serve many employees.")}</span></span><span class="mh-do">${__("Make one")}</span></button></li>`);
		} else if (without.length) {
			const shown = this.all || without.length <= FIRST + 1 ? without : without.slice(0, FIRST);
			const act = may["Salary Structure Assignment"];
			rows.push(...shown.map((e) => `<li><button type="button" ${act ? `data-salary="${esc(e.name)}"` : "disabled"}><span><b>${esc(e.who)}</b><span class="mh-dim">${__("Has no salary, so gets no slip")}</span></span>${act ? `<span class="mh-do is-other">${__("Set salary")}</span>` : ""}</button></li>`));
			if (shown.length < without.length) rows.push(`<li><button type="button" class="mh-rest" data-all>${__("Show {0} more", [without.length - shown.length])}</button></li>`);
		}
		if (waiting) rows.push(`<li><button type="button" data-go="leaves"><span><b>${__("Leave requests without an answer: {0}", [number(waiting)])}</b><span class="mh-dim">${__("Unpaid leave changes the salary")}</span></span><span class="mh-do is-other">${__("Look")}</span></button></li>`);
		return `<section class="mh-drafts"><h2>${this.data.month.started && !this.data.runs.some((r) => r.current === "slips") ? __("For the next payroll") : __("Check before the slips are made")}</h2>${rows.length ? `<ul>${rows.join("")}</ul>` : `<p class="mh-dim">${people ? __("Nothing is missing.") : __("Add your employees first.")}</p>`}</section>`;
	}

	past(first) {
		const { runs } = this.data;
		const rows = runs
			.map((r, n) => ({ r, n }))
			.filter(({ n }) => n !== first)
			.map(({ r, n }) => {
				const words = r.current && verb(r.steps[r.current]);
				return `<li data-n="${n}"><button type="button" data-run><span><b>${month_name(r.from)}${r.who ? ` <span class="mh-dim">${esc(r.who)}</span>` : ""}</b><span class="mh-dim">${__("{0} employees", [number(r.people)])}</span></span>
					<span><b>${r.amount ? money(r.amount, r.currency) : ""}</b><span class="mh-dim">${r.current ? "" : __("Paid")}</span></span></button>${words ? `<button type="button" class="mh-do is-other" data-next>${esc(words[0])}</button>` : ""}</li>`;
			});
		return `<section class="mh-drafts mh-past"><h2>${__("Earlier")}</h2>${rows.length ? `<ul>${rows.join("")}</ul>` : `<p class="mh-dim">${__("The months you pay are kept here.")}</p>`}</section>`;
	}
}
