import { esc, money } from "../core";
import { picture } from "../icons";
import { start } from "../modules";
import { late_purchases, days_to, short_date } from "../words";
import { __ } from "../text";
import { amount, note, on_step, step_name, steps_html, STEPS, verb } from "./line";
import { failed, skeleton } from "./index";

const PAGE = 40;

export class Board {
	constructor($el, page) {
		Object.assign(this, { $el, page, title: __("Buying"), step: null, text: "", shown: PAGE });
		$el.addClass("mh-board")
			.on("click", "[data-step]", (e) => {
				const line = this.lines[$(e.currentTarget).closest("[data-line]").data("line")];
				on_step(line, e.currentTarget.dataset.step);
			})
			.on("click", "[data-open]", (e) => {
				const line = this.lines[$(e.currentTarget).closest("[data-line]").data("line")];
				frappe.set_route("Form", line.doctype, line.name);
			})
			.on("click", "[data-filter]", (e) => {
				const step = e.currentTarget.dataset.filter;
				this.step = this.step === step ? null : step;
				this.shown = PAGE;
				this.draw_rows();
			})
			.on("click", "[data-start]", (e) => start(e.currentTarget.dataset.start))
			.on("click", "[data-more]", () => {
				this.shown += PAGE;
				this.draw_rows();
			})
			.on("click", "[data-item]", (e) => frappe.set_route("Form", "Item", e.currentTarget.dataset.item))
			.on("input", ".mh-filter input", (e) => {
				this.text = e.target.value;
				this.shown = PAGE;
				this.draw_rows();
			});
	}

