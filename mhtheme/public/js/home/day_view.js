import { esc } from "../core";
import { doctype_icon } from "../shapes";
import { date_text } from "../words";
import { __ } from "../text";

const HOUR = 54;
const at_hour = (text) => {
	const [h, m] = String(text).split(" ")[1].split(":").map(Number);
	return h + m / 60;
};
const clock = (hour) => {
	const minutes = Math.round(hour * 60);
	return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
};

// The user's own day: events on a thread drawn to the hour, then tasks, then their own requests.
export class DayView {
	constructor($el) {
		this.$el = $el.addClass("mh-day").html(`
			<header><p></p><h1></h1></header>
			<div class="mh-day-parts"><section data-part="hours"></section><section data-part="tasks"></section></div>
			<nav data-part="requests" aria-label="${__("My requests")}"></nav>`);
		this.part = (name) => $el.find(`[data-part="${name}"]`);
	}

	async open() {
		const data = await frappe.xcall("mhtheme.flow.mine").catch(() => null);
		clearInterval(this.timer);
		if (!data) return this.$el.find("h1").text(__("Your day did not load. Refresh the page to try again."));
		this.data = data;
		this.draw();
		this.timer = setInterval(() => this.$el.is(":visible") && this.draw(), 60000);
	}

	close() {
		clearInterval(this.timer);
	}

	draw() {
		const now = at_hour(frappe.datetime.now_datetime());
		const events = this.data.events
			.filter((e) => !e.all_day && String(e.starts_on).startsWith(frappe.datetime.get_today()))
			.map((e) => {
				const from = at_hour(e.starts_on);
				const same = e.ends_on && String(e.ends_on).startsWith(frappe.datetime.get_today());
				return { ...e, from, to: Math.max(same ? at_hour(e.ends_on) : from + 1, from + 0.25) };
			})
			.sort((a, b) => a.from - b.from);
		const current = events.find((e) => e.from <= now && e.to > now);
		const next = events.find((e) => e.from > now);
		const task = this.data.tasks.length;
		this.$el.find("header p").text(current ? __("Now, until {0}", [clock(current.to)]) : next ? __("Next, at {0}", [clock(next.from)]) : date_text(Date.parse(`${frappe.datetime.get_today()}T00:00:00Z`), { weekday: "long", day: "numeric", month: "long" }));
		this.$el.find("h1").text((current || next)?.subject || (task ? __("Tasks waiting for you: {0}", [task]) : __("Nothing is waiting for you")));
		this.hours(events, now);
		this.tasks();
		this.requests();
	}

	hours(events, now) {
		const $box = this.part("hours").empty();
		if (!events.length) return $box.append(`<p class="mh-empty">${__("No events today. Add one from your calendar and it appears here by the hour.")}</p>`);
		const from = Math.floor(Math.min(9, events[0].from, now));
		const to = Math.ceil(Math.max(17, now, ...events.map((e) => e.to)));
		const y = (hour) => 16 + (hour - from) * HOUR;
		const pill = (a, b) => `M4 ${y(a) + 13}a13 13 0 0 1 26 0V${y(b) - 13}a13 13 0 0 1 -26 0Z`;
		const long = (e) => Math.max(e.to, e.from + 0.5);
		const height = y(to) + 16;
		$box.css("height", height).html(`<svg aria-hidden="true" width="34" height="${height}">
			<path class="mh-strand is-late" d="M14 ${y(from)}h6V${y(to)}h-6Z${events.map((e) => pill(e.from, long(e))).join("")}"/>
			<path class="mh-strand" d="M14 ${y(from)}h6V${y(now)}h-6Z${events.filter((e) => e.to <= now).map((e) => pill(e.from, long(e))).join("")}"/></svg>
			<span class="mh-now" style="top: ${y(now)}px">${__("Now {0}", [clock(now)])}</span>`);
		for (const e of events) {
			$(`<a href="${esc(frappe.utils.get_form_link("Event", e.name))}" class="${e.to <= now ? "is-past" : ""}" style="top: ${y((e.from + long(e)) / 2)}px">
				<b>${esc(e.subject)}</b><span dir="ltr">${clock(e.from)} – ${clock(e.to)}</span></a>`).appendTo($box);
		}
	}

	tasks() {
		const $box = this.part("tasks").empty();
		$box.append(`<h2>${__("Tasks and approvals")}</h2>`);
		if (!this.data.tasks.length) return $box.append(`<p class="mh-empty">${__("Tasks and approvals assigned to you appear here.")}</p>`);
		for (const task of this.data.tasks) {
			const approval = task.kind === "approval";
			const text = approval ? __("Approve: {0}", [__(task.text)]) : task.text || task.docname;
			const $row = $(`<div class="mh-task ${task.late ? "is-late" : ""}">
				<a href="${esc(frappe.utils.get_form_link(task.doctype, task.docname))}"><b>${esc(text)}</b>
					<span>${esc(__(task.doctype))} <bdi>${esc(task.docname)}</bdi>${task.date ? ` <em>${esc(frappe.datetime.str_to_user(task.date))}</em>` : ""}</span></a>
				<button type="button">${approval ? __("Open") : __("Done")}</button></div>`);
			$row.on("click", "button", () =>
				approval ? frappe.set_route("Form", task.doctype, task.docname) : this.finish(task, $row)
			);
			$row.appendTo($box);
		}
	}

	async finish(task, $row) {
		$row.addClass("is-done").find("button").prop("disabled", true);
		const set = (status) => frappe.db.set_value("ToDo", task.name, "status", status);
		try {
			await set("Closed");
		} catch {
			return $row.removeClass("is-done").find("button").prop("disabled", false);
		}
		frappe.show_alert({ message: `${__("Done")} <a class="mh-undo">${__("Undo")}</a>`, indicator: "blue" }, 7);
		$(".mh-undo")
			.last()
			.on("click", async () => {
				await set("Open");
				this.open();
			});
	}

	requests() {
		const $box = this.part("requests").empty();
		const text = {
			"Leave Application": (r) => [__("Ask for leave"), r.left === null ? "" : __("Days left: {0}", [format_number(r.left, null, r.left % 1 ? 1 : 0)])],
			"Expense Claim": (r) => [__("Claim an expense"), r.waiting ? __("Waiting: {0}", [r.waiting]) : ""],
			"Salary Slip": (r) => [__("My salary"), r.last ? frappe.datetime.str_to_user(r.last) : ""],
		};
		for (const r of this.data.requests) {
			const [label, note] = text[r.doctype](r);
			$(`<button type="button">${doctype_icon(r.doctype)}<b>${esc(label)}</b><span>${esc(note)}</span></button>`)
				.on("click", () => (r.doctype === "Salary Slip" ? frappe.set_route("List", r.doctype, "List") : frappe.new_doc(r.doctype)))
				.appendTo($box);
		}
	}
}
