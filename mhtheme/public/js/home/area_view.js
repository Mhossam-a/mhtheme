import { boot, esc } from "../core";
import { thread, lay_out } from "../threads";
import { area_label, late_by, next_label, others, requests, short } from "../words";
import { area_line } from "../line";
import { satin } from "../satin";
import { do_next } from "../next_step";
import { __ } from "../text";

const NARROW = 760;
const ROUND = [1000, 2000, 5000];

// One area. Each document is a thread that ends at the station where it waits.
export class AreaView {
	constructor($el) {
		this.$el = $el.addClass("mh-area").html(`
			<div data-part="line"></div>
			<header><h1></h1><p data-part="sub"></p><p data-part="drafts"></p></header>
			<div class="mh-field"><div class="mh-stations"></div>
				<section class="mh-threads" aria-label="${__("Documents")}"></section></div>
			<div class="mh-key"></div>
			<div class="mh-bar"></div>`);
		this.part = (name) => $el.find(`[data-part="${name}"]`);
		$el.on("click", ".mh-thread", (e) => this.select(e.currentTarget.dataset.id));
		$el.on("click", ".mh-stations button", (e) =>
			frappe.set_route("mh-home", this.key, e.currentTarget.dataset.station)
		);
	}

	async open({ key }) {
		const changed = key !== this.key;
		this.key = key;
		if (changed) {
			this.data = null;
			this.$el.addClass("is-loading");
			this.part("line").empty().append(area_line(boot.areas.find((a) => a.key === key)));
		}
		const data = await frappe.xcall("mhtheme.flow.threads", { key }).catch(() => null);
		if (this.key !== key) return;
		this.$el.removeClass("is-loading");
		if (!data) return this.failed();
		const before = changed ? null : this.now;
		this.data = data;
		if (!data.threads.some((t) => t.id === this.selected)) this.selected = this.first();
		this.draw();
		this.animate(before);
	}

	failed() {
		this.$el.find("h1").text(__("The documents did not load"));
		this.part("sub").html(`<button type="button">${__("Try again")}</button>`);
		this.part("sub")
			.find("button")
			.on("click", () => this.open({ key: this.key }));
	}

	close() {
		cancelAnimationFrame(this.frame);
	}

	first() {
		const last = this.data.stations.length - 1;
		const rows = this.data.threads.filter((t) => !t.rest);
		const open = rows.filter((t) => t.station < last);
		return (open.length ? open : rows).sort((a, b) => b.days - a.days || b.value - a.value)[0]?.id;
	}

	amount(value) {
		return this.data.counted ? requests(value) : short_money(value);
	}

	name(t) {
		return t.rest ? others(t.rest) : t.who;
	}

	detail(t) {
		if (!this.data.counted) return t.value ? short_money(t.value) : "";
		return t.rest ? "" : [short(t.doctype), t.amount ? short_money(t.amount) : ""].filter(Boolean).join(" ");
	}

	measure() {
		const width = Math.max(this.$el.width(), 300);
		const narrow = width < NARROW;
		const count = this.data.stations.length;
		// Room at the end for the labels of the last station, and at the start for the bundle to open.
		const first = narrow ? width - 58 : width - Math.min(196, width * 0.15);
		const last = narrow ? 30 : Math.min(300, width * 0.24);
		const xs = this.data.stations.map((s, i) => (count > 1 ? first - ((first - last) * i) / (count - 1) : first));
		const rows = this.data.threads.length;
		const above = narrow ? 0 : window.innerHeight - 380;
		const plan = lay_out(this.data.threads, {
			xs,
			room: narrow ? 0 : Math.min(above, 640),
			bundle: narrow ? 140 : 250,
			least: narrow ? 50 : rows > 10 ? 34 : 44,
			spare: narrow ? 34 : 0,
			counted: this.data.counted,
		});
		return { width, narrow, xs, ...plan };
	}

	resize() {
		if (!this.data) return;
		cancelAnimationFrame(this.frame);
		this.draw();
		this.paint(this.plan.at);
	}

