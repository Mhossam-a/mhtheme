// Leaves looks ahead four weeks, and attendance looks at one month. Both are the same table of people and days.
import { esc } from "../core";
import { picture } from "../icons";
import { away_today, short_date, unmarked_people } from "../words";
import { __ } from "../text";
import { failed, skeleton } from "../flow/parts";
import { Days } from "./days";
import { new_leave, no_employees, today_text } from "./home";
import { open_request, request_list, show_all } from "./request";

class Calendar {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title(), text: "", start: this.first() });
		$el.on("click", "[data-move]", (e) => {
			const n = Number(e.currentTarget.dataset.move);
			this.start = n ? this.moved(n) : this.first();
			this.load();
		})
			.on("click", "[data-go]", (e) => frappe.set_route("mh-home", ...e.currentTarget.dataset.go.split("/")))
			.on("click", "[data-rest-of-them]", show_all(() => this.requests))
			.on("click", "[data-new]", (e) => frappe.new_doc(e.currentTarget.dataset.new))
			.on("click", "[data-list]", (e) => frappe.set_route("List", e.currentTarget.dataset.list))
			.on("click", "[data-request]", (e) => open_request(this.requests[e.currentTarget.dataset.request], () => this.open()))
			.on("input", ".mh-filter input", frappe.utils.debounce((e) => {
				this.text = e.target.value.trim();
				this.load();
			}, 300));
	}

	async open() {
		if (!this.days) {
			this.$el.html(`<header class="mh-head"><div><h1>&nbsp;</h1><p>&nbsp;</p></div><div class="mh-start">${this.buttons()}</div></header><div class="mh-asks"></div>
				<div class="mh-cal-bar"><label class="mh-filter">${picture("find")}<input type="search" placeholder="${__("Find a person")}"></label>
				<div class="mh-turn"><button type="button" class="btn btn-default" data-move="-1" aria-label="${__("Earlier")}">${picture("back")}</button>
				<button type="button" class="btn btn-default" data-move="0">${__("Today")}</button>
				<button type="button" class="btn btn-default" data-move="1" aria-label="${__("Later")}">${picture("forward")}</button><strong></strong></div></div>
				<div class="mh-cal-place">${skeleton(5)}</div>`);
			this.days = new Days(this.$el.find(".mh-cal-place"), { on_day: (...args) => this.on_day(...args), changed: () => this.open() });
		}
		await this.load();
	}

	async load() {
		this.$el.find(".mh-turn strong").text(this.range());
		try {
			const grid = await this.days.load(this.start, this.length(), this.text);
			if (!grid) return;
			if (!grid.people.length && !this.text) {
				this.days = null;
				return this.$el.html(no_employees());
			}
			if (!this.text) this.$el.find(".mh-filter").toggle(grid.people.length > 1);
			this.head(grid);
		} catch {
			this.days = null;
			this.$el.empty().append(failed(() => this.open()));
		}
	}

	say(title, text) {
		this.$el.find(".mh-head h1").html(title);
		this.$el.find(".mh-head p").html(text);
	}
}

export class Leaves extends Calendar {
	first() {
		return frappe.datetime.get_today();
	}
	moved(n) {
		return frappe.datetime.add_days(this.start, n * 14);
	}
	length() {
		return 28;
	}
	range() {
		return __("{0} to {1}", [short_date(this.start), short_date(frappe.datetime.add_days(this.start, 27))]);
	}
	buttons() {
		return `<button type="button" class="btn mh-quiet" data-go="leaves/reports">${__("Reports")}</button>
			${frappe.model.can_create("Leave Application") ? `<button type="button" class="btn btn-primary" data-new="Leave Application">${__("New leave")}</button>` : ""}`;
	}
	on_day(person, date, cell) {
		new_leave(person, date, cell);
	}
	async head(grid) {
		if (this.start !== grid.today || this.text) return this.requests || this.asks();
		const away = grid.people.filter((p) => p.cells[grid.today]?.k === "leave").length;
		const off = grid.people.length && grid.people.every((p) => p.cells[grid.today]?.k === "holiday");
		if (!grid.keeps) this.say(grid.people.length > 1 ? __("Leave of your team") : __("Your leave"), __("Press an empty day to add a leave, or a name to see what is left of it."));
		else this.say(away ? away_today(away) : off ? __("Today is a day off") : __("Everyone is here today"), grid.may.leave ? __("Press an empty day to add a leave, or a name to see what is left of it.") : "");
		return this.asks();
	}
	async asks() {
		const { requests } = await frappe.xcall("mhtheme.people.board").catch(() => ({ requests: [] }));
		this.requests = requests.filter((r) => r.doctype === "Leave Application");
		this.$el.find(".mh-asks").html(this.requests.length ? request_list(this.requests) : "");
	}
}

