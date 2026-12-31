// The two weeks ahead, under the icons. Who keeps the books sees whether the money covers what is due, and can try on
// the screen what helps: a customer who pays, or a payment that is put off. Nothing of that is written anywhere. Who
// works in the warehouse sees what arrives and what leaves. Beside it stands the work of the chosen day.
import { settle } from "../accounts/settle";
import { esc, money, number } from "../core";
import { act } from "../flow/actions";
import { comma } from "../flow/parts";
import { __ } from "../text";
import { days, days_to, late_by, pick, short_date } from "../words";

const DAYS = 14;
const ROWS = 3; // of each part of a day
const BARS = { money: 60, goods: 100 };

const date_of = (day) => frappe.datetime.add_days(frappe.datetime.get_today(), day);
const weekday = (day, size = "long") => (day === 0 ? __("Today") : short_date(date_of(day), { weekday: size }));
// Arabic has no short names for the days, and its long ones are short enough for a column.
const size_of_day = () => (frappe.utils.is_rtl() ? "long" : "short");
const full_day = (day) => `${short_date(date_of(day), { weekday: "long" })} ${short_date(date_of(day), { day: "numeric", month: "long" })}`;
const is_off = (day) => (frappe.boot.mhtheme?.weekend || [5, 6]).includes(new Date(`${date_of(day)}T12:00:00`).getDay());
const documents = (n) => pick(n, () => __("One document"), () => __("Two documents"), () => __("{0} documents", [n]), () => __("{0} documents", [n], "many"));
const put_off = (n) => pick(n, () => __("Put off one day"), () => __("Put off two days"), () => __("Put off {0} days", [n]), () => __("Put off {0} days", [n], "many"));
const brought = (n) => pick(n, () => __("One day earlier"), () => __("Two days earlier"), () => __("{0} days earlier", [n]), () => __("{0} days earlier", [n], "many"));

const who = (item) => `<bdi>${esc(item.label)}</bdi>`;

export class Plan {
	constructor() {
		Object.assign(this, { day: 0, moved: {}, items: [], rows: [] });
		this.$el = $(`<div class="mh-plan" hidden><section class="mh-hero"><div class="mh-hero-say"><div aria-live="polite"><h2></h2><p></p></div><dl></dl></div><div class="mh-hero-scroll"><div class="mh-hero-days"></div></div><div class="mh-hero-key"></div><div class="mh-hero-ideas"></div></section><section class="mh-due"><h2></h2><div></div></section></div>`);
		this.$el
			.on("click", "[data-day]", (e) => this.choose(Number(e.currentTarget.dataset.day)))
			.on("keydown", "[data-day]", (e) => this.walk(e))
			.on("click", "[data-idea]", (e) => this.idea(this.ideas()[e.currentTarget.dataset.idea], e.currentTarget.dataset.idea))
			.on("click", "[data-move]", (e) => this.move(e.currentTarget.dataset.move, Number(e.currentTarget.dataset.by)))
			.on("click", "[data-undo]", () => {
				Object.assign(this, { moved: {}, day: 0 });
				this.draw();
			})
			.on("click", "[data-do]", (e) => this.shown[e.currentTarget.dataset.do].act[1]())
			.on("click", "[data-open]", (e) => this.shown[e.currentTarget.dataset.open].go?.())
			.on("click", "[data-everything]", () => frappe.set_route("mh-today"));
		new ResizeObserver(() => this.curve()).observe(this.$el.find(".mh-hero-days")[0]);
	}

