import { better } from "../terms";
import { esc, money } from "../core";
import { body_rows } from "./columns";

// The columns whose total answers a question, the most useful first. A total of rates or of running
// balances means nothing, so a column that is not here is never put above the table.
const WORTH = [
	["outstanding", "outstanding_amount", "pending_amount", "amount_to_bill"],
	["invoiced", "grand_total", "base_grand_total", "selling_amount", "net_pay"],
	["paid", "paid_amount", "billed_amount", "buying_amount", "total_deduction"],
	["credit_note", "tax_total", "total_tax", "gross_profit", "gross_pay"],
	["amount", "net_total", "base_net_total", "delivered_amount", "received_amount"],
	["debit"],
	["credit"],
];

// Totals that the report itself worked out: its last row, or the lines at the end of a ledger.
export function draw_totals(report) {
	if (report.$summary.is(":visible") && report.$summary.children().length) return;
	const row = total_row(report);
	if (!row) return;
	const first = body_rows(report)[0] || {};
	const found = [];
	for (const names of WORTH) {
		const column = report.columns.find((c) => names.includes(c.fieldname) && c.fieldtype === "Currency" && !c.hidden);
		if (!column || !flt(row[column.fieldname])) continue;
		const currency = single(report, column, row, first);
		// A sum over several currencies is not an amount.
		if (currency === null) return;
		found.push([better(strip_html(column.name || column.label), "Currency").replace(/\s*\([A-Z]{3}\)$/, ""), money(flt(row[column.fieldname]), currency)]);
		if (found.length === 4) break;
	}
	if (!found.length) return;
	$(`<dl class="mh-rep-totals">${found.map(([name, amount]) => `<div><dt>${esc(name)}</dt><dd>${esc(amount)}</dd></div>`).join("")}</dl>`).insertBefore(report.$chart);
}

function total_row(report) {
	const last = report.data[report.data.length - 1];
	if (report.raw_data.add_total_row) return last;
	if (report.report_name === "General Ledger") {
		const lines = report.data.filter((row) => !row.gl_entry && /^'.*'$/.test(row.account || ""));
		// One opening, one total and one closing. A ledger grouped by account has these for every group.
		return lines.length === 3 ? lines[1] : null;
	}
	return report.tree_report && last && ["Total", window.__("Total")].includes(last[report.columns[0].fieldname]) ? last : null;
}

function single(report, column, row, first) {
	const found = new Set(body_rows(report).filter((r) => flt(r[column.fieldname])).map((r) => frappe.meta.get_field_currency(column, r) || ""));
	if (found.size > 1) return null;
	return [...found][0] || frappe.meta.get_field_currency(column, { ...first, ...row }) || frappe.boot.sysdefaults.currency;
}