const STATUS = { Present: () => __("Present"), Absent: () => __("Absent"), "Half Day": () => __("Half a day"), "Work From Home": () => __("Works from home") };

export class Attendance extends Calendar {
	constructor($el, flow) {
		super($el, flow);
		$el.on("click", "[data-rest]", () => this.mark_rest());
	}
	first() {
		return frappe.datetime.get_today().slice(0, 8) + "01";
	}
	moved(n) {
		return frappe.datetime.add_months(this.start, n);
	}
	length() {
		return Number(moment(this.start).endOf("month").format("D"));
	}
	range() {
		return short_date(this.start, { month: "long" });
	}
	buttons() {
		return `<button type="button" class="btn mh-quiet" data-go="attendance/reports">${__("Reports")}</button>
			${frappe.model.can_create("Attendance Request") ? `<button type="button" class="btn btn-default" data-new="Attendance Request">${__("Correct attendance")}</button>` : ""}
			<button type="button" class="btn btn-primary" data-rest hidden></button>`;
	}

	open_today(grid) {
		return grid.people.filter((p) => !p.cells[grid.today] && (p.from || "") <= grid.today && (!p.to || p.to >= grid.today));
	}

	head(grid) {
		if (this.start !== this.first() || this.text) return;
		this.rest = this.open_today(grid);
		const off = grid.people.length && grid.people.every((p) => p.cells[grid.today]?.k === "holiday");
		const title = off ? __("Today is a day off") : this.rest.length ? unmarked_people(this.rest.length) : __("Today is marked for everyone");
		this.say(grid.may.mark ? title : __("Your attendance this month"), grid.may.mark ? `${today_text(grid)} ${__("Press an empty day to mark it.")}` : __("Something is wrong? Ask for a correction."));
		this.$el.find("[data-rest]").prop("hidden", !grid.may.mark || !this.rest.length || off).text(__("Mark the rest present"));
	}

	on_day(person, date, cell) {
		const { today, may } = this.days.data;
		if (!may.mark || date > today || (cell && cell.k !== "holiday")) {
			if (cell?.mark) frappe.set_route("Form", "Attendance", cell.mark);
			return;
		}
		const dialog = new frappe.ui.Dialog({ title: `${esc(person.who)} <small class="mh-dim">${short_date(date)}</small>` });
		const $list = $('<div class="mh-choices"></div>').appendTo(dialog.$body);
		for (const [status, label] of Object.entries(STATUS)) {
			$(`<button type="button">${label()}</button>`)
				.on("click", async () => {
					dialog.hide();
					await this.mark([person.name], status, date);
				})
				.appendTo($list);
		}
		dialog.show();
	}

	mark_rest() {
		const names = this.rest.map((p) => p.name);
		frappe.confirm(`${__("Mark these people present today?")}<br><br>${this.rest.map((p) => esc(p.who)).join("<br>")}`, () => this.mark(names, "Present", this.days.data.today));
	}

	async mark(employee_list, status, date) {
		await frappe.call({
			method: "hrms.hr.doctype.employee_attendance_tool.employee_attendance_tool.mark_employee_attendance",
			args: { employee_list, status, date, company: this.days.data.company },
			freeze: true,
		});
		this.load();
	}
}
