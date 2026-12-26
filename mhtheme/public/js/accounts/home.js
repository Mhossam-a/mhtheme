// The first page of accounts answers one question: is there enough? Then who owes whom, and what waits.
import { esc, money, number } from "../core";
import { late_by, open_invoices, short_date, when } from "../words";
import { __ } from "../text";
import { failed, skeleton } from "../flow/parts";
import { settle } from "./settle";

const FIRST = 6;
const comma = () => (frappe.utils.is_rtl() ? "، " : ", ");
// A button that shows one more row is worth less than the row.
const some = (list, all) => (all || list.length <= FIRST + 1 ? list : list.slice(0, FIRST));

export class AccountsHome {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title(), all: new Set() });
		$el.on("click", "[data-go]", (e) => frappe.set_route("mh-home", flow.key, e.currentTarget.dataset.go))
			.on("click", "[data-entry]", () => frappe.new_doc("Journal Entry"))
			.on("click", "[data-settle]", (e) => {
				const { way, party } = this.party_of(e);
				if (party.invoices) return settle(way, party.party);
				frappe.set_route("Form", party.doc.doctype, party.doc.name);
			})
			.on("click", "[data-match]", (e) => {
				const { party } = this.party_of(e);
				frappe.route_options = { company: this.data.company, party_type: party.party_type, party: party.party };
				frappe.set_route("Form", "Payment Reconciliation", "Payment Reconciliation");
			})
			.on("click", "[data-party]", (e) => {
				const { party } = this.party_of(e);
				this.ledger({ party_type: party.party_type, party: [party.party] });
			})
			.on("click", "[data-account]", (e) => this.ledger({ account: [e.currentTarget.dataset.account] }))
			.on("click", "[data-draft]", (e) => {
				const draft = this.data.unfinished[e.currentTarget.dataset.draft];
				frappe.set_route("Form", draft.doctype, draft.name);
			})
			.on("click", "[data-bank]", () => window.open("/banking", "_self"))
			.on("click", "[data-all]", (e) => {
				this.all.add(e.currentTarget.dataset.all);
				this.draw();
			});
	}

	party_of(e) {
		const { way, n } = $(e.currentTarget).closest("[data-way]").data();
		return { way, party: this.data.owed[way].parties[n] };
	}

	ledger(filters) {
		const today = frappe.datetime.get_today();
		frappe.set_route("query-report", "General Ledger", { company: this.data.company, from_date: frappe.datetime.add_months(today, -12), to_date: today, ...filters });
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.accounts.board");
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		this.draw();
	}

	money(value) {
		return `<bdi>${money(value, this.data.currency)}</bdi>`;
	}

	// The answer first. It is about the lowest point ahead, not about today.
	answer() {
		const { have, ahead, owed, unfinished } = this.data;
		const quiet = !have && !owed.in.count && !owed.out.count && !unfinished.length;
		if (quiet) return [__("Nothing is recorded yet"), __("Record what you have in cash and in the bank, and this page starts to answer.")];
		if (have < 0) return [__("The books show less than no money"), __("More went out of cash and bank than came in. A receipt or a transfer is probably not recorded.")];
		if (ahead.late.left < 0) return [__("What is late to suppliers is more than the money there is"), this.explain()];
		const short = ahead.weeks.find((w) => w.left < 0);
		if (short) {
			const lowest = Math.min(...ahead.weeks.map((w) => w.left));
			const title = short === ahead.weeks[0] ? __("The money does not cover this week") : __("Money runs short in the week of {0}", [short_date(short.from)]);
			return [title, `${__("{0} more is needed for the four weeks.", [this.money(-lowest)])} ${this.explain()}`];
		}
		return [__("The money covers the next four weeks"), this.explain()];
	}
	explain() {
		return this.data.ahead.late.in ? __("Counted without what customers are late with, because nobody knows when it comes.") : __("Counted from the invoices that are recorded, on the days they are due.");
	}

	draw() {
		const { may, company } = this.data;
		if (!company) {
			return this.$el.html(`<div class="mh-empty"><h2>${__("No company yet")}</h2><p>${__("Add your company in Setup, then come back here.")}</p></div>`);
		}
		const [title, text] = this.answer();
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${text}</p></div>
			<div class="mh-start"><button type="button" class="btn mh-quiet" data-go="reports">${__("Reports")}</button>
			${may["Journal Entry"] ? `<button type="button" class="btn btn-default" data-entry>${__("Journal entry")}</button>` : ""}
			${may["Payment Entry"] || may["Journal Entry"] ? `<button type="button" class="btn btn-primary" data-go="record">${__("Record money")}</button>` : ""}</div></header>
			<div class="mh-money"><section class="mh-have"><span>${__("In cash and in the bank")}</span><strong>${this.money(this.data.have)}</strong>${this.cash()}</section>${this.weeks()}</div>
			<div class="mh-two">${this.side("in")}${this.side("out")}</div>${this.unfinished()}`);
	}

	cash() {
		const { cash, bank, currency } = this.data;
		const shown = some(cash, this.all.has("cash"));
		return `<ul>${shown
			.map(
				(a) => `<li><button type="button" data-account="${esc(a.name)}">${esc(a.label)}</button><b class="${a.balance < 0 ? "is-late" : ""}">${
					a.currency && a.currency !== currency ? `<bdi>${money(a.own, a.currency)}</bdi>` : this.money(a.balance)
				}</b></li>`
			)
			.join("")}</ul>
			${shown.length < cash.length ? `<button type="button" class="mh-rest" data-all="cash">${__("Show {0} more", [cash.length - shown.length])}</button>` : ""}
			${bank ? `<button type="button" class="mh-rest" data-bank>${__("{0} bank lines are not matched yet", [bank])}</button>` : ""}`;
	}

	// Three rows of figures. The bars show at a glance which week is heavy, and the figures are the table.
	weeks() {
		const { late, weeks, later } = this.data.ahead;
		const places = [
			{ ...late, label: __("Late"), late: true },
			...weeks.map((w, n) => ({ ...w, label: n ? __("From {0}", [short_date(w.from)]) : __("This week") })),
			{ ...later, label: __("Later") },
		];
		const title = `<h2>${__("The weeks ahead")}</h2>`;
		if (!places.some((p) => p.in || p.out)) return `<section class="mh-ahead">${title}<p class="mh-dim">${__("Nothing is due, in or out. Invoices show here in the week they are due.")}</p></section>`;
		const most = Math.max(...places.flatMap((p) => [p.in, p.out]), 1);
		const bar = (p, way) => {
			const uncounted = p.late && way === "in" && p.in;
			return `<td class="${uncounted ? "is-uncounted" : ""}" ${uncounted ? `title="${__("Not counted until it is collected")}"` : ""}>
				${p[way] ? `<i style="--size: ${Math.max((p[way] / most) * 100, 3)}%"></i><bdi>${number(p[way])}</bdi>` : `<span class="mh-dim">0</span>`}</td>`;
		};
		return `<section class="mh-ahead">${title}<div class="mh-scroll"><table>
			<thead><tr><td></td>${places.map((p) => `<th scope="col" class="${p.late && (p.in || p.out) ? "is-late" : ""}">${p.label}</th>`).join("")}</tr></thead>
			<tbody><tr class="is-in"><th scope="row">${__("Comes in")}</th>${places.map((p) => bar(p, "in")).join("")}</tr>
			<tr class="is-out"><th scope="row">${__("Goes out")}</th>${places.map((p) => bar(p, "out")).join("")}</tr>
			<tr class="is-left"><th scope="row">${__("What is left")}</th>${places
				.map((p) => `<td class="${p.left < 0 ? "is-late" : ""}">${p.left === undefined ? "" : `<bdi>${number(p.left)}</bdi>`}</td>`)
				.join("")}</tr></tbody></table></div></section>`;
	}

	side(way) {
		const { parties, count, amount } = this.data.owed[way];
		const title = way === "in" ? __("They owe us") : __("We owe them");
		if (!count) return `<section class="mh-owed"><h2>${title}</h2><p class="mh-dim">${way === "in" ? __("Nobody owes us now.") : __("Nothing is left to pay.")}</p></section>`;
		const shown = some(parties, this.all.has(way));
		const pay = this.data.may["Payment Entry"];
		return `<section class="mh-owed"><h2>${title} <b>${this.money(amount)}</b></h2><ul>${shown
			.map((p, n) => {
				const note = p.late ? `<span class="is-late">${late_by(p.late)}</span>` : p.due ? when(p.due) : "";
				const act = pay && (p.invoices || p.doc)
					? `<button type="button" class="mh-do ${p.late ? "is-late" : ""}" data-settle>${p.invoices ? (way === "in" ? __("Collect") : __("Pay")) : __("Open")}</button>`
					: "";
				const loose = p.loose > 0 && this.data.may["Payment Reconciliation"] ? `<button type="button" class="mh-link" data-match>${__("{0} paid and not matched", [money(p.loose, this.data.currency)])}</button>` : "";
				return `<li data-way="${way}" data-n="${n}"><div><button type="button" class="mh-name" data-party>${esc(p.label)}</button>
					<span class="mh-dim">${[p.invoices ? "" : esc(window.__(p.party_type)), note, p.count > 1 ? open_invoices(p.count) : ""].filter(Boolean).join(comma())}</span>${loose}</div><b>${this.money(p.amount)}</b>${act}</li>`;
			})
			.join("")}</ul>${shown.length < parties.length ? `<button type="button" class="mh-rest" data-all="${way}">${__("Show {0} more", [parties.length - shown.length])}</button>` : ""}
			${parties.length < count && shown.length === parties.length ? `<button type="button" class="mh-rest" data-go="reports">${__("{0} more in the reports", [count - parties.length])}</button>` : ""}</section>`;
	}

	unfinished() {
		const { unfinished } = this.data;
		if (!unfinished.length) return "";
		const shown = some(unfinished, this.all.has("drafts"));
		return `<section class="mh-drafts"><h2>${__("Not finished")}</h2><ul>${shown
			.map(
				(d, n) => `<li><button type="button" data-draft="${n}"><span><b>${d.who ? esc(d.who) : esc(window.__(d.type || d.doctype))}</b><span class="mh-dim">${esc(window.__(d.doctype))}${comma()}${short_date(d.date)}</span></span>
					<b><bdi>${money(d.amount, d.currency || this.data.currency)}</bdi></b></button></li>`
			)
			.join("")}</ul>${shown.length < unfinished.length ? `<button type="button" class="mh-rest" data-all="drafts">${__("Show {0} more", [unfinished.length - shown.length])}</button>` : ""}</section>`;
	}
}
