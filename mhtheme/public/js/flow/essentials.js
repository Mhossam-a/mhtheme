// What every document says about itself first: its date, and where it belongs in the accounts. ERPNext keeps
// some of these closed or on another tab. Here they stand together at the top. They stay the same fields:
// only their place on the screen changes.
import { boot } from "../core";

const DATES = ["posting_date", "transaction_date", "set_posting_time", "posting_time", "report_date", "opening_date"];
// These only say something once they are used.
const USED = ["is_return", "is_debit_note", "is_pos", "multi_currency", "additional_discount_percentage", "discount_amount", "reversal_of"];

// Frappe puts these above the fields of the document.
const NOT_ITS_OWN = ["__newname", "workflow_state"];

const dimensions = (frm) =>
	[...(boot.dimensions || []), ...(boot.dimensions?.length ? ["branch"] : [])].filter((name, i, all) => {
		const df = frm.fields_dict[name]?.df;
		// A payroll and an employee have a branch of their own, which is not one of the accounts.
		return df && all.indexOf(name) === i && (["cost_center", "project"].includes(name) || df.is_custom_field);
	});

export function is_essential(frm, name) {
	const { doc } = frm;
	// The time only matters to who changes it.
	if (name === "posting_time") return !!doc.set_posting_time;
	if (DATES.includes(name) || dimensions(frm).includes(name)) return true;
	if (USED.includes(name)) return !!(typeof doc[name] === "string" ? doc[name] : flt(doc[name]));
	const own = frappe.get_doc(":Company", doc.company)?.default_currency;
	return ["currency", "conversion_rate"].includes(name) && !!own && !!doc.currency && doc.currency !== own;
}

// Beside the first fields of the document, unless they are there already.
export function gather(frm, $scope) {
	const first = [...($scope[0]?.querySelectorAll(".form-section .section-body") || [])].find((body) =>
		[...body.querySelectorAll(".frappe-control[data-fieldname]:not(.hide-control)")].some((el) => !NOT_ITS_OWN.includes(el.dataset.fieldname)));
	if (!first) return;
	// A document without tabs gets the same even rows for what stands at its top.
	if (!first.closest(".tab-pane")) for (const body of $scope[0].querySelectorAll(".form-section > .section-body")) if (body.querySelector(":scope > .form-column")) body.classList.add("mh-even");
	for (const name of [...DATES, ...dimensions(frm)]) {
		const field = frm.fields_dict[name];
		if (!field?.$wrapper || field.mh_place) continue;
		const date = name === "set_posting_time" && frm.fields_dict.posting_date?.$wrapper;
		if (!date && first.contains(field.$wrapper[0])) continue;
		const grid = getComputedStyle(first).display === "grid";
		const target = grid ? first : [...first.querySelectorAll(".form-column form")].pop() || first;
		field.mh_place = $('<span class="mh-place" hidden></span>').insertBefore(field.$wrapper);
		// Under the date that it opens.
		if (date) {
			date.append(field.$wrapper);
			continue;
		}
		// The date of the document stands before the dates that follow from it, such as when it is due.
		const later = DATES.includes(name) && first.querySelector('.frappe-control[data-fieldtype="Date"]:not(.hide-control, .mh-folded)');
		if (later && !DATES.includes(later.dataset.fieldname)) field.$wrapper.insertBefore(later);
		else $(target).append(field.$wrapper);
	}
}

// The rows of the first page have as many fields as the width allows. When that leaves one field alone in the
// last row at the top of the document, fewer in a row fill it better. The sections under it keep the same columns.
const LEAST = 250;
const NARROW = 180;
const GAP = 30;
const rows = new ResizeObserver((entries) => entries.forEach((e) => even(e.target)));
const watched = new WeakSet();
export function even(body) {
	const page = body?.closest(".tab-pane, .form-page");
	if (!body?.offsetWidth || !page) return;
	const most = Math.floor((body.clientWidth + GAP) / (LEAST + GAP));
	const count = [...body.querySelectorAll(".frappe-control[data-fieldname]")].filter((el) => el.offsetWidth && !el.parentElement.closest(".frappe-control") && el.dataset.fieldtype !== "Check").length;
	const holes = (n) => (n - (count % n)) % n;
	let best = most;
	// One more in a row, when they stay wide enough, or else one or two less.
	const more = (body.clientWidth + GAP) / (most + 1) - GAP >= NARROW ? [most + 1] : [];
	if (count > most && count % most === 1) for (const n of [...more, most - 1, most - 2]) if ((n > 2 || (n === 2 && count === 4)) && holes(n) < holes(best)) best = n;
	page.style.setProperty("--mh-least", best > most ? "0px" : "");
	if (most > 1) page.style.setProperty("--mh-cols", best);
	else page.style.removeProperty("--mh-cols");
}
export function even_rows($scope) {
	const body = [...($scope[0]?.querySelectorAll(".form-section .section-body") || [])].find((el) => el.offsetWidth && getComputedStyle(el).display === "grid");
	if (!body) return;
	even(body);
	if (!watched.has(body)) watched.add(body), rows.observe(body);
}
