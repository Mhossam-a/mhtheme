import { boot, esc } from "../core";
import { piece, THINNEST } from "../threads";
import { area_label, documents, late_by, next_label, short, date_text } from "../words";
import { do_next } from "../next_step";
import { money_text } from "./area_view";
import { __ } from "../text";

const DAY = 864e5;
const ROW = 42;
const NARROW = 760;
const FIRST = 60;
const day_number = (text) => Math.round(Date.parse(`${String(text).slice(0, 10)}T00:00:00Z`) / DAY);
const day_text = (n) => date_text(n * DAY, { day: "numeric", month: "short" });

// Every document of one station on the same days: from when it was made, to when it was due, to today.
export class TimeView {
	constructor($el) {
		this.$el = $el.addClass("mh-time").html(`
			<header><div><button type="button" class="mh-back"></button><h1></h1><p data-part="sub"></p></div>
				<div class="mh-tabs"></div></header>
			<section></section><div class="mh-bar"></div>`);
		$el.find(".mh-back").on("click", () => frappe.set_route("mh-home", this.key));
		this.sort = "old";
	}

	async open({ key, station }) {
		if (key !== this.key || station !== this.station) {
			this.picked = new Set();
			this.limit = FIRST;
			this.$el.find("h1").text("");
			this.$el.find("section, .mh-bar, .mh-tabs").empty();
		}
		Object.assign(this, { key, station });
		this.$el.find(".mh-back").text(__("All {0} stations", [area_label(key)]));
		const data = await frappe.xcall("mhtheme.flow.station", { key, name: station }).catch(() => null);
		if (this.key !== key || this.station !== station) return;
		if (!data) return frappe.set_route("mh-home", key);
		this.data = data;
		this.today = day_number(frappe.datetime.get_today());
		this.draw();
	}

	resize() {
		if (this.data) this.draw();
	}

	draw() {
		const { data } = this;
		const total = data.rows.reduce((sum, r) => sum + r.value, 0);
		const many = documents(data.rows.length) + (data.capped ? "+" : "");
		this.$el.find("h1").text(short(data.label));
		this.$el
			.find('[data-part="sub"]')
			.text(data.counted || !total ? many : __("{0}, worth {1}", [many, money_text(total, data.currency)]));
		const $tabs = this.$el.find(".mh-tabs").empty();
		const tab = (label, on, act) =>
			$(`<button type="button" aria-pressed="${on}">${label}</button>`)
				.on("click", () => {
					act();
					this.draw();
				})
				.appendTo($tabs);
		tab(__("Oldest"), this.sort === "old", () => (this.sort = "old"));
		if (!data.counted) tab(__("Largest"), this.sort === "big", () => (this.sort = "big"));
		tab(__("Late only"), !!this.late_only, () => (this.late_only = !this.late_only));
		this.rows();
		this.bar();
	}

	rows() {
		const { data, today } = this;
		let rows = data.rows.filter((r) => !this.late_only || r.days > 0);
		if (this.sort === "big") rows = [...rows].sort((a, b) => b.value - a.value);
		const more = rows.length - this.limit;
		rows = rows.slice(0, this.limit);
		const $box = this.$el.find("section").empty();
		if (!rows.length) return $box.append(`<p class="mh-empty">${this.late_only ? __("Nothing is late here") : __("Nothing is waiting at this station.")}</p>`);

		const width = Math.max(this.$el.width(), 300);
		const narrow = width < NARROW;
		this.$el.toggleClass("is-narrow", narrow);
		const height = narrow ? 64 : ROW;
		const starts = rows.map((r) => (r.start ? day_number(r.start) : today));
		const ends = rows.map((r) => (r.due ? day_number(r.due) : today));
		const from = Math.max(Math.min(...starts, today - 7), today - 60);
		const to = Math.min(Math.max(...ends, today + 3), today + 45);
		const right = narrow ? width - 20 : width * 0.55;
		const left = narrow ? 20 : 44;
		const x = (day) => right - ((right - left) * (Math.min(Math.max(day, from), to) - from)) / (to - from);
		const largest = Math.max(...rows.map((r) => r.value), 1);

		const step = Math.max(1, Math.ceil((to - from) / (narrow ? 3 : 5)));
		const days = [today];
		for (let d = from; d <= to; d += step) if (Math.abs(x(d) - x(today)) > (narrow ? 74 : 86)) days.push(d);
		const $days = $('<div class="mh-days"></div>').appendTo($box);
		for (const d of days) {
			$(`<span class="${d === today ? "is-today" : ""}">${d === today ? __("Today") : esc(day_text(d))}</span>`)
				.css("inset-inline-start", narrow ? Math.min(Math.max(width - x(d), 40), width - 40) : width - x(d))
				.appendTo($days);
		}
		const shapes = rows.map((r, i) => {
			const y = i * height + (narrow ? 50 : height / 2);
			const t = data.counted ? 10 : Math.max((r.value / largest) * (narrow ? 18 : 30), THINNEST);
			const start = x(starts[i]);
			const end = x(ends[i]);
			const late = r.days > 0;
			const calm = start - end > 0.5 ? piece({ from: start, to: end, y, t, round: !late }) : "";
			return `<path class="mh-strand" d="${calm}"/>${late ? `<path class="mh-strand is-late" d="${piece({ from: Math.min(start, end), to: x(today), y, t, round: true })}"/>` : ""}`;
		});
		const total = rows.length * height;
		const $list = $(`<div class="mh-time-rows" style="height: ${total}px"><svg aria-hidden="true" viewBox="0 0 ${width} ${total}" height="${total}">
			${shapes.join("")}<path class="mh-today" d="M${x(today)} 0V${total}"/></svg></div>`).appendTo($box);
		for (const [i, r] of rows.entries()) {
			const state = r.days > 0 ? late_by(r.days) : r.due ? day_text(day_number(r.due)) : "";
			const value = data.counted ? (r.amount ? format_number(r.amount, null, 0) : "") : r.value ? format_number(r.value, null, 0) : "";
			$(`<div class="mh-time-row ${r.days > 0 ? "is-late" : ""}" style="top: ${i * height}px; height: ${height}px">
				<label><input type="checkbox" ${this.picked.has(r.id) ? "checked" : ""}><span class="sr-only">${esc(r.who)}</span></label>
				<a href="${esc(frappe.utils.get_form_link(r.doctype, r.name))}" title="${esc(`${short(r.doctype)} ${r.name}`)}"><bdi>${esc(r.who)}</bdi></a>
				<span>${esc(value)}</span><em>${esc(state)}</em></div>`)
				.toggleClass("is-picked", this.picked.has(r.id))
				.on("change", "input", (e) => {
					e.target.checked ? this.picked.add(r.id) : this.picked.delete(r.id);
					$(e.currentTarget).toggleClass("is-picked", e.target.checked);
					this.bar();
				})
				.appendTo($list);
		}
		if (more > 0) {
			$(`<button type="button" class="mh-more">${__("Show {0} more", [Math.min(more, FIRST)])}</button>`)
				.on("click", () => {
					this.limit += FIRST;
					this.draw();
				})
				.appendTo($box);
		}
	}