	draw() {
		const { data } = this;
		const plan = (this.plan = this.measure());
		const start = (x) => plan.width - x;
		this.$el.toggleClass("is-narrow", plan.narrow);
		this.headline();
		this.key_line();

		const here = data.threads.find((t) => t.id === this.selected)?.station;
		const $stations = this.$el.find(".mh-stations").empty();
		for (const [i, s] of data.stations.entries()) {
			const text = s.count ? `${this.amount(s.value)}${s.capped ? "+" : ""}` : __("Empty");
			$(`<button type="button" data-station="${esc(s.key)}" class="${i === here ? "is-here" : ""}"
				aria-label="${esc(`${short(s.label)}, ${text}`)}" title="${__("Open as a time line")}">
				<b>${esc(short(s.label))}</b><span>${esc(text)}</span></button>`)
				.css("inset-inline-start", start(plan.xs[i]))
				.appendTo($stations);
		}

		const guides = data.stations
			.map((s, i) => {
				const low = Math.max(0, ...data.threads.filter((t) => t.station === i).map((t) => plan.at[t.id].y));
				return `<path class="mh-guide" d="M${plan.xs[i]} 0V${low}"/>`;
			})
			.join("");
		const $box = this.$el.find(".mh-threads").css("height", plan.height);
		const { defs, ribbon } = satin(plan.width);
		const ribbons = plan.rows.map((t) => ribbon({ d: "", spine: "", t: plan.at[t.id].t, colour: t.days > 0 })).join("");
		$box.html(`<svg aria-hidden="true" viewBox="0 0 ${plan.width} ${plan.height}" height="${plan.height}">${defs}${guides}${ribbons}</svg>`);
		this.ribbons = {};
		$box.find(".mh-ribbon").each((i, g) => (this.ribbons[plan.rows[i].id] = g));
		for (const t of plan.rows) {
			const p = plan.at[t.id];
			const late = t.days > 0 ? late_by(t.days) : "";
			$(`<button type="button" class="mh-thread" data-id="${esc(t.id)}">
				<span class="mh-label"><b><bdi>${esc(this.name(t))}</bdi></b><span>${esc(this.detail(t))}</span>${
				late ? `<em>${esc(late)}</em>` : ""
			}</span></button>`)
				.css({ top: p.top, height: p.h })
				.appendTo($box);
		}
		if (!data.threads.length) $box.append(`<p class="mh-empty">${__("Nothing is on the way here. New documents appear as soon as they are submitted.")}</p>`);
		this.mark();
		this.paint(plan.at);
	}

	headline() {
		const { data } = this;
		const { open, late } = data;
		const waiting = data.stations.slice(0, -1).some((s) => s.count);
		this.$el
			.find("h1")
			.text(
				!waiting
					? __("Nothing is held up in {0}", [area_label(this.key)])
					: data.counted
					? __("Waiting for an answer: {0}", [requests(open)])
					: data.capped
					? __("More than {0} still on the way", [money_text(open, data.currency)])
					: __("{0} still on the way", [money_text(open, data.currency)])
			);
		this.part("sub").text(
			late || data.oldest
				? data.counted
					? __("Late: {0}. The oldest is from {1}", [requests(late), isolate(data.oldest)])
					: __("{0} of it is late. The oldest is {1}", [money_text(late, data.currency), isolate(data.oldest)])
				: waiting
				? __("Everything is on time")
				: ""
		);
		const $drafts = this.part("drafts").empty();
		if (data.drafts.length) $drafts.append(document.createTextNode(`${__("Drafts not submitted yet:")} `));
		for (const { doctype, count } of data.drafts) {
			$(`<button type="button">${esc(short(doctype))} ${count >= 100 ? "100+" : count}</button>`)
				.on("click", () => {
					frappe.route_options = { docstatus: 0 };
					frappe.set_route("List", doctype, "List");
				})
				.appendTo($drafts);
		}
	}

	// A sample with a round amount, so the thickness can be read and not only compared.
	key_line() {
		const { scale } = this.plan;
		const $key = this.$el.find(".mh-key").empty();
		if (!this.data.threads.length) return;
		if (this.data.counted) return $key.html(`<i style="height: ${scale}px"></i>${__("Each thread is one request. Colour means late")}`);
		if (!scale) return;
		let value = ROUND[0];
		for (let power = 1; value * scale < 10 && power < 1e9; power *= 10) {
			value = ROUND.map((r) => (r / 1000) * power).find((v) => v * scale >= 10) || value;
		}
		$key.html(`<i style="height: ${(value * scale).toFixed(1)}px"></i>${__("This thickness is {0}. Colour means late", [
			esc(money_text(value, this.data.currency)),
		])}`);
	}

