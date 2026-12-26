// The first page of projects: all of them on one line of time, then what is mine, and what is late or has nobody.
import { esc, number } from "../core";
import { days_to, late_by, late_projects, late_tasks, open_tasks, short_date, when } from "../words";
import { __ } from "../text";
import { comma, failed, skeleton } from "../flow/parts";
import { task_row, tick } from "./tasks";
import { timeline } from "./timeline";

const FIRST = 6;

export class ProjectsHome {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title(), all: new Set() });
		const tasks = () => [...this.data.mine, ...this.data.late, ...this.data.nobody];
		$el.on("click", "[data-project]", (e) => frappe.set_route("mh-home", flow.key, "plan", e.currentTarget.dataset.project))
			.on("click", "[data-task]", (e) => frappe.set_route("Form", "Task", e.currentTarget.dataset.task))
			.on("click", "[data-tick]", (e) => tick(e, tasks(), () => this.open()))
			.on("click", "[data-go]", (e) => frappe.set_route("mh-home", flow.key, e.currentTarget.dataset.go))
			.on("click", "[data-new]", (e) => frappe.new_doc(e.currentTarget.dataset.new))
			.on("click", "[data-rest]", (e) => {
				this.all.add(e.currentTarget.dataset.rest);
				this.draw();
			});
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.projects.board");
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		this.draw();
	}

	draw() {
		const { projects, mine, late, nobody, may, sees, capped } = this.data;
		const behind = projects.filter((p) => p.late && !p.held).length;
		const tasks = [...mine, ...late].filter((t) => t.late).length;
		const title = behind ? late_projects(behind) : tasks ? late_tasks(tasks) : sees && projects.length ? __("Projects are on time") : mine.length ? open_tasks(mine.length) : sees ? __("No open projects") : __("You have no open tasks");
		const hint = sees && projects.length ? __("The filled part of each line is the work that is done. It should reach today.") : sees ? __("A project is a goal with an end date, and the tasks that lead to it.") : __("Tasks that are given to you show here.");
		const button = (attr, label, main) => `<button type="button" class="btn ${main ? "btn-primary" : "btn-default"}" ${attr}>${label}</button>`;
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${hint}</p></div><div class="mh-start">
			${sees ? `<button type="button" class="btn mh-quiet" data-go="reports">${__("Reports")}</button>` : ""}
			${may.Timesheet ? button('data-go="hours"', __("Write my hours"), !may.Project) : ""}
			${may.Task && projects.length ? button('data-new="Task"', __("New task")) : ""}
			${may.Project && projects.length ? button('data-new="Project"', __("New project"), true) : ""}</div></header>
			${capped ? `<p class="mh-warn">${__("There are more open projects than this page shows. Close the ones that ended.")}</p>` : ""}
			${projects.length ? timeline(projects.map((p) => this.project(p)), this.data.today) : may.Project ? `<div class="mh-empty"><h2>${__("Where do you start?")}</h2><p>${__("Name the project and its end date. The tasks can come later.")}</p>${button('data-new="Project"', __("New project"), true)}</div>` : ""}
			<div class="mh-lanes mh-under mh-tasks" style="--mh-lanes: ${[mine, late, nobody].filter((l) => l.length).length || 1}">
			${this.list("mine", __("Your tasks"), mine)}${this.list("late", __("Late tasks of others"), late)}${this.list("nobody", __("Given to nobody"), nobody)}</div>`);
	}

	project(p) {
		const notes = [p.customer && esc(p.customer), p.tasks ? __("{0} of {1} tasks done", [number(p.done), number(p.tasks)]) : __("No tasks yet"), p.late_tasks && `<i class="is-late">${late_tasks(p.late_tasks)}</i>`, p.held && __("On hold")].filter(Boolean);
		const end = !p.to ? "" : p.late ? `<b class="is-late">${late_by(p.late)}</b>` : `<b>${days_to(p.to) <= 14 ? when(p.to) : __("Ends {0}", [short_date(p.to)])}</b>`;
		return {
			...p,
			done: p.progress >= 100,
			name_html: `<button type="button" class="mh-who" data-project="${esc(p.name)}"><b>${esc(p.what)}</b><span>${notes.join(comma())}</span></button>`,
			end_html: `${end}<span>${number(p.progress)}%</span>`,
		};
	}

	list(key, title, tasks) {
		if (!tasks.length) return "";
		const shown = this.all.has(key) || tasks.length <= FIRST + 1 ? tasks : tasks.slice(0, FIRST);
		return `<section><h2>${title} <b>${tasks.length}</b></h2><ul>${shown.map((t) => task_row(t, t.may ?? this.data.may.finish)).join("")}</ul>
			${shown.length < tasks.length ? `<button type="button" class="mh-rest" data-rest="${key}">${__("Show {0} more", [tasks.length - shown.length])}</button>` : ""}</section>`;
	}
}
