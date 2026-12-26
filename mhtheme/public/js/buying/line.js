// One purchase drawn as six steps. The page, the forms and the quick look all use it.
import { esc, money, number } from "../core";
import { picture } from "../icons";
import { late_by, short_date, when } from "../words";
import { __ } from "../text";
import { act } from "./actions";

export const STEPS = ["request", "quote", "order", "receipt", "bill", "pay"];
export const step_name = (step) =>
	({
		request: __("Request"),
		quote: __("Quotation"),
		order: __("Order"),
		receipt: __("Receipt"),
		bill: __("Bill"),
		pay: __("Payment"),
	}[step]);

// The short word fits under the name of its step. The long one stands alone, so it says the whole thing.
const VERBS = {
	receive: () => [__("Receive"), __("Record the receipt")],
	bill: () => [__("Add bill"), __("Record the supplier's bill")],
	pay: () => [__("Pay"), __("Pay the supplier")],
	ask: () => [__("Ask price"), __("Ask suppliers for a price")],
	price: () => [__("Add price"), __("Enter the supplier's price")],
	order: () => [__("Order"), __("Create the purchase order")],
	review: () => [__("Review"), __("Review the draft")],
	finish: () => [__("Finish"), __("Finish the draft")],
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

export function note(key, step) {
	const { state, text, late } = step;
	if (state === "skip") return __("Direct");
	if (state === "done") return text ? esc(text) : step.date ? short_date(step.date) : "";
	if (state === "later") return "";
	if (late) return `<b class="is-late">${late_by(late)}</b>`;
	if (step.part) return progress(step.part);
	if (text === "draft") return __("Draft");
	if (text === "hold") return __("On hold");
	if (text === "arrived") return __("Goods arrived");
	if (text === "asked") return __("No answer yet");
	if (step.due) return key === "quote" ? __("Needed {0}", [short_date(step.due)]) : when(step.due);
	return "";
}

export const progress = (part) =>
	part.of ? __("{0} of {1} in", [number(part.done), number(part.of)]) : __("{0}% in", [part.percent]);

export const amount = (line) => (line.amount ? money(line.amount, line.currency) : "");

function step_html(line, key, named) {
	const step = line.steps[key];
	const words = verb(step);
	const name = step_name(key);
	const head = named ? `<em>${name}</em>` : "";
	const foot = `<span class="mh-note">${note(key, step)}</span>`;
	const classes = `mh-step is-${step.state}${line.current === key ? " is-current" : ""}`;
	// A step that is not reached yet can still be possible, like ordering without a quotation.
	if (words && (step.state === "now" || step.state === "later")) {
		const quiet = step.state === "later" ? " is-other" : step.late ? " is-late" : "";
		return `<button type="button" class="${classes}" data-step="${key}" title="${esc(words[1])}">${head}
			<span class="mh-do${quiet}">${esc(words[0])}</span>${foot}</button>`;
	}
	const mark = step.state === "done" ? picture("tick") : "";
	const docs = step.docs || [];
	const inside = `${head}<i>${mark}</i>${foot}`;
	if (!docs.length) return `<div class="${classes}">${inside}</div>`;
	return `<button type="button" class="${classes}" data-step="${key}" title="${esc(docs.map((d) => d.name).join(", "))}"
		aria-label="${esc(`${name}: ${docs[0].name}`)}">${inside}</button>`;
}

export const steps_html = (line, named) => STEPS.map((key) => step_html(line, key, named)).join("");

export function on_step(line, key) {
	const step = line.steps[key];
	if (step.action && step.state !== "done") return act(step.action);
	const docs = step.docs || [];
	if (docs.length === 1) return frappe.set_route("Form", docs[0].doctype, docs[0].name);
	if (docs.length) frappe.set_route("List", docs[0].doctype, "List", { name: ["in", docs.map((d) => d.name)] });
}

export const fetch_lines = (doctype, name) => frappe.xcall("mhtheme.buying.purchase", { doctype, name });
