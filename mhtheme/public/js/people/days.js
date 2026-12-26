// People down the side and days across. Leave is a bar as long as it lasts, so two people away together is seen, not worked out.
import { esc } from "../core";
import { short_date } from "../words";
import { __ } from "../text";
import { comma } from "../flow/parts";
import { open_request } from "./request";

const add = (date, n) => frappe.datetime.add_days(date, n);
const weekday = (date) => short_date(date, { weekday: "narrow" });
const MARKS = {
	in: () => __("Present"),
	home: () => __("Works from home"),
	half: () => __("Half a day"),
	absent: () => __("Absent"),
	leave: () => __("On leave"),
	asked: () => __("Asked, no answer yet"),
	holiday: () => __("Day off"),
};

export class Days {
	constructor($el, { on_day, changed }) {
		Object.assign(this, { $el, on_day, changed });
		$el.addClass(`mh-cal ${on_day ? "is-open-days" : ""}`)
			.on("click", "[data-doc]", (e) => open_request({ doctype: "Leave Application", name: e.currentTarget.dataset.doc }, changed))
			.on("click", "[data-day]", (e) => {
				const person = this.data.people[$(e.currentTarget).closest("[data-row]").data("row")];
				this.on_day?.(person, e.currentTarget.dataset.day, person.cells[e.currentTarget.dataset.day]);
			})
			.on("click", "[data-person]", (e) => person_card(this.data.people[$(e.currentTarget).closest("[data-row]").data("row")]));
	}

	async load(start, days, text) {
		const asked = (this.asked = {});
		const data = await frappe.xcall("mhtheme.people.grid", { start, days, text: text || null });
		if (this.asked !== asked) return null;
		this.data = data;
		this.draw();
		return data;
	}

	draw() {
		const { start, days, today, people, more } = this.data;
		const dates = Array.from({ length: days }, (_, n) => add(start, n));
		if (!people.length) return this.$el.html(`<p class="mh-dim">${__("Nobody is found.")}</p>`);
		const head = dates
			.map((d, n) => {
				const first = !n || d.endsWith("-01");
				return `<span class="${d === today ? "is-today" : ""}">${first ? `<em>${short_date(d, { month: "short" })}</em>` : ""}<small>${weekday(d)}</small><b>${Number(d.slice(8))}</b></span>`;
			})
			.join("");
		const late = people.some((p) => Object.values(p.cells).some((c) => c.late));
		const kinds = new Set(people.flatMap((p) => Object.values(p.cells).map((c) => c.k)));
		this.$el.html(`<div class="mh-cal-scroll"><div class="mh-cal-in" style="--days: ${days}">
			<div class="mh-cal-row mh-cal-head"><span></span>${head}</div>
			${people.map((p, n) => this.row(p, n, dates, today)).join("")}</div></div>
			${more ? `<p class="mh-dim">${__("More people work here than fit on this page. Find the others by name.")}</p>` : ""}
			<p class="mh-legend">${Object.keys(MARKS).filter((k) => kinds.has(k)).map((k) => `<span><i class="is-${k}"></i>${MARKS[k]()}</span>`).join("")}${late ? `<span><i class="is-late-in"></i>${__("came late")}</span>` : ""}</p>`);
		this.show_today();
	}

	// A phone shows a week of the month, and it should be this week.
	show_today() {
		const day = this.$el.find(".mh-cal-head .is-today")[0];
		const box = this.$el.find(".mh-cal-scroll")[0];
		if (!day || box.scrollWidth <= box.clientWidth) return;
		const [a, b] = [day.getBoundingClientRect(), box.getBoundingClientRect()];
		box.scrollLeft += (a.left + a.right - b.left - b.right) / 2;
	}

	row(person, n, dates, today) {
		const outside = (d) => d < (person.from || "") || (person.to && d > person.to);
		const cells = dates
			.map((d, n) => {
				const c = person.cells[d];
				const kind = c && !["leave", "asked"].includes(c.k) ? ` is-${c.k}` : "";
				const title = `${person.who}${comma()}${short_date(d)}${c ? `: ${c.t || MARKS[c.k]()}` : ""}${c?.late ? comma() + __("came late") : ""}${c?.early ? comma() + __("left early") : ""}`;
				return `<i style="grid-column: ${n + 2}" data-day="${d}" class="${d === today ? "is-today" : ""}${kind}${c?.late || c?.early ? " is-late-in" : ""}${outside(d) ? " is-outside" : ""}" title="${esc(title)}"></i>`;
			})
			.join("");
		return `<div class="mh-cal-row" data-row="${n}"><button type="button" data-person><b>${esc(person.who)}</b>${person.role ? `<small>${esc(window.__(person.role))}</small>` : ""}</button>${cells}${this.bars(person, dates)}</div>`;
	}

	// Days next to each other with the same leave are one bar. A weekend in the middle does not cut it.
	bars(person, dates) {
		const out = [];
		dates.forEach((d, n) => {
			const c = person.cells[d];
			if (!c || !["leave", "asked"].includes(c.k)) return;
			const last = out[out.length - 1];
			const joined = last && c.doc && last.doc === c.doc && !c.half && !last.half && dates.slice(last.to + 1, n).every((x) => person.cells[x]?.k === "holiday");
			if (joined) last.to = n;
			else out.push({ ...c, from: n, to: n });
		});
		return out
			.map((b) => {
				const label = b.half ? "½" : b.to - b.from >= (dates.length > 16 ? 2 : 1) ? esc(b.t || MARKS[b.k]()) : "";
				const title = esc(`${b.t || MARKS[b.k]()}${b.k === "asked" ? comma() + MARKS.asked() : ""}`);
				const style = `grid-column: ${b.from + 2} / ${b.to + 3}`;
				return b.doc ? `<button type="button" class="mh-bar is-${b.k}" style="${style}" data-doc="${esc(b.doc)}" title="${title}" aria-label="${title}">${label}</button>` : `<span class="mh-bar is-${b.k}" style="${style}" title="${title}">${label}</span>`;
			})
			.join("");
	}
}

async function person_card(person) {
	const balances = await frappe.xcall("mhtheme.people.balances", { employee: person.name }).catch(() => []);
	const dialog = new frappe.ui.Dialog({ title: esc(person.who) });
	dialog.$body.append(`<div class="mh-ask">${balances_html(balances)}</div>`);
	const $foot = $('<div class="mh-ask-foot"></div>').appendTo(dialog.$body);
	const button = (label, className, run) =>
		$(`<button type="button" class="btn ${className}">${label}</button>`)
			.on("click", () => {
				dialog.hide();
				run();
			})
			.appendTo($foot);
	button(__("Open the employee's file"), "mh-quiet", () => frappe.set_route("Form", "Employee", person.name));
	if (frappe.model.can_create("Leave Application")) button(__("New leave"), "btn-default", () => frappe.new_doc("Leave Application", { employee: person.name }));
	dialog.show();
}

export const balances_html = (balances) =>
	balances.length
		? `<ul class="mh-left">${balances
				.map((b) => {
					const used = b.total ? Math.min(((b.total - b.left) / b.total) * 100, 100) : 0;
					const n = (v) => format_number(v, null, v % 1 ? 1 : 0);
					return `<li><span>${esc(b.type)}</span><strong>${n(b.left)}</strong><i style="--used: ${used}%"></i>
						<small>${__("left of {0}", [n(b.total)])}${b.asked ? comma() + __("{0} asked for", [n(b.asked)]) : ""}</small></li>`;
				})
				.join("")}</ul>`
		: `<p class="mh-dim">${__("No leave balance yet. Someone in HR has to give it first.")}</p>`;