	paint(at) {
		const { width, narrow } = this.plan;
		this.now = at;
		const turn = narrow ? width - 34 : width - Math.min(150, width * 0.12);
		for (const t of this.data.threads) {
			const p = at[t.id];
			const { d, spine } = thread({ width, turn, x: p.x, yb: p.b, yr: p.y, t: p.t });
			const [body, ...light] = this.ribbons[t.id].children;
			body.setAttribute("d", d);
			light.forEach((path) => path.setAttribute("d", spine));
		}
		if (narrow) return;
		this.$el.find(".mh-thread").each((i, el) => {
			const p = at[el.dataset.id];
			el.firstElementChild.style.insetInlineStart = `${width - p.x + 6}px`;
			el.firstElementChild.style.maxWidth = `${Math.max(p.x - 14, 60)}px`;
		});
	}

	// Threads pour out of the side when an area opens. After a change, each one moves from where it was.
	animate(before) {
		cancelAnimationFrame(this.frame);
		const to = this.plan.at;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return;
		const from = {};
		for (const id in to) from[id] = before ? before[id] || { ...to[id], x: this.plan.width } : { ...to[id], x: this.plan.width };
		const began = performance.now();
		const step = (now) => {
			const p = Math.min(Math.max((now - began) / 750, 0), 1);
			const e = 1 - (1 - p) ** 3;
			const at = {};
			for (const id in to) {
				at[id] = {};
				for (const k in to[id]) at[id][k] = from[id][k] + (to[id][k] - from[id][k]) * e;
			}
			this.paint(p < 1 ? at : to);
			if (p < 1) this.frame = requestAnimationFrame(step);
		};
		this.frame = requestAnimationFrame(step);
	}

	select(id) {
		const t = this.data.threads.find((x) => x.id === id);
		// Pressing the same thread again opens it, so a double click does what people expect.
		if (id === this.selected) return this.open_document(t);
		this.selected = id;
		this.$el
			.find(".mh-stations button")
			.each((i, b) => b.classList.toggle("is-here", i === t.station));
		this.mark();
	}

	mark() {
		for (const id in this.ribbons) this.ribbons[id].classList.toggle("is-picked", id === this.selected);
		this.$el.find(".mh-thread").each((i, el) => el.setAttribute("aria-pressed", el.dataset.id === this.selected));
		this.bar();
	}

	open_document(t) {
		if (t.rest) return frappe.set_route("mh-home", this.key, this.data.stations[t.station].key);
		frappe.set_route("Form", t.doctype, t.name);
	}

	bar() {
		const t = this.data.threads.find((x) => x.id === this.selected);
		const $bar = this.$el.find(".mh-bar").empty();
		if (!t) return;
		const station = this.data.stations[t.station];
		const done = t.station === this.data.stations.length - 1;
		const state = t.days > 0 ? late_by(t.days) : done ? __("Finished") : __("On time");
		const kind = t.rest ? short(station.label) : short(t.doctype);
		$bar.html(`<div class="mh-bar-text" aria-live="polite"><h2><bdi>${esc(this.name(t))}</bdi></h2>
				<p>${esc(kind)} ${t.rest ? "" : `<bdi dir="ltr">${esc(t.name)}</bdi>`} <b class="${t.days > 0 ? "is-late" : ""}">${esc(state)}</b></p></div>
			<strong>${esc(this.data.counted ? (t.amount ? money_text(t.amount, this.data.currency) : "") : t.value ? money_text(t.value, this.data.currency) : "")}</strong>
			<button type="button" data-do="open">${t.rest ? __("See them all") : __("Open")}</button>`);
		$bar.find('[data-do="open"]').on("click", () => this.open_document(t));
		if (!t.next) return;
		$(`<button type="button" class="is-main">${esc(next_label(t))}</button>`)
			.on("click", () => do_next(t))
			.appendTo($bar);
	}
}

const isolate = (text) => `\u2068${text}\u2069`;
const short_money = (value) => format_number(value, null, 0);
export const money_text = (value, currency) => strip_html(format_currency(value, currency, 0));
