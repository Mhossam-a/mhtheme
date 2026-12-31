// One meaning for each colour of a status, on every list, document and quick look. ERPNext uses red for a
// draft, for a cancelled document and for what is overdue, and says nothing about an entry of the books but its type.
//
//   grey    a draft                     pink   cancelled
//   green   confirmed, or done          red    late, refused or failed
//   blue    being worked on             gray   closed, expired or switched off
//   yellow  partly done                 orange waits for somebody
//
// These are the names ERPNext gives its colours. How each one looks is in css/_status.scss, and none is green.
import { esc } from "./core";

const SAME = { darkgrey: "gray", amber: "orange", "light-blue": "blue", cyan: "blue", purple: "blue", violet: "blue", black: "gray" };

// The same word has different colours in ERPNext, from one kind of document to the next.
const OF_WORD = {
	Submitted: "green", Enabled: "green", Active: "green",
	Open: "orange", Unpaid: "orange", "Not Started": "orange", Pending: "orange",
	"In Process": "blue", "In Progress": "blue", "Work In Progress": "blue", Working: "blue", Running: "blue",
};

// Open work is on its way. Open means that somebody has to answer only where there is a question.
const WORK = new Set(["Task", "Project", "ToDo", "Event", "Job Card", "Job Opening"]);

export function setup_status() {
	const { get_indicator } = frappe;
	frappe.get_indicator = function (doc, doctype, ...args) {
		const found = get_indicator.call(this, doc, doctype, ...args);
		return found ? meaning(found, doc, doctype || doc.doctype) : found;
	};
}

function meaning([label, color, filter = "", ...rest], doc, doctype) {
	const [field, , value] = filter.split(",");
	const is = (color, text = label, by = filter) => [text, color, by, ...rest];
	if (doc.__unsaved) return is("orange");
	const approval = frappe.workflow.get_state_fieldname(doctype);
	if (approval && field === approval) return is(of_approval(doc, doctype, value, color));
	if (doc.docstatus === 2 || value === "Cancelled") return is("pink");
	if ((field === "docstatus" && value === "0") || value === "Draft" || (!doc.docstatus && label === window.__("Draft", null, doctype))) return is("grey");
	if (field === "disabled" && value === "0") return is("green");
	if (field === "enabled" && value === "1") return is("green");
	if (field === "docstatus" && value === "1") return is("green");
	// The type of an entry is not its status. The list says it under the name.
	if (doctype === "Journal Entry" && field === "voucher_type") return is("green", window.__("Submitted", null, doctype), "docstatus,=,1");
	// Closed by hand, with something left open.
	if (value === "Closed" && doc.docstatus === 1) return is("gray");
	if (/^\d+%$/.test(label)) return is("blue");
	if (value === "Open" && WORK.has(doctype)) return is("blue");
	if (OF_WORD[value]) return is(OF_WORD[value]);
	return is(SAME[color] || (color === "grey" ? "gray" : color || "gray"));
}

// The site gives each state of an approval a style, and many sites leave it empty. The state then says it
// itself: what it does to the document first, and after that its name.
const REFUSED = /reject|refus|declin|denied|مرفوض|رفض/i;
const AGREED = /approved|accepted|معتمد|تم الاعتماد|موافق عليه|تمت الموافقة/i;
function of_approval(doc, doctype, state, color) {
	if (doc.docstatus === 2) return "pink";
	if (REFUSED.test(state)) return "red";
	if (doc.docstatus === 1) return color === "red" || color === "orange" ? color : "green";
	const states = frappe.workflow.workflows[doctype]?.states || [];
	if (state === states[0]?.state) return "grey";
	if (color && color !== "gray") return SAME[color] || color;
	return AGREED.test(state) ? "green" : "orange";
}

export function status_pill(doc, doctype, approval) {
	const found = frappe.get_indicator(doc, doctype, approval);
	return found ? pill(found[0], found[1]) : "";
}

export const pill = (label, color) => `<span class="es-badge mh-status" data-theme="${esc(color)}"><span class="es-badge__label">${esc(label)}</span></span>`;
