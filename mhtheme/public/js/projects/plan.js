// One project: every task on the line of time, ticked off here, and a new one by typing its name.
import { esc, money, number } from "../core";
import { days_to, hours, late_by, short_date, when } from "../words";
import { __ } from "../text";
import { comma, failed, skeleton } from "../flow/parts";
import { circle, due_text, tick } from "./tasks";
import { timeline } from "./timeline";

// A heading is as far as the tasks under it, whatever ERPNext has written on the heading itself.
function heading(tasks, group) {
	const under = tasks.filter((t) => t.parent === group.name && !t.cancelled);
	if (!under.length || under.some((t) => t.group)) return {};
	const done = under.filter((t) => t.done).length;
	return { progress: (done / under.length) * 100, late: done < under.length ? group.late : 0 };
}

export class Plan {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: __("Project") });
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", flow.key))
			.on("click", "[data-task]", (e) => frappe.set_route("Form", "Task", e.currentTarget.dataset.task))
			.on("click", "[data-tick]", (e) => tick(e, this.data.tasks, () => this.open([this.name])))
			.on("click", "[data-form]", () => frappe.set_route("Form", "Project", this.name))
			.on("click", "[data-finish]", () => this.finish())
			.on("click", "[data-hours]", () => frappe.set_route("mh-home", flow.key, "hours"))
			.on("submit", "form", (e) => {
				e.preventDefault();
				this.add(e.currentTarget.elements.subject);
			});
	}

	async open([name] = []) {
		if (!name) return frappe.set_route("mh-home", this.flow.key);
		if (this.name !== name) this.$el.html(skeleton(4));
		this.name = name;
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.projects.plan", { project: name });
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked) this.$el.empty().append(failed(() => this.open([name])));
			return;
		}
		this.draw();
	}

	draw() {
		const { project: p, tasks, today, may, capped } = this.data;
		const under = new Set(tasks.filter((t) => t.group).map((t) => t.name));
		const rows = tasks.filter((t) => !t.cancelled).map((t) => ({
			...t,
			...(t.group ? heading(tasks, t) : {}),
			under: t.parent && under.has(t.parent),
			name_html: `<div class="mh-task">${t.group ? "" : circle(t, t.may)}<button type="button" class="mh-who" data-task="${esc(t.name)}"><b>${esc(t.what)}</b>${this.notes(t)}</button></div>`,
			end_html: t.group ? "" : due_text(t) || (t.done ? `<span>${__("Done", null, "task")}</span>` : ""),
		}));
		const end = p.status === "Completed" ? __("Finished") : p.late ? `<b class="is-late">${late_by(p.late)}</b>` : p.to ? (days_to(p.to) <= 14 ? when(p.to) : __("Ends {0}", [short_date(p.to)])) : __("No end date");
		const facts = [
			[__("Work done"), `${number(p.progress)}%`, p.tasks ? __("{0} of {1} tasks", [number(p.done), number(p.tasks)]) : ""],
			[__("End"), end, p.to ? short_date(p.to) : ""],
			[__("Hours"), number(p.spent), p.planned ? __("of {0} planned", [number(p.planned)]) : __("no plan")],
			...(p.money && (p.money.spent || p.money.planned) ? [[__("Cost"), money(p.money.spent, p.money.currency), p.money.planned ? __("of {0} planned", [money(p.money.planned, p.money.currency)]) : ""]] : []),
			...(p.money?.billed ? [[__("Invoiced"), money(p.money.billed, p.money.currency), ""]] : []),
		];
		const over = p.status === "Open" && p.tasks && p.done === p.tasks && may.write;
		const add = may.Task && !["Completed", "Cancelled"].includes(p.status) ? `<form class="mh-add"><input name="subject" maxlength="140" autocomplete="off" placeholder="${__("Type a task, then press Enter")}" aria-label="${__("New task")}"><button type="submit" class="btn btn-default">${__("Add")}</button></form>` : "";
		this.$el.html(`<nav class="mh-crumb"><button type="button" data-home>${this.flow.title()}</button> / ${esc(p.what)}</nav>
			<header class="mh-head"><div><h1>${esc(p.what)}</h1><p>${[p.customer && esc(p.customer), p.held && __("On hold")].filter(Boolean).join(comma())}</p></div><div class="mh-start">
			${may.Timesheet ? `<button type="button" class="btn btn-default" data-hours>${__("Write my hours")}</button>` : ""}
			<button type="button" class="btn btn-default" data-form>${may.write ? __("Dates and settings") : __("Open the document")}</button></div></header>
			<dl class="mh-facts">${facts.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${v}<small>${s}</small></dd></div>`).join("")}</dl>
			${over ? `<div class="mh-over"><p>${__("All the tasks are done.")}</p><button type="button" class="btn btn-primary" data-finish>${__("Finish the project")}</button></div>` : ""}
			${capped ? `<p class="mh-warn">${__("This project has more tasks than this page shows.")}</p>` : ""}
			${rows.length ? timeline(rows, today) : `<p class="mh-dim mh-none">${__("No tasks yet. Write the first step.")}</p>`}${add}`);
	}

	// ERPNext's own way to close a project, which also closes the headings.
	finish() {
		frappe.confirm(__("The project leaves the list of open projects. Finish it?"), async () => {
			await frappe.xcall("erpnext.projects.doctype.project.project.set_project_status", { project: this.name, status: "Completed" });
			this.open([this.name]);
		});
	}

	notes(t) {
		if (t.group) return "";
		const notes = [t.who.map(esc).join(comma()), !t.done && t.after.length ? __("After: {0}", [t.after.map(esc).join(comma())]) : "", t.spent ? hours(t.spent) : ""].filter(Boolean);
		return notes.length ? `<span>${notes.join(comma())}</span>` : "";
	}

	async add(input) {
		const subject = input.value.trim();
		if (!subject || this.adding) return;
		this.adding = true;
		try {
			await frappe.xcall("mhtheme.projects.add_task", { project: this.name, subject });
			input.value = "";
			await this.open([this.name]);
			// The next one is typed right after.
			this.$el.find(".mh-add input").trigger("focus");
		} catch {
			input.focus();
		} finally {
			this.adding = false;
		}
	}
}