	// `books` and `stock` are the boards of the modules, for who may read them. `rows` is everything that waits.
	show(books, stock, rows) {
		this.rows = rows;
		// What was tried belongs to one company.
		if (books?.company !== this.company) Object.assign(this, { company: books?.company, moved: {}, day: 0 });
		this.kind = books?.company && books.soon ? "money" : stock ? "goods" : null;
		this.currency = books?.currency;
		this.have = books?.have || 0;
		this.items = this.kind === "money" ? books.soon.map((s, n) => ({ ...s, id: `${s.way}:${s.party_type}:${s.party}:${s.day}`, n })) : this.kind === "goods" ? this.goods(stock) : [];
		for (const id of Object.keys(this.moved)) if (!this.items.some((i) => i.id === id)) delete this.moved[id];
		const empty = !this.kind || (!this.items.length && !this.have);
		this.$el.prop("hidden", empty && !rows.length).toggleClass("is-alone", empty);
		this.draw();
	}

	goods({ lanes }) {
		const of = (way, lines) => (lines || []).map((l) => ({
			id: `${l.doctype}:${l.name}`, way, amount: 1, count: 1, late: l.late,
			day: l.late ? -1 : l.due ? days_to(l.due) : 0,
			label: l.who || l.name, about: l.items.join(comma()), line: l,
		}));
		return [...of("in", lanes.coming), ...of("out", lanes.going)].filter((i) => i.day < DAYS);
	}

	// ---- the figures

	when(item) {
		return this.moved[item.id] ?? item.day;
	}

	// What is late to a supplier can be asked for today. What customers are late with may come or not, so it is left out.
	run(moved = this.moved) {
		let left = this.have;
		return Array.from({ length: DAYS }, (_, day) => {
			for (const i of this.items) {
				const on = moved[i.id] ?? i.day;
				if (i.way === "out" && (on === day || (on < 0 && day === 0))) left -= i.amount;
				if (i.way === "in" && on === day) left += i.amount;
			}
			return Math.round(left);
		});
	}

	cash(value) {
		return `<bdi>${money(Math.round(value), this.currency)}</bdi>`;
	}

	unit(value) {
		return this.kind === "money" ? this.cash(value) : documents(value);
	}

	says() {
		if (this.kind === "goods") {
			const [there, away] = ["in", "out"].map((way) => this.items.filter((i) => i.way === way && this.when(i) === 0).length);
			const late = this.items.filter((i) => i.day < 0).length;
			return [late ? __("Late shipments: {0}", [number(late)]) : __("No shipment is late"), __("Arriving today: {0}. Leaving today: {1}.", [number(there), number(away)])];
		}
		const run = this.run();
		const least = Math.min(...run);
		const day = run.indexOf(least);
		const first = run.findIndex((left) => left < 0);
		const late = this.items.some((i) => i.way === "in" && i.day < 0) ? __("Late invoices of customers are not counted.") : "";
		if (first < 0) return [__("The balance covers all payments of the next two weeks"), `${__("The lowest balance will be {0} on {1}.", [this.cash(least), full_day(day)])} ${late}`];
		const most = __("The largest shortage is {0} on {1}.", [this.cash(-least), full_day(day)]);
		return [this.have < 0 ? __("The balance in cash and in the bank is below zero") : first === 0 ? __("The balance does not cover the payments of today") : __("The balance does not cover the payments from {0}", [full_day(first)]), `${most} ${late}`];
	}

	// What would help, worked out before it is offered.
	ideas() {
		if (this.kind !== "money") return [];
		const base = this.run({});
		const least = Math.min(...base);
		const first = base.findIndex((left) => left < 0);
		if (first < 0) return [];
		const by_size = (list) => list.sort((a, b) => b.amount - a.amount);
		const late = by_size(this.items.filter((i) => i.way === "in" && i.day < 0)).slice(0, 2);
		const out = by_size(this.items.filter((i) => i.way === "out" && i.day <= base.indexOf(least)));
		const found = [
			...late.map((i) => ({ id: i.id, to: Math.max(first - 1, 0), text: first ? __("If {0} pays the late amount before {1}", [who(i), weekday(first)]) : __("If {0} pays the late amount today", [who(i)]) })),
			// A week is enough where the money comes in later, two are where it does not.
			...out.map((i) => {
				const from = Math.max(i.day, 0);
				const helps = (to) => Math.min(...this.run({ [i.id]: to })) > least;
				if (from + 7 < DAYS && helps(from + 7)) return { id: i.id, to: from + 7, text: __("If the payment to {0} is put off one week", [who(i)]) };
				return helps(from + DAYS) && { id: i.id, to: from + DAYS, text: __("If the payment to {0} is put off two weeks", [who(i)]) };
			}).filter(Boolean),
		].slice(0, 3);
		return found.map((idea) => {
			const left = Math.min(...this.run({ ...this.moved, [idea.id]: idea.to }));
			const on = this.moved[idea.id] === idea.to;
			return { ...idea, on, more: on ? __("Shown in the chart. Press again to undo.") : left < 0 ? __("The shortage becomes {0}", [this.cash(-left)]) : __("The balance then covers the two weeks") };
		});
	}

