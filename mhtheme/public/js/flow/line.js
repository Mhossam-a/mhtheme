// One piece of work drawn as its steps. The pages, the forms and the quick look all use it.
import { esc, money, number } from "../core";
import { picture } from "../icons";
import { days_to, late_by, missing_materials, short_date, when } from "../words";
import { __ } from "../text";
import { act } from "./actions";
import { flow_of_doctype, flow_of_key } from "./registry";

export const flow_of_line = (line) => flow_of_key(line.module);

// The short word fits under the name of its step. The long one stands alone, so it says the whole thing.
const VERBS = {
	receive: () => [__("Receive"), __("Record the receipt")],
	bill: () => [__("Add bill"), __("Record the supplier's bill")],
	pay: () => [__("Pay"), __("Pay the supplier")],
	ask: () => [__("Ask price"), __("Ask suppliers for a price")],
	price: () => [__("Add price"), __("Enter the supplier's price")],
	order: () => [__("Create"), __("Create the purchase order")],
	review: () => [__("Review"), __("Review the draft")],
	agree: () => [__("Create order"), __("The customer agreed: create the order")],
	deliver: () => [__("Deliver"), __("Record the delivery")],
	stock: () => [__("Request goods"), __("Request the missing goods")],
	invoice: () => [__("Create"), __("Create the invoice")],
	collect: () => [__("Collect"), __("Record the customer's payment")],
	move: () => [__("Move"), __("Record the move")],
	arrive: () => [__("Arrived"), __("Record the arrival")],
	finish: () => [__("Finish"), __("Finish the draft")],
	look: () => [__("Look"), __("Look at the request")],
	repay: () => [__("Pay"), __("Pay the employee")],
	slips: () => [__("Make the slips"), __("Make the salary slips")],
	confirm: () => [__("Confirm"), __("Confirm the salary slips")],
	start_making: () => [__("Start"), __("Move the materials to the workshop")],
	jobs: () => [__("Jobs"), __("Open the jobs in the workshop")],
	finish_made: () => [__("Add output"), __("Record what was made")],
	look_order: () => [__("Look"), __("Open the work order")],
	payout: () => [__("Pay"), __("Pay the salaries")],
};
export function verb(step) {
	const kind = step.action?.kind;
	if (kind === "compare") {
		return step.count === 1
			? [__("See price"), __("See the supplier's price")]
			: [__("Compare {0}", [step.count]), __("Compare {0} quotations", [step.count])];
	}
	return kind ? VERBS[kind]() : null;
}

const TEXTS = {
	draft: () => __("Draft"),
	hold: () => __("On hold"),
	arrived: () => __("Goods arrived"),
	asked: () => __("No answer yet"),
	answer: () => __("No answer yet"),
	delivered: () => __("Delivered"),
	way: () => __("On the way"),
	failed: () => __("Stopped by an error"),
	with_jobs: () => __("With each job"),
	working: () => __("Being made now"),
};
const SHELF = { all: () => __("In stock"), some: () => __("Partly in stock"), none: () => __("Not in stock"), asked: () => __("Goods requested") };

export function note(line, key) {
	const step = line.steps[key];
	const { state, text, late } = step;
	if (state === "skip") return text in TEXTS ? TEXTS[text]() : __("Direct");
	if (state === "done" && step.refused) return __("Refused");
	if (state === "done") return text ? esc(text) : step.date ? short_date(step.date) : "";
	if (state === "later") return "";
	const shelf = step.lacks ? missing_materials(step.lacks) : step.stock ? SHELF[step.stock]() : esc(step.at || "");
	const first = late ? `<b class="is-late">${late_by(late)}</b>` : step.part ? progress(line, step.part, key) : "";
	if (first) return shelf ? `${first}<span>${shelf}</span>` : first;
	if (step.due && text === "answer") return days_to(step.due) === 0 ? __("Ends today") : __("Valid until {0}", [short_date(step.due)]);
	if (text in TEXTS) return shelf ? `${TEXTS[text]()}<span>${shelf}</span>` : TEXTS[text]();
	if (!step.due) return shelf;
	const date = key === "quote" ? __("Needed {0}", [short_date(step.due)]) : when(step.due);
	return shelf ? `${date}<span>${shelf}</span>` : date;
}

export const progress = (line, part, key) =>
	part.of ? flow_of_line(line).part(number(part.done), number(part.of), key) : flow_of_line(line).percent(part.percent);

export const amount = (line) => (line.amount ? money(line.amount, line.currency) : "");

function step_html(line, key, named) {
	const step = line.steps[key];
	const words = verb(step);
	// It can still be delivered from another place, but it is not what we suggest.
	const no_goods = (step.action?.kind === "deliver" && ["asked", "none"].includes(step.stock)) || (step.action?.kind === "start_making" && step.lacks);
	const name = flow_of_line(line).step_name(key);
	const foot = `<span class="mh-note">${note(line, key)}</span>`;
	const classes = `mh-step is-${step.state}${line.current === key ? " is-current" : ""}`;
	const mark = `<i>${step.state === "done" ? picture("tick") : ""}</i>`;
	// Alone, a step is its mark. Above a form it has a name too, and its button stands beside the name.
	const inside = (press) => (named ? `${mark}<span class="mh-called"><em>${name}</em>${press}</span>${foot}` : `${press || mark}${foot}`);
	// A step that is not reached yet can still be possible, like ordering without a quotation.
	if (words && (step.state === "now" || step.state === "later")) {
		const quiet = step.state === "later" || no_goods ? " is-other" : step.late ? " is-late" : "";
		return `<button type="button" class="${classes}" data-step="${key}" title="${esc(words[1])}">
			${inside(`<span class="mh-do${quiet}">${esc(words[0])}</span>`)}</button>`;
	}
	const docs = step.docs || [];
	if (!docs.length) return `<div class="${classes}">${inside("")}</div>`;
	return `<button type="button" class="${classes}" data-step="${key}" title="${esc(docs.map((d) => d.name).join(", "))}"
		aria-label="${esc(`${name}: ${docs[0].name}`)}">${inside("")}</button>`;
}

export const steps_html = (line, named) => flow_of_line(line).steps.map((key) => step_html(line, key, named)).join("");

export function on_step(line, key) {
	const step = line.steps[key];
	if (step.action && step.state !== "done") return act(step.action);
	const docs = step.docs || [];
	if (docs.length === 1) return frappe.set_route("Form", docs[0].doctype, docs[0].name);
	if (docs.length) frappe.set_route("List", docs[0].doctype, "List", { name: ["in", docs.map((d) => d.name)] });
}

export async function fetch_lines(doctype, name) {
	const method = flow_of_doctype(doctype)?.lines;
	return method ? frappe.xcall(method, { doctype, name }) : [];
}

export const steps_box = (line, small) =>
	`<div class="mh-steps ${small ? "is-small" : ""}" style="--mh-steps: ${flow_of_line(line).steps.length}">${steps_html(line, true)}</div>`;
