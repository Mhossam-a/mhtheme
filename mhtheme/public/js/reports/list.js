import { __ } from "../text";
import { better } from "../terms";
import { NUMBERS, blank, body_rows, cell_text, on_screen } from "./columns";

const NAMES = ["party_name", "customer_name", "supplier_name", "employee_name", "item_name", "project_name", "party", "customer", "supplier", "employee", "item_code", "item", "account", "section"];
const AMOUNTS = ["outstanding", "outstanding_amount", "pending_amount", "grand_total", "base_grand_total", "gross_profit", "net_pay", "balance", "closing_debit", "bal_qty", "projected_qty", "qty_after_transaction", "amount", "net_total"];
const PAGE = 40;

// On a phone a table of twenty columns is a keyhole. The same rows as a list: a name, the number that
// matters, and everything else one tap away. The cells are written by the columns of the table.
export class RowList {
	constructor(report) {
		this.report = report;
		this.columns = on_screen(report);
		this.rows = body_rows(report);
		this.shown = PAGE;
		this.choose();
		this.$el = $(`<div class="mh-rows">${this.rows.length > 8 ? `<input type="search" class="form-control" placeholder="${__("Search in these rows")}" aria-label="${__("Search in these rows")}">` : ""}<ul></ul></div>`);
		this.$el
			.on("input", "input", (e) => {
				this.word = e.target.value.trim().toLowerCase();
				this.shown = PAGE;
				this.draw();
			})
			.on("click", "[data-more]", () => {
				this.shown += PAGE;
				this.draw();
			})
			.on("click", "li > button[aria-expanded]", (e) => this.toggle($(e.currentTarget)));
		this.draw();
	}

	choose() {
		const by_name = (names) => names.map((name) => this.columns.find((c) => c.fieldname === name)).find(Boolean);
		const text = this.columns.filter((c) => !NUMBERS.includes(c.fieldtype));
		const numbers = this.columns.filter((c) => NUMBERS.includes(c.fieldtype));
		// In a tree the first column is what the levels are about.
		this.title = (this.report.tree_report && this.columns[0]) || by_name(NAMES) || text.find((c) => !["Date", "Datetime"].includes(c.fieldtype)) || this.columns[0];
		this.amount = by_name(AMOUNTS) || numbers.filter((c) => c.fieldtype === "Currency").pop() || numbers.pop();
		// In a ledger an amount stands on one of two sides, and the side is half of the answer.
		const pairs = [["closing_debit", "closing_credit"], ["debit", "credit"]].map((names) => names.map((name) => this.columns.find((c) => c.fieldname === name)));
		this.sides = pairs.find((sides) => sides.every(Boolean));
		if (this.sides && !this.report.tree_report) this.title = by_name(["account"]) || this.title;
		const second = [
			this.columns.find((c) => ["Date", "Datetime"].includes(c.fieldtype)),
			this.columns.find((c) => c !== this.title && /(_no|status|warehouse|sales_order|purchase_order|sales_invoice)$/.test(c.fieldname)),
		];
		this.second = second.filter((c) => c && c !== this.title);
	}

	cell(column, row, at) {
		return column.format(row[column.fieldname], [{ content: "", meta: { rowIndex: at } }], { ...column, colIndex: 2 }, row) ?? "";
	}

	amount_of(row, at) {
		if (this.sides) {
			const [debit, credit] = this.sides.map((c) => flt(row[c.fieldname]));
			if (debit && credit) return `${cell_text(this.cell(this.sides[0], row, at))} / ${cell_text(this.cell(this.sides[1], row, at))}`;
			return debit || credit ? `${credit ? __("Credit") : __("Debit")} ${cell_text(this.cell(this.sides[credit ? 1 : 0], row, at))}` : "";
		}
		return this.amount && !blank(row[this.amount.fieldname]) ? cell_text(this.cell(this.amount, row, at)) : "";
	}

	matching() {
		if (!this.word) return this.rows;
		return this.rows.filter((row) => this.columns.some((c) => String(row[c.fieldname] ?? "").toLowerCase().includes(this.word)));
	}

	draw() {
		const rows = this.matching().filter((row) => this.columns.some((c) => !blank(row[c.fieldname])));
		this.on_page = rows.slice(0, this.shown);
		const items = this.on_page.map((row, at) => {
			const deep = Math.min(cint(row.indent), 4);
			const second = this.second.map((c) => cell_text(this.cell(c, row, at))).filter(Boolean);
			const title = cell_text(this.cell(this.title, row, at)) || second.shift() || "–";
			const amount = this.amount_of(row, at);
			const strong = this.report.tree_report && (row.is_group || row.bold || (deep === 0 && this.rows[this.rows.indexOf(row) + 1]?.indent > 0));
			return `<li style="--deep: ${deep}" class="${strong ? "is-group" : ""}"><button type="button" aria-expanded="false" data-at="${at}">
				<b>${frappe.utils.escape_html(better(title))}</b><strong>${frappe.utils.escape_html(amount)}</strong>${second.length ? `<small>${frappe.utils.escape_html(second.join(frappe.utils.is_rtl() ? "، " : ", "))}</small>` : ""}</button></li>`;
		});
		if (!items.length) items.push(`<li class="is-none">${__("No row has this word.")}</li>`);
		const left = rows.length - this.on_page.length;
		if (left > 0) items.push(`<li><button type="button" data-more class="mh-link">${__("Show more ({0} left)", [left])}</button></li>`);
		this.$el.find("ul").html(items.join(""));
	}

	toggle($button) {
		const open = $button.attr("aria-expanded") === "true";
		$button.attr("aria-expanded", !open).siblings("dl").remove();
		if (open) return;
		const at = cint($button.data("at"));
		const row = this.on_page[at];
		const lines = this.columns
			.filter((c) => !blank(row[c.fieldname]) && !(NUMBERS.includes(c.fieldtype) && !flt(row[c.fieldname])))
			.map((c) => `<div><dt>${frappe.utils.escape_html(c.name)}</dt><dd>${this.cell(c, row, at)}</dd></div>`);
		$button.after(`<dl>${lines.join("")}</dl>`);
	}
}