	// ---- drawing

	draw() {
		if (this.kind) this.draw_hero();
		this.draw_day();
	}

	draw_hero() {
		const [head, more] = this.says();
		const is_money = this.kind === "money";
		this.$el.find(".mh-hero").attr("data-kind", this.kind);
		this.$el.find(".mh-hero-say h2").html(head);
		this.$el.find(".mh-hero-say p").html(more).toggle(!!more);
		this.$el.find(".mh-hero-say dl").html(is_money ? `<dt>${__("In cash and in the bank")}</dt><dd>${this.cash(this.have)}</dd>` : "");
		const $days = this.$el.find(".mh-hero-days");
		if (!$days.children().length) $days.html(`${Array.from({ length: DAYS + 1 }, (_, n) => `<button type="button" data-day="${n - 1}"><em></em><strong></strong><span class="is-in"></span><span class="is-out"></span><i dir="ltr"></i></button>`).join("")}<svg aria-hidden="true"></svg>`);
		const per_day = Array.from({ length: DAYS + 1 }, (_, n) => {
			const items = this.items.filter((i) => this.when(i) === n - 1);
			const sum = (way) => items.filter((i) => i.way === way).reduce((s, i) => s + i.amount, 0);
			return { items, in: sum("in"), out: sum("out") };
		});
		const top = Math.max(1, ...per_day.slice(1).flatMap((d) => [d.in, d.out]));
		$days.children("button").each((n, el) => {
			const day = n - 1;
			const here = per_day[n];
			el.className = [day < 0 ? "is-behind" : "", day === 0 ? "is-today" : "", day > 0 && is_off(day) ? "is-off" : "", day < 0 && here.items.length ? "has-late" : ""].join(" ").trim();
			el.children[0].textContent = day < 0 ? __("Late", null, "work") : weekday(day, size_of_day());
			el.children[1].textContent = day < 0 ? number(here.items.reduce((s, i) => s + i.count, 0)) : short_date(date_of(day), { day: "numeric" });
			for (const [k, way] of [[2, "in"], [3, "out"]]) {
				el.children[k].hidden = !here[way];
				el.children[k].style.height = `${Math.max(6, Math.min(1, here[way] / top) * BARS[this.kind])}px`;
			}
			el.children[4].textContent = [here.in && `+${short(here.in)}`, here.out && `-${short(here.out)}`].filter(Boolean).join("\n");
			el.setAttribute("aria-pressed", day === this.day);
			el.setAttribute("aria-label", strip_html(`${day < 0 ? __("Late", null, "work") : full_day(day)}: ${is_money ? __("in {0}, out {1}", [this.unit(here.in), this.unit(here.out)]) : __("arriving {0}, leaving {1}", [here.in, here.out])}`));
		});
		const key = (mark, text) => `<span><u class="${mark}"></u>${text}</span>`;
		this.$el.find(".mh-hero-key").html(is_money
			? key("is-in", __("Customers will pay")) + key("is-out", __("To be paid")) + key("is-line", __("Balance at the end of the day")) + (Math.min(...this.run()) < 0 ? key("is-line is-short", __("The balance is not enough")) : "")
			: key("is-in", __("Goods that arrive")) + key("is-out", __("Goods that leave")));
		const ideas = this.ideas();
		const tried = Object.keys(this.moved).length;
		this.$el.find(".mh-hero-ideas").prop("hidden", !ideas.length && !tried).html(`<header><h3>${__("How to cover it")}</h3>${tried ? `<span>${__("A trial on the screen only. No document changes.")} <button type="button" data-undo>${__("Undo the trial")}</button></span>` : ""}</header><div>${ideas.map((idea, n) => `<button type="button" data-idea="${n}" aria-pressed="${idea.on}">${idea.text}<small>${idea.more}</small></button>`).join("")}</div>`);
		this.curve();
	}

