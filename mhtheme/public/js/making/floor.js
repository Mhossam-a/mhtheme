// The workshop: what is done at each place now, and what comes next. Made for a phone or a tablet beside
// the machine, so a job starts, pauses and ends with one press.
import { esc, number } from "../core";
import { running_jobs } from "../words";
import { __ } from "../text";
import { crumb, comma, failed, skeleton } from "../flow/parts";

const ORDER = ["running", "paused", "ended", "ready", "waits"];
const NEXT = 3;
const LAST = "mhtheme_worker";
const pad = (n) => String(n).padStart(2, "0");
const clock = (s) => `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(Math.floor(s) % 60)}`;

export class Floor {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: __("Workshop"), all: new Set() });
		const card = (e) => this.data.cards.find((c) => c.name === $(e.currentTarget).closest("[data-job]").data("job"));
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", flow.key))
			.on("click", "[data-every]", () => frappe.set_route("mh-home", flow.key, "floor"))
			.on("click", "[data-open]", (e) => frappe.set_route("Form", "Job Card", card(e).name))
			.on("click", "[data-do]", (e) => this.press(card(e), e.currentTarget.dataset.do))
			.on("click", "[data-more]", (e) => {
				this.all.add(e.currentTarget.dataset.more);
				this.draw();
			});
		setInterval(() => this.tick(), 1000);
	}

	async open([order] = []) {
		if (!this.data) this.$el.html(skeleton(4));
		this.order = order;
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.making.floor");
			if (this.asked !== asked) return;
			Object.assign(this, { data, at: Date.now() });
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open([order])));
			return;
		}
		this.draw();
	}

	draw() {
		const cards = this.data.cards.filter((c) => !this.order || c.order === this.order);
		const running = cards.filter((c) => c.state === "running").length;
		const ready = cards.filter((c) => c.state === "ready").length;
		const title = running ? running_jobs(running) : ready ? __("No job is running") : cards.length ? __("No job can start yet") : __("There are no open jobs");
		const hint = this.order
			? `${__("Jobs of {0}.", [`<span class="mh-code">${esc(this.order)}</span>`])} <button type="button" class="mh-link" data-every>${__("Show all jobs")}</button>`
			: cards.length ? __("Each place, what is done there now, and what comes next.") : __("Jobs come from work orders whose bill of materials has operations.");
		const places = [...new Set(cards.map((c) => c.place))].sort((a, b) => this.rank(cards, a) - this.rank(cards, b));
		this.$el.html(`${crumb(this.flow, __("Workshop"))}<header class="mh-head"><div><h1>${title}</h1><p>${hint}</p></div></header>
			<div class="mh-places">${places.map((p) => this.place(p, cards.filter((c) => c.place === p))).join("")}</div>`);
	}

	rank(cards, place) {
		return Math.min(...cards.filter((c) => c.place === place).map((c) => ORDER.indexOf(c.state)));
	}

	place(place, cards) {
		cards.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
		const now = cards.filter((c) => ["running", "paused", "ended"].includes(c.state));
		const next = cards.filter((c) => !now.includes(c));
		const shown = this.all.has(place) || next.length <= NEXT + 1 ? next : next.slice(0, NEXT);
		return `<section><h2>${esc(place)}</h2>${now.map((c) => this.job(c)).join("")}
			${now.length && next.length ? `<h3>${__("Next")}</h3>` : ""}${shown.map((c) => this.job(c)).join("")}
			${shown.length < next.length ? `<button type="button" class="mh-rest" data-more="${esc(place)}">${__("Show {0} more", [next.length - shown.length])}</button>` : ""}</section>`;
	}

	job(c) {
		const left = c.qty - c.done - c.lost;
		const notes = [
			c.done || c.lost ? __("{0} of {1} done", [number(c.done), number(c.qty)]) : "",
			...c.who.map(esc),
			c.state === "paused" ? __("Paused") : "",
			c.state === "ended" ? __("Done, not confirmed yet") : "",
			c.state === "waits" ? (c.for === "materials" ? __("Waits for its materials") : __("Waits for: {0}", [esc(window.__(c.before))])) : "",
		].filter(Boolean);
		return `<article class="mh-job is-${c.state}" data-job="${esc(c.name)}"><button type="button" class="mh-who" data-open><b>${esc(window.__(c.operation))}</b>
			<span>${esc(c.what)}${comma()}<bdi>${number(left || c.qty)}</bdi> ${esc(__(c.uom || ""))}</span></button>
			${c.seconds || c.state === "running" ? `<time data-clock="${esc(c.name)}">${clock(this.seconds(c))}</time>` : ""}
			${notes.length ? `<p>${notes.join(comma())}</p>` : ""}${this.buttons(c)}</article>`;
	}

	buttons(c) {
		const button = (what, label, main) => `<button type="button" class="btn ${main ? "btn-primary" : "btn-default"}" data-do="${what}">${label}</button>`;
		const open = `<div><button type="button" class="btn btn-default" data-open>${__("Open the job")}</button></div>`;
		if (!c.may || c.state === "waits") return "";
		if (!c.simple) return open;
		if (c.state === "running") return `<div>${button("pause", __("Pause"))}${button("end", __("Done"), true)}</div>`;
		if (c.state === "paused") return `<div>${button("end", __("Done"))}${button("resume", __("Go on"), true)}</div>`;
		if (c.state === "ended") return this.data.submit ? `<div>${button("confirm", __("Confirm the job"), true)}</div>` : open;
		return `<div>${button("start", __("Start"), true)}</div>`;
	}

	seconds(c) {
		return c.seconds + (c.state === "running" ? (Date.now() - this.at) / 1000 : 0);
	}

	tick() {
		if (!this.data || !this.$el.is(":visible")) return;
		for (const c of this.data.cards) if (c.state === "running") this.$el.find(`[data-clock="${CSS.escape(c.name)}"]`).text(clock(this.seconds(c)));
		// Someone else in the workshop may have started or ended a job.
		if (Date.now() - this.at > 60000 && !document.hidden && !cur_dialog) {
			this.at_least = this.at;
			this.at = Date.now();
			this.data.cards.forEach((c) => c.state === "running" && (c.seconds += (this.at - this.at_least) / 1000));
			this.open([this.order]);
		}
	}

	press(c, what) {
		if (what === "start") return this.who(c);
		if (what === "end") return this.end(c);
		return this.send(c, what);
	}

	async send(c, what, args = {}) {
		if (this.busy) return;
		this.busy = true;
		this.$el.find("[data-do]").prop("disabled", true);
		try {
			await frappe.xcall("mhtheme.making.job", { name: c.name, do: what, ...args });
		} catch {
			// ERPNext says why, and the job stays as it was.
		} finally {
			this.busy = false;
			await this.open([this.order]);
		}
	}

	// A tablet in the workshop has one user and many workers, so the name is asked. The last one is on top.
	who(c) {
		const { people, me } = this.data;
		const start = (name) => this.send(c, "start", { employee: name });
		if (!people.length) return start(me?.name);
		const last = localStorage.getItem(LAST);
		const first = [last, me?.name];
		const rows = [...people].sort((a, b) => (first.indexOf(b.name) + 1 ? 1 : 0) - (first.indexOf(a.name) + 1 ? 1 : 0) || 0);
		if (rows.length === 1) return start(rows[0].name);
		const dialog = new frappe.ui.Dialog({ title: __("Who does this job?") });
		const $list = $('<div class="mh-choices"></div>');
		const draw = (text = "") => {
			$list.html(rows.filter((p) => p.who.toLowerCase().includes(text)).slice(0, 12).map((p) => `<button type="button" data-who="${esc(p.name)}">${esc(p.who)}</button>`).join(""));
		};
		if (rows.length > 12) {
			$(`<label class="mh-filter"><input type="search" placeholder="${__("Find a name")}"></label>`).on("input", "input", (e) => draw(e.target.value.trim().toLowerCase())).appendTo(dialog.$body);
		}
		$list.appendTo(dialog.$body).on("click", "[data-who]", (e) => {
			localStorage.setItem(LAST, e.currentTarget.dataset.who);
			dialog.hide();
			start(e.currentTarget.dataset.who);
		});
		draw();
		dialog.show();
	}

	end(c) {
		const left = flt(c.qty - c.done - c.lost, 6);
		const dialog = new frappe.ui.Dialog({
			title: __("How many were made?"),
			size: "small",
			fields: [
				{ fieldtype: "Float", fieldname: "good", label: __("Good"), default: left, onchange: () => rest() },
				{ fieldtype: "Float", fieldname: "lost", label: __("Spoiled"), default: 0, onchange: () => rest() },
				{ fieldtype: "HTML", fieldname: "rest" },
			],
			primary_action_label: __("End the job"),
			primary_action: ({ good, lost }) => {
				if (gone(good, lost) < 0 || flt(good) + flt(lost) <= 0) return;
				dialog.hide();
				this.send(c, "end", { good: flt(good), lost: flt(lost) });
			},
		});
		const gone = (good, lost) => flt(left - flt(good) - flt(lost), 6);
		const rest = () => {
			const n = gone(dialog.get_value("good"), dialog.get_value("lost"));
			const text = n < 0 ? `<p class="is-late">${__("This job is for {0} only.", [number(left)])}</p>` : n > 0 ? `<p class="mh-dim">${__("The other {0} stay on this job.", [number(n)])}</p>` : "";
			dialog.fields_dict.rest.$wrapper.html(text);
			dialog.get_primary_btn().prop("disabled", n < 0 || n === left);
		};
		dialog.show();
	}
}
