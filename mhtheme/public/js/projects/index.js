// Projects: what ends when, who does what, and where the hours go.
import { boot, esc, money, number } from "../core";
import { days_to, hours, late_by, short_date } from "../words";
import { __ } from "../text";
import { Reports } from "../flow/reports";
import { add_flow } from "../flow/registry";
import { ProjectsHome } from "./home";
import { Hours } from "./hours";
import { Plan } from "./plan";

const go = (...route) => () => frappe.set_route("mh-home", "projects", ...route);
const day = (value) => (value ? short_date(value) : "–");
const late = (date, ended) => (date && !ended ? Math.max(-days_to(String(date).slice(0, 10)), 0) : 0);
const end_row = (label, date, ended) => (date ? [[label, late(date, ended) ? late_by(late(date, ended)) : day(date), late(date, ended) > 0]] : []);

const project = {
	tab: "project_name",
	task: ["project_name", "customer", "status", "expected_start_date", "expected_end_date"],
	shows: ({ doc }) => (doc.__islocal ? ["project_template"] : []),
	total: ({ doc }) => [__("Project"), esc(window.__(doc.status || "Open"))],
	rows: ({ doc }) => [
		...(doc.expected_start_date ? [[__("Starts"), day(doc.expected_start_date)]] : []),
		...end_row(__("End"), doc.expected_end_date, ["Completed", "Cancelled"].includes(doc.status)),
		...(flt(doc.actual_time) ? [[__("Hours"), number(doc.actual_time)]] : []),
	],
	side: ({ doc }) => [{ label: __("Open the plan"), main: true, run: go("plan", doc.name) }],
};

const task = {
	task: ["subject", "project", "status", "priority", "exp_start_date", "exp_end_date", "expected_time", "description"],
	total: ({ doc }) => [__("Task"), esc(window.__(doc.status || "Open"))],
	rows: ({ doc }) => [
		...(doc.project ? [[__("Project"), esc(frappe.utils.get_link_title?.("Project", doc.project) || doc.project)]] : []),
		...end_row(__("Needed by"), doc.exp_end_date, ["Completed", "Cancelled", "Template"].includes(doc.status)),
		...(flt(doc.expected_time) ? [[__("Hours planned"), number(doc.expected_time)]] : []),
		...(flt(doc.actual_time) ? [[__("Hours worked"), number(doc.actual_time)]] : []),
	],
	side: (frm) => {
		const { doc } = frm;
		const open = !["Completed", "Cancelled", "Template"].includes(doc.status) && !doc.is_group;
		const done = open && !frm.is_dirty() && frm.perm[0]?.write;
		return [
			...(done ? [{ label: __("Mark as done"), main: true, run: () => frappe.xcall("mhtheme.projects.finish", { task: doc.name }).then(() => frm.reload_doc()) }] : []),
			...(doc.project && frappe.model.can_read("Project") && frappe.model.can_read("Task") ? [{ label: __("Open the plan"), run: go("plan", doc.project) }] : []),
		];
	},
};

const timesheet = {
	table: "time_logs",
	task: ["employee", "parent_project", "customer", "time_logs", "note"],
	total: ({ doc }) => [__("Hours"), number(doc.total_hours)],
	rows: ({ doc }) => [
		...(doc.employee_name ? [[__("Employee"), esc(doc.employee_name)]] : []),
		...(doc.start_date ? [[__("When"), doc.start_date === doc.end_date || !doc.end_date ? day(doc.start_date) : __("{0} to {1}", [day(doc.start_date), day(doc.end_date)])]] : []),
		...(flt(doc.total_billable_hours) ? [[__("The customer pays for"), hours(doc.total_billable_hours)]] : []),
		...(flt(doc.total_billable_amount) ? [[__("To invoice"), money(flt(doc.total_billable_amount) - flt(doc.total_billed_amount), doc.currency)]] : []),
	],
	submit: () => __("Confirm the hours"),
	after: () => __("The hours are then counted on their tasks and projects."),
};

add_flow({
	key: "projects",
	module: "Projects",
	api: "mhtheme.projects",
	on: !!boot.projects,
	title: () => __("Projects"),
	steps: [],
	sources: [],
	views: { "": ProjectsHome, plan: Plan, hours: Hours, reports: Reports },
	starts: { Timesheet: "hours" },
	doctypes: { Project: project, Task: task, Timesheet: timesheet },
	reports_title: () => __("Project reports"),
	reports: () => [
		[
			__("The work"),
			{
				"Project Summary": __("How far is each project, and how many tasks are late?"),
				"Delayed Tasks Summary": __("Which tasks ended late, and by how much?"),
				"Project wise Stock Tracking": __("Which goods went into each project?"),
			},
		],
		[
			__("Hours and money"),
			{
				"Daily Timesheet Summary": __("Who worked on what each day?"),
				"Timesheet Billing Summary": __("Which hours can we invoice?"),
				"Employee Hours Utilization Based On Timesheet": __("How much of each one's time is on projects?"),
				"Project Profitability": __("Which projects make money?"),
			},
		],
	],
});