	// The balance at the end of every day, over the bars.
	curve() {
		const svg = this.$el.find(".mh-hero-days svg")[0];
		if (!svg) return;
		const box = svg.parentElement.getBoundingClientRect();
		if (this.kind !== "money" || !box.width) return svg.replaceChildren();
		const run = this.run();
		const x = [...svg.parentElement.querySelectorAll("[data-day]")].slice(1).map((el) => {
			const r = el.getBoundingClientRect();
			return r.left - box.left + r.width / 2;
		});
		const high = Math.max(...run, this.have, 1);
		const low = Math.min(...run, 0);
		const y = (value) => 88 + ((high - value) / (high - low)) * 60;
		const least = Math.min(...run);
		const at = run.indexOf(least);
		let short_part = "";
		run.forEach((v, k) => {
			const before = run[k - 1];
			if (!k || (v >= 0 && before >= 0)) return;
			const cut = x[k - 1] + (x[k] - x[k - 1]) * (before / (before - v));
			short_part += `M${before < 0 ? `${x[k - 1]} ${y(before)}` : `${cut} ${y(0)}`}L${v < 0 ? `${x[k]} ${y(v)}` : `${cut} ${y(0)}`}`;
		});
		const tag = (k) => {
			const under = k === at && k > 0;
			return `<circle class="${run[k] < 0 ? "is-short" : ""}" cx="${x[k]}" cy="${y(run[k])}" r="5.5"/><text class="${run[k] < 0 ? "is-short" : ""}" direction="ltr" text-anchor="middle" x="${x[k]}" y="${y(run[k]) + (under ? 23 : -13)}">${short(run[k])}</text>`;
		};
		const marks = new Set([0, at, ...(this.day > 0 ? [this.day] : [])]);
		svg.innerHTML = `<path class="is-zero" d="M${Math.min(x[0], x[DAYS - 1]) - 20} ${y(0)}H${Math.max(x[0], x[DAYS - 1]) + 20}"/><path d="${run.map((v, k) => `${k ? "L" : "M"}${x[k]} ${y(v)}`).join("")}"/><path class="is-short" d="${short_part}"/>${[...marks].map(tag).join("")}`;
	}

	// ---- the day

	draw_day() {
		const { day } = this;
		const parts = [];
		if (day === 0 || !this.kind) {
			const now = this.rows.filter((r) => !r.late && !r.urgent && (r.ask || (r.due && days_to(r.due) <= 0)));
			const late = this.rows.filter((r) => r.late || r.urgent).sort((a, b) => (b.late || 0) - (a.late || 0));
			const first = now.slice(0, ROWS);
			parts.push(["", first], [__("Late", null, "work"), late.slice(0, 2 * ROWS - first.length)]);
		} else parts.push(["", this.items.filter((i) => this.when(i) === day).map((i) => this.of_item(i))]);
		this.shown = parts.flatMap(([, rows]) => rows);
		let n = 0;
		const html = parts.map(([title, rows]) => (rows.length ? `${title ? `<h3>${title}</h3>` : ""}<ul>${rows.map((r) => this.row(r, n++)).join("")}</ul>` : title ? "" : `<p>${day === 0 || !this.kind ? __("Nothing has to be done today.") : __("Nothing is due on this day.")}</p>`)).join("");
		const more = (day === 0 || !this.kind) && this.rows.length > this.shown.length ? `<button type="button" class="mh-due-all" data-everything>${__("Show all work ({0})", [number(this.rows.length)])}</button>` : "";
		this.$el.find(".mh-due > h2").text(day < 0 ? __("Late", null, "work") : day === 0 ? __("To do today") : __("Due on {0}", [full_day(day)]));
		this.$el.find(".mh-due > div").html(html + more);
	}

