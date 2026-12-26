// A task as a line with a circle to tick it off. Used by the first page, a project and the hours.
import { esc } from "../core";
import { picture } from "../icons";
import { when } from "../words";
import { __ } from "../text";
import { comma } from "../flow/parts";

export function circle(t, may) {
	const label = t.done ? __("Open it again") : __("Mark as done");
	return `<button type="button" class="mh-tick ${t.done ? "is-done" : ""}" data-tick="${esc(t.name)}" ${may ? "" : "disabled"} aria-pressed="${!!t.done}" aria-label="${esc(`${label}: ${t.what}`)}" title="${label}">${picture("tick")}</button>`;
}

export const due_text = (t) => (t.done || !t.to ? "" : `<b class="${t.late ? "is-late" : ""}">${when(t.to)}</b>`);

export function task_row(t, may) {
	const notes = [due_text(t), t.project_name ? esc(t.project_name) : "", t.mine ? "" : t.who.length ? t.who.map(esc).join(comma()) : __("Given to nobody")].filter(Boolean);
	// Some may only read their task, and a circle that does nothing would puzzle them.
	return `<li>${may || t.done ? circle(t, may) : ""}<button type="button" class="mh-who" data-task="${esc(t.name)}"><b>${esc(t.what)}</b><span>${notes.join(comma())}</span></button></li>`;
}

// ERPNext says why when it refuses, and the circle goes back.
export async function tick(e, tasks, done) {
	const button = e.currentTarget;
	const task = tasks.find((t) => t.name === button.dataset.tick);
	if (!task || button.disabled) return;
	button.disabled = true;
	$(button).toggleClass("is-done", !task.done);
	try {
		await frappe.xcall("mhtheme.projects.finish", { task: task.name, done: task.done ? 0 : 1 });
		if (!task.done) frappe.show_alert({ message: __("Done: {0}", [esc(task.what)]), indicator: "gray" });
		await done();
	} catch {
		button.disabled = false;
		$(button).toggleClass("is-done", !!task.done);
	}
}