	// What was read last stays while the new answer comes. It is the same page, so nothing misleads.
	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.buying.board");
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		this.lines = this.data.lines;
		this.draw();
	}

	draw() {
		const { lines, capped, most } = this.data;
		const late = lines.filter((l) => l.late).length;
		const title = !lines.length ? __("No open purchases") : late ? late_purchases(late) : __("Purchases are on time");
		const hint = lines.length
			? __("Each line is one purchase, from the request to the payment. The button on it is the next step.")
			: __("A purchase shows here from its first document until it is paid.");
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${hint}</p></div>${this.new_buttons()}</header>
			${capped ? `<p class="mh-warn">${__("There is more than this page reads. It shows the {0} oldest of each kind of document. Close the ones that ended long ago to see all.", [most])}</p>` : ""}
			${lines.length > 8 ? `<label class="mh-filter">${picture("find")}<input type="search" value="${esc(this.text)}" placeholder="${__("Find a supplier, item or number")}"></label>` : ""}
			<div class="mh-lines"></div>
			${lines.length ? `<div class="mh-two">${this.arriving()}${this.prices()}</div>` : ""}`);
		if (lines.length) this.draw_rows();
		else this.$el.find(".mh-lines").html(this.empty());
	}

	new_buttons() {
		const { may, lines } = this.data;
		if (!lines.length) return "";
		const label = { "Purchase Order": __("New order"), "Material Request": __("New request"), "Purchase Receipt": __("Receive goods") };
		const buttons = ["Purchase Receipt", "Material Request", "Purchase Order"].filter((d) => may[d]);
		return `<div class="mh-start">${buttons
			.map((d, i) => `<button type="button" class="btn ${i === buttons.length - 1 ? "btn-primary" : "btn-default"}" data-start="${d}">${label[d]}</button>`)
			.join("")}</div>`;
	}

	empty() {
		const { may } = this.data;
		return `<div class="mh-empty"><h2>${__("Where do you start?")}</h2>
			<p>${__("If you know the supplier and the price, start with an order. If you are still looking, start with a request.")}</p>
			${may["Purchase Order"] ? `<button type="button" class="btn btn-primary" data-start="Purchase Order">${__("New order")}</button>` : ""}
			${may["Material Request"] ? `<button type="button" class="btn btn-default" data-start="Material Request">${__("New request")}</button>` : ""}</div>`;
	}

	found() {
		const text = this.text.trim().toLowerCase();
		return this.lines.filter((l) => {
			if (this.step && l.current !== this.step) return false;
			if (!text) return true;
			const docs = STEPS.flatMap((s) => (l.steps[s].docs || []).map((d) => d.name));
			return [l.who, l.name, ...l.items, ...docs, l.steps.bill.text].some((t) => String(t || "").toLowerCase().includes(text));
		});
	}

	draw_rows() {
		const rows = this.found();
		const heads = STEPS.map((step) => {
			const n = this.lines.filter((l) => l.current === step).length;
			return `<button type="button" data-filter="${step}" class="${n ? "" : "is-none"}" aria-pressed="${this.step === step}">
				<b>${n}</b>${step_name(step)}</button>`;
		}).join("");
		const body = rows
			.slice(0, this.shown)
			.map((l) => this.row(l))
			.join("");
		const none = `<div class="mh-empty"><p>${__("No purchase matches.")}</p>
			${this.step ? `<button type="button" class="btn btn-default" data-filter="${this.step}">${__("Show all")}</button>` : ""}</div>`;
		this.$el.find(".mh-lines").html(`<div class="mh-line mh-line-head"><span>${__("Supplier and items")}</span>
			<span>${__("Amount")}</span>${heads}</div>${body || none}
			${rows.length > this.shown ? `<button type="button" class="btn btn-default mh-more" data-more>${__("Show {0} more", [Math.min(PAGE, rows.length - this.shown)])}</button>` : ""}`);
	}

	row(line) {
		const comma = frappe.utils.is_rtl() ? "، " : ", ";
		const more = line.count - line.items.length;
		const items = line.items.join(comma) + (more > 0 ? ` +${more}` : "");
		const step = line.steps[line.current];
		const words = verb(step);
		return `<div class="mh-line" data-line="${this.lines.indexOf(line)}">
			<button type="button" class="mh-who" data-open title="${esc(`${line.name}: ${items}`)}">
				<b>${line.who ? esc(line.who) : __("No supplier yet")}</b><span>${esc(items)}</span><span class="mh-code">${esc(line.name)}</span></button>
			<span class="mh-amount">${amount(line) || `<i>${__("No price yet")}</i>`}</span>
			${steps_html(line)}
			<div class="mh-phone"><span>${note(line.current, step) || step_name(line.current)}</span>
				${words ? `<button type="button" class="btn btn-primary" data-step="${line.current}">${esc(words[1])}</button>` : ""}</div></div>`;
	}

	arriving() {
		const today = frappe.datetime.get_today();
		const waiting = this.lines.map((l, i) => ({ l, i })).filter(({ l }) => l.steps.receipt.state === "now" && l.steps.receipt.due);
		const names = (test) => {
			const hits = waiting.filter(({ l }) => test(days_to(l.steps.receipt.due)));
			const shown = hits.slice(0, 3).map(({ l, i }) => `<div data-line="${i}"><button type="button" data-open>${esc(l.who || l.name)}</button></div>`);
			return shown.join("") + (hits.length > 3 ? `<span>+${hits.length - 3}</span>` : "");
		};
		const cell = (label, test, className = "") => `<li class="${className}"><b>${label}</b>${names(test)}</li>`;
		const next = [1, 2, 3, 4].map((n) => cell(short_date(frappe.datetime.add_days(today, n)), (d) => d === n));
		return `<section><h2>${__("When goods arrive")}</h2><ol class="mh-days">
			${cell(__("Late"), (d) => d < 0)}${cell(__("Today"), (d) => d === 0, "is-today")}${next.join("")}</ol></section>`;
	}

	prices() {
		const { prices } = this.data;
		const rows = prices.map((p) => {
			const up = p.change > 0;
			const change = Math.abs(p.change) < 10 ? Math.abs(p.change).toFixed(1).replace(/\.0$/, "") : Math.round(Math.abs(p.change));
			return `<li><button type="button" data-item="${esc(p.item)}">${esc(p.label)}</button>
				<span>${__("was {0}", [money(p.before, p.currency)])}</span>
				<b class="${up ? "is-late" : ""}">${money(p.now, p.currency)}<small>${up ? __("up {0}%", [change]) : __("down {0}%", [change])}</small></b></li>`;
		});
		return `<section><h2>${__("Prices that changed since the last order")}</h2>${
			rows.length ? `<ul class="mh-prices">${rows.join("")}</ul>` : `<p class="mh-dim">${__("No item changed its price between its last two orders.")}</p>`
		}</section>`;
	}
}