	of_item(i) {
		if (this.kind === "goods") {
			const step = i.line.steps[i.line.step];
			return { title: esc(i.label), notes: [esc(i.about)], late: i.late, act: step?.action ? [i.way === "in" ? __("Receive") : __("Deliver"), () => act(step.action)] : null, go: () => frappe.set_route("Form", i.line.doctype, i.line.name) };
		}
		const invoices = ["Customer", "Supplier"].includes(i.party_type);
		return { title: esc(i.label), sum: this.cash(i.amount), late: i.late, notes: [documents(i.count)], item: i, act: invoices ? [i.way === "in" ? __("Collect") : __("Pay"), () => settle(i.way, i.party)] : null, go: () => frappe.set_route("Form", i.party_type, i.party) };
	}

	row(r, n) {
		const { item } = r;
		const by = item && item.way === "out" && item.day >= 0 ? this.when(item) - item.day : null;
		const notes = [r.late ? `<b class="is-late">${late_by(r.late)}</b>` : "", ...r.notes.filter(Boolean).map((t) => `<bdi>${t}</bdi>`)].filter(Boolean).join(comma());
		return `<li><button type="button" class="mh-due-who" data-open="${n}"><strong><bdi>${r.title}</bdi></strong><small>${notes}</small></button>${r.sum ? `<b>${r.sum}</b>` : ""}
			<div>${r.act ? `<button type="button" class="mh-due-do" data-do="${n}" aria-label="${r.act[0]}: ${strip_html(r.title)}">${r.act[0]}</button>` : ""}
			${by === null ? "" : `<span class="mh-due-move" role="group" aria-label="${__("Try another day")}"><button type="button" data-move="${esc(item.id)}" data-by="-1" aria-label="${__("One day earlier")}" ${this.when(item) <= 0 ? "disabled" : ""}>−</button><span>${by === 0 ? __("On its day") : by > 0 ? put_off(by) : brought(-by)}</span><button type="button" data-move="${esc(item.id)}" data-by="1" aria-label="${__("One day later")}" ${this.when(item) >= DAYS - 1 ? "disabled" : ""}>+</button></span>`}</div></li>`;
	}

	// ---- what the person does

	choose(day) {
		this.day = day;
		this.draw();
	}

	walk(e) {
		const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (!step) return;
		e.preventDefault();
		e.stopPropagation();
		this.choose(Math.max(-1, Math.min(DAYS - 1, this.day + (frappe.utils.is_rtl() ? -step : step))));
		this.$el.find(`[data-day="${this.day}"]`).trigger("focus");
	}

	idea(idea, n) {
		if (idea.on) delete this.moved[idea.id];
		else this.moved[idea.id] = idea.to;
		this.day = idea.on || idea.to >= DAYS ? 0 : idea.to;
		this.draw();
		this.$el.find(`[data-idea="${n}"]`).trigger("focus");
	}

	move(id, by) {
		const item = this.items.find((i) => i.id === id);
		const to = Math.max(0, Math.min(DAYS - 1, this.when(item) + by));
		if (to === item.day) delete this.moved[id];
		else this.moved[id] = to;
		this.day = to;
		this.draw();
		this.$el.find(`[data-move="${CSS.escape(id)}"][data-by="${by}"]`).trigger("focus");
	}
}

// Under the bars there is room for a few digits only.
function short(value) {
	const size = Math.abs(value);
	const text = size >= 1e6 ? `${(size / 1e6).toLocaleString("en", { maximumFractionDigits: 2 })}M` : Math.round(size).toLocaleString("en");
	return value < 0 ? `-${text}` : text;
}
