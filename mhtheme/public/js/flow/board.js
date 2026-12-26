import { esc, money } from "../core";
import { picture } from "../icons";
import { start } from "../modules";
import { days_to, short_date } from "../words";
import { __ } from "../text";
import { amount, note, on_step, steps_html, verb } from "./line";
import { comma, failed, skeleton } from "./parts";

const PAGE = 40;

export class Board {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title(), step: null, text: "", shown: PAGE });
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
			.on("click", "[data-reports]", () => frappe.set_route("mh-home", flow.key, "reports"))
			.on("click", "[data-more]", () => {
				this.shown += PAGE;
				this.draw_rows();
			})
			.on("click", "[data-go]", (e) => flow.board.go(e.currentTarget.dataset.go))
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
			const data = await frappe.xcall(`${this.flow.api}.board`);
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
		const { words } = this.flow.board;
		const title = !lines.length ? words.none() : late ? words.late(late) : words.on_time(lines);
		const hint = lines.length ? words.hint() : words.empty_hint();
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${hint}</p></div>${this.new_buttons()}</header>
			${capped ? `<p class="mh-warn">${__("There is more than this page reads. It shows the {0} oldest of each kind of document. Close the ones that ended long ago to see all.", [most])}</p>` : ""}
			${lines.length > 8 ? `<label class="mh-filter">${picture("find")}<input type="search" value="${esc(this.text)}" placeholder="${words.find()}"></label>` : ""}
			<div class="mh-lines" style="--mh-steps: ${this.flow.steps.length}"></div>
			${lines.length && this.flow.goods ? `<div class="mh-two">${this.days()}${this.flow.board.side(this.data)}</div>` : ""}`);
		if (lines.length) this.draw_rows();
		else this.$el.find(".mh-lines").html(this.empty());
	}

	new_buttons() {
		const { may, lines } = this.data;
		const reports = `<button type="button" class="btn mh-quiet" data-reports>${__("Reports")}</button>`;
		if (!lines.length) return `<div class="mh-start">${reports}</div>`;
		const buttons = Object.entries(this.flow.board.start()).filter(([d]) => may[d]);
		return `<div class="mh-start">${reports}${buttons
			.map(([d, label], i) => `<button type="button" class="btn ${i === buttons.length - 1 ? "btn-primary" : "btn-default"}" data-start="${d}">${label}</button>`)
			.join("")}</div>`;
	}

	empty() {
		const buttons = Object.entries(this.flow.board.start_empty()).filter(([d]) => this.data.may[d]);
		if (!buttons.length) return "";
		return `<div class="mh-empty"><h2>${__("Where do you start?")}</h2><p>${this.flow.board.words.where()}</p>${buttons
			.map(([d, label], i) => `<button type="button" class="btn ${i ? "btn-default" : "btn-primary"}" data-start="${d}">${label}</button>`)
			.join("")}</div>`;
	}

	found() {
		const text = this.text.trim().toLowerCase();
		return this.lines.filter((l) => {
			if (this.step && l.current !== this.step) return false;
			if (!text) return true;
			const all = this.flow.steps.flatMap((s) => (l.steps[s].docs || []).map((d) => d.name));
			return [l.who, l.name, ...l.items, ...all, ...this.flow.steps.map((s) => l.steps[s].text)].some((t) => String(t || "").toLowerCase().includes(text));
		});
	}

	draw_rows() {
		const rows = this.found();
		const { words } = this.flow.board;
		const heads = this.flow.steps.map((step) => {
			const n = this.lines.filter((l) => l.current === step).length;
			return `<button type="button" data-filter="${step}" class="${n ? "" : "is-none"}" aria-pressed="${this.step === step}">
				<b>${n}</b>${this.flow.step_name(step)}</button>`;
		}).join("");
		const body = rows
			.slice(0, this.shown)
			.map((l) => this.row(l))
			.join("");
		const none = `<div class="mh-empty"><p>${words.no_match()}</p>
			${this.step ? `<button type="button" class="btn btn-default" data-filter="${this.step}">${__("Show all")}</button>` : ""}</div>`;
		this.$el.find(".mh-lines").html(`<div class="mh-line mh-line-head"><span>${words.who_and_items()}</span>
			<span>${words.amount?.() || __("Amount")}</span>${heads}</div>${body || none}
			${rows.length > this.shown ? `<button type="button" class="btn btn-default mh-more" data-more>${__("Show {0} more", [Math.min(PAGE, rows.length - this.shown)])}</button>` : ""}`);
	}

	row(line) {
		const more = line.count - line.items.length;
		const items = line.items.join(comma()) + (more > 0 ? ` +${more}` : "");
		const step = line.steps[line.current];
		const words = verb(step);
		return `<div class="mh-line" data-line="${this.lines.indexOf(line)}">
			<button type="button" class="mh-who" data-open title="${esc(`${line.name}: ${items}`)}">
				<b>${line.who ? esc(line.who) : this.flow.board.words.nobody()}</b><span>${esc(items)}</span><span class="mh-code">${esc(line.name)}</span></button>
			<span class="mh-amount">${this.flow.board.amount?.(line) || amount(line) || `<i>${__("No price yet")}</i>`}</span>
			${steps_html(line)}
			<div class="mh-phone"><span>${note(line, line.current) || this.flow.step_name(line.current)}</span>
				${words ? `<button type="button" class="btn btn-primary" data-step="${line.current}">${esc(words[1])}</button>` : ""}</div></div>`;
	}

	days() {
		const { step, title } = this.flow.goods;
		const today = frappe.datetime.get_today();
		const waiting = this.lines.map((l, i) => ({ l, i })).filter(({ l }) => l.steps[step].state === "now" && l.steps[step].due);
		const names = (test) => {
			const hits = waiting.filter(({ l }) => test(days_to(l.steps[step].due)));
			const shown = hits.slice(0, 3).map(({ l, i }) => `<div data-line="${i}"><button type="button" data-open>${esc(l.who || l.name)}</button></div>`);
			return shown.join("") + (hits.length > 3 ? `<span>+${hits.length - 3}</span>` : "");
		};
		const cell = (label, test, className = "") => `<li class="${className}"><b>${label}</b>${names(test)}</li>`;
		const next = [1, 2, 3, 4].map((n) => cell(short_date(frappe.datetime.add_days(today, n)), (d) => d === n));
		return `<section><h2>${title()}</h2><ol class="mh-days">
			${cell(__("Late"), (d) => d < 0)}${cell(__("Today"), (d) => d === 0, "is-today")}${next.join("")}</ol></section>`;
	}
}
