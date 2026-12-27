import { __ } from "../text";
import { better } from "../terms";

export const NUMBERS = ["Currency", "Float", "Int", "Percent"];
const SAMPLE = 200;

export const blank = (value) => value === null || value === undefined || value === "";
export const cell_text = (html) => strip_html(String(html ?? "")).replace(/&nbsp;/g, " ").trim();

// The rows without the total that ERPNext adds as the last one.
export const body_rows = (report) => (report.raw_data?.add_total_row ? report.data.slice(0, -1) : report.data);

let pen;
function width_of(text, bold) {
	pen ||= document.createElement("canvas").getContext("2d");
	pen.font = `${bold ? 600 : 400} 14px ${getComputedStyle(document.body).fontFamily}`;
	return pen.measureText(text).width;
}

// When every amount of a column is in one currency, the head of the column says it once.
function one_currency(column, rows) {
	if (column.fieldtype !== "Currency") return;
	const found = new Set();
	for (const row of rows) {
		if (blank(row[column.fieldname])) continue;
		found.add(frappe.meta.get_field_currency(column, row) || "");
		if (found.size > 1) return;
	}
	return [...found][0];
}

// Columns for the screen. They are copies, because ERPNext prints and exports from its own.
export function on_screen(report) {
	const rows = body_rows(report);
	const sample = rows.slice(0, SAMPLE);
	const saved_widths = report.report_doc?.report_type === "Custom Report";
	const shown = report.columns.filter((column) => !column.hidden);
	const filled = (column) => rows.some((row) => !blank(row[column.fieldname]) && !(shown.length >= 10 && !report.tree_report && NUMBERS.includes(column.fieldtype) && !flt(row[column.fieldname])));
	const again = repeated(shown, sample);
	const empty = report.mh_all ? [] : shown.filter((column) => again.includes(column) || !filled(column));
	// A report where nothing is filled is shown as it came.
	const hidden = empty.length < shown.length - 1 ? empty : [];
	report.mh_hidden = hidden;

	const columns = shown.filter((column) => !hidden.includes(column)).map((column, at) => dress(report, column, at, sample, saved_widths));
	if (!saved_widths) spread(columns, report.$report[0].clientWidth || report.page.main[0].clientWidth - 40);
	return columns;
}

// ERPNext adds a column with the name of a customer or an item. Where the column before it already shows
// that name, the second one only takes room.
function repeated(columns, sample) {
	return columns.filter((column) => {
		const base = /^(.+)_name$/.exec(column.fieldname || "")?.[1];
		const first = base && columns.find((c) => [base, `${base}_code`, "party"].includes(c.fieldname));
		if (!first || !sample.length) return false;
		return sample.every((row, i) => {
			if (blank(row[column.fieldname])) return true;
			const text = cell_text(first.format(row[first.fieldname], [{ content: "", meta: { rowIndex: i } }], { ...first, colIndex: 2 }, row));
			return text.includes(String(row[column.fieldname]));
		});
	});
}

function dress(report, column, at, sample, saved_widths) {
	const numeric = NUMBERS.includes(column.fieldtype);
	const currency = one_currency(column, sample);
	const symbol = currency && get_currency_symbol(currency);
	const copy = { ...column };
	const base = column.format;
	const plain_status = /status/.test(column.fieldname || "") && ["Data", "Select", undefined].includes(column.fieldtype);

	copy.format = (value, row, cell, data, filter) => {
		if (numeric && value === 0) return `<div class="mh-nil" style="text-align: right" aria-label="0">–</div>`;
		let html = base(value, row, cell, data, filter);
		if (symbol && typeof html === "string") html = without(html, symbol);
		if (typeof value === "string" && typeof html === "string") {
			// ERPNext marks its own lines, such as the opening balance, with quotes.
			if (/^'.*'$/.test(value)) return `<b>${frappe.utils.escape_html(better(value.slice(1, -1)))}</b>`;
			if (better(value) !== value) html = reword(html, value, better(value));
			if (plain_status && !/</.test(html)) html = window.__(value);
		}
		return html;
	};

	const name = better(strip_html(column.name || column.label || ""), column.fieldtype || "Data");
	copy.mh_name = name;
	const says_it = !symbol || name.includes(symbol) || name.includes(`(${currency})`);
	copy.name = says_it ? name : `${name} (${symbol})`;
	// The table puts every head on the left. In Arabic the words below it start on the right.
	if (numeric || document.documentElement.dir === "rtl") copy.align = "right";
	// On a phone columns that stay would leave no room for the others.
	if (window.innerWidth < 768) copy.sticky = false;
	else if (at === 0 && !report.columns.some((c) => c.sticky)) copy.sticky = true;

	if (!saved_widths) {
		let widest = 0;
		for (const [i, row] of sample.entries()) {
			let text = "";
			try {
				text = cell_text(copy.format(row[column.fieldname], [{ content: "", meta: { rowIndex: i } }], { ...copy, colIndex: at + 1 }, row));
			} catch {
				text = String(row[column.fieldname] ?? "");
			}
			widest = Math.max(widest, width_of(text, true) + (at === 0 ? (row.indent || 0) * 21 + (report.tree_report ? 24 : 0) : 0));
		}
		const head = width_of(copy.name, true) + 34;
		copy.width = Math.ceil(Math.min(Math.max(widest + 32, Math.min(head, 170), 64), numeric ? 260 : at === 0 ? 380 : 280));
	}
	return copy;
}

// Only what is read changes, never an address or an action inside the markup.
const reword = (html, from, to) => (html === from ? to : html.split(/(<[^>]*>)/).map((part) => (part.trim() === from ? part.replace(from, () => to) : part)).join(""));

const without = (html, symbol) => html.replace(new RegExp(`\\s*(?:&nbsp;)?${symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(?:&nbsp;)?`), "");

// A narrow table shares what is left between its columns, but not so much that a name is far from its number.
function spread(columns, room) {
	const used = columns.reduce((sum, column) => sum + column.width, 0) + 60;
	const factor = Math.min(room / used, 1.7);
	if (factor > 1) for (const column of columns) column.width = Math.floor(column.width * factor);
}