	bar() {
		const { data } = this;
		const picked = data.rows.filter((r) => this.picked.has(r.id));
		const late = data.rows.filter((r) => r.days > 0);
		const worth = (rows) => money_text(rows.reduce((sum, r) => sum + r.value, 0), data.currency);
		const $bar = this.$el.find(".mh-bar").empty();
		const button = (label, act, main) =>
			$(`<button type="button" class="${main ? "is-main" : ""}">${esc(label)}</button>`).on("click", act).appendTo($bar);
		const again = () => this.draw();
		let text = late.length ? (data.counted ? __("Late: {0}", [documents(late.length)]) : __("{0} is past its date", [worth(late)])) : __("Nothing is late here");
		if (picked.length) text = data.counted ? __("Selected: {0}", [documents(picked.length)]) : __("Selected: {0}, worth {1}", [documents(picked.length), worth(picked)]);
		$bar.append(`<div class="mh-bar-text" aria-live="polite"><p>${esc(text)}</p></div>`);
		if (!picked.length) {
			button(__("Open the ERPNext list"), () => this.native_list(data.rows));
			if (late.length) {
				button(__("Select what is late"), () => {
					late.forEach((r) => this.picked.add(r.id));
					again();
				}, true);
			}
			return;
		}
		button(__("Clear"), () => {
			this.picked.clear();
			again();
		});
		if (picked.length > 1) return button(__("Open them in a list"), () => this.native_list(picked), true);
		const [one] = picked;
		if (one.doctype === "Sales Invoice" && one.days > 0 && frappe.model.can_email("Sales Invoice")) {
			button(__("Write a reminder"), () => remind(one));
		}
		button(one.next ? next_label(one) : __("Open"), () => do_next(one), true);
	}

	// ERPNext's own list has the bulk actions: print, assign, export and the rest.
	native_list(rows) {
		const doctype = rows[0]?.doctype || boot.areas.find((a) => a.key === this.key).stations.find((s) => s.key === this.station).doctypes[0];
		const names = rows.filter((r) => r.doctype === doctype).map((r) => r.name);
		if (names.length) frappe.route_options = { name: ["in", names.slice(0, 100)] };
		frappe.set_route("List", doctype, "List");
	}
}

// Opens Frappe's own email window with a draft. The user reads it and sends it, or closes it.
async function remind({ doctype, name, who, days }) {
	const doc = await frappe.db.get_doc(doctype, name);
	new frappe.views.CommunicationComposer({
		doc,
		frm: null,
		subject: __("Reminder: invoice {0}", [name]),
		recipients: doc.contact_email || "",
		message: `<p>${esc(__("Hello {0},", [who]))}</p><p>${esc(
			__("Invoice {0} for {1} was due on {2}. Please let us know when we can expect the payment.", [
				name,
				money_text(doc.outstanding_amount, doc.party_account_currency || doc.currency),
				frappe.datetime.str_to_user(doc.due_date),
			])
		)}</p>`,
		attach_document_print: true,
	});
}
