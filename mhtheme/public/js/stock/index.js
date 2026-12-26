// The warehouse: what comes in, what goes out, what moves, and what is where.
import { boot, esc, money, number } from "../core";
import { items } from "../words";
import { __ } from "../text";
import { Reports } from "../flow/reports";
import { add_flow } from "../flow/registry";
import { Count } from "./count";
import { StockHome } from "./home";

const items_of = (frm) => (frm.doc.items || []).filter((r) => r.item_code);
const count_or_quantity = (rows, unit) => {
	const units = new Set(rows.map((r) => r[unit]));
	const total = rows.reduce((sum, r) => sum + flt(r.qty), 0);
	return units.size === 1 && [...units][0] ? `${number(total)} ${esc(__([...units][0]))}` : items(rows.length);
};
const place = (name) => esc(frappe.utils.get_link_title?.("Warehouse", name) || name);

// ---- moving

// Where the goods are taken from and where they end up. Making something does both.
const TAKES = ["Material Issue", "Material Transfer", "Material Transfer for Manufacture", "Send to Subcontractor", "Material Consumption for Manufacture"];
const PUTS = ["Material Receipt", "Material Transfer", "Material Transfer for Manufacture", "Send to Subcontractor"];
const MAKES = ["Manufacture", "Repack", "Disassemble", "Material Transfer for Manufacture", "Material Consumption for Manufacture", "Send to Subcontractor"];

const one_place = (frm, head, field) => {
	const names = [...new Set(items_of(frm).map((r) => r[field]).filter(Boolean))];
	if (!names.length) return frm.doc[head] ? place(frm.doc[head]) : "";
	return place(names[0]) + (names.length > 1 ? ` +${names.length - 1}` : "");
};
const lacking = (frm) => {
	const { rows } = frm.mh_facts || {};
	if (!rows || frm.doc.docstatus !== 0) return 0;
	return items_of(frm).filter((r) => rows[r.name] !== null && rows[r.name] !== undefined && rows[r.name] < need(r) - 0.001).length;
};
const need = (row) => flt(row.qty) * (flt(row.conversion_factor) || 1);

const shelf_facts = {
	key: (frm) => [frm.docname, ...items_of(frm).map((r) => `${r.name}:${r.item_code}:${r.s_warehouse}`)].join("|"),
	async ask(frm) {
		const rows = items_of(frm).filter((r) => r.s_warehouse);
		const asked = rows.map((r) => ({ item_code: r.item_code, warehouse: r.s_warehouse }));
		const found = rows.length ? await frappe.xcall("mhtheme.stock.facts", { rows: JSON.stringify(asked) }) : [];
		return { rows: Object.fromEntries(rows.map((r, i) => [r.name, found[i]])) };
	},
	hints(frm, row) {
		const stock = frm.mh_facts.rows[row.name];
		if (stock === null || stock === undefined) return [];
		const text = stock > 0 ? __("{0} in stock", [number(stock / (flt(row.conversion_factor) || 1))]) : __("Not in stock");
		return [{ field: "qty", text, late: stock < need(row) - 0.001 }];
	},
};

const stock_entry = {
	task: ["stock_entry_type", "from_warehouse", "to_warehouse", "scan_barcode", "items", "outgoing_stock_entry", "work_order"],
	shows: ({ doc }) => (MAKES.includes(doc.purpose) ? ["from_bom", "bom_no", "fg_completed_qty", "get_items"] : doc.purpose === "Material Transfer" ? ["add_to_transit"] : []),
	needs: ({ doc }) => [
		...(TAKES.includes(doc.purpose) && !(doc.items || []).every((r) => r.s_warehouse) ? ["from_warehouse"] : []),
		...(PUTS.includes(doc.purpose) && !(doc.items || []).every((r) => r.t_warehouse) ? ["to_warehouse"] : []),
	],
	total: (frm) => [frm.doc.stock_entry_type ? esc(window.__(frm.doc.stock_entry_type)) : __("Goods"), count_or_quantity(items_of(frm), "uom")],
	rows(frm) {
		const from = one_place(frm, "from_warehouse", "s_warehouse");
		const to = one_place(frm, "to_warehouse", "t_warehouse");
		const value = flt(frm.doc.total_outgoing_value) || flt(frm.doc.total_incoming_value);
		const short = lacking(frm);
		return [
			[__("Items"), number(items_of(frm).length)],
			...(from ? [[__("From", null, "stock"), from]] : []),
			...(to ? [[__("To", null, "stock"), to]] : []),
			...(value ? [[__("Value"), money(value, frappe.get_doc(":Company", frm.doc.company)?.default_currency)]] : []),
			...(short ? [[__("Not enough in stock"), items(short), true]] : []),
		];
	},
	submit: ({ doc }) =>
		({
			"Material Transfer": doc.add_to_transit ? __("Confirm that it left") : __("Confirm the move"),
			"Material Receipt": __("Confirm the receipt", null, "stock"),
			"Material Issue": __("Confirm the issue"),
		}[doc.purpose] || __("Confirm")),
	after: ({ doc }) => (doc.add_to_transit ? __("It stays on the way until someone records its arrival.") : __("The quantities in the stock change right away.")),
	facts: shelf_facts,
	side({ doc }) {
		const on_the_way = doc.docstatus === 1 && doc.add_to_transit && doc.purpose === "Material Transfer" && flt(doc.per_transferred) < 99.99;
		if (!on_the_way || !frappe.model.can_create("Stock Entry")) return [];
		const method = "erpnext.stock.doctype.stock_entry.stock_entry.make_stock_in_entry";
		return [{ label: __("Record the arrival"), run: () => frappe.model.open_mapped_doc({ method, source_name: doc.name }) }];
	},
};

// ---- counting

const gap = (row) => flt(row.qty) - flt(row.current_qty);
const counted = (row) => row.qty !== null && row.qty !== undefined && row.qty !== "";

const stock_reconciliation = {
	task: ["purpose", "set_warehouse", "scan_barcode", "items"],
	total: (frm) => [__("Items that differ"), number(items_of(frm).filter((r) => counted(r) && gap(r)).length)],
	rows(frm) {
		const rows = items_of(frm).filter(counted);
		const less = rows.filter((r) => gap(r) < 0).length;
		const more = rows.filter((r) => gap(r) > 0).length;
		const value = rows.reduce((sum, r) => sum + flt(r.qty) * flt(r.valuation_rate) - flt(r.current_qty) * flt(r.current_valuation_rate), 0);
		const currency = frappe.get_doc(":Company", frm.doc.company)?.default_currency;
		const where = one_place(frm, "set_warehouse", "warehouse");
		return [
			...(where ? [[__("Warehouse"), where]] : []),
			[__("Less than recorded"), number(less), less > 0],
			[__("More than recorded"), number(more)],
			...(Math.abs(value) > 0.004 ? [[__("Change in value"), money(value, currency), value < 0]] : []),
		];
	},
	submit: () => __("Confirm the count"),
	after: () => __("The quantities in the stock become what was counted."),
	facts: {
		key: (frm) => frm.docname,
		ask: async () => ({}),
		hints(frm, row) {
			if (frm.doc.purpose !== "Stock Reconciliation" || !row.item_code || !row.warehouse) return [];
			const left = counted(row) ? gap(row) : 0;
			const text = __("{0} recorded", [number(row.current_qty)]);
			return [{ field: "qty", text: left ? `${text} <bdi>(${left > 0 ? "+" : "−"}${number(Math.abs(left))})</bdi>` : text, late: left < 0 }];
		},
	},
};

add_flow({
	key: "stock",
	module: "Stock",
	api: "mhtheme.stock",
	on: !!boot.stock,
	title: () => __("Stock"),
	steps: ["move"],
	step_name: () => __("Movement"),
	part: (done, of) => __("{0} of {1} moved", [done, of]),
	percent: (n) => __("{0}% moved", [n]),
	views: { "": StockHome, count: Count, reports: Reports },
	starts: { "Stock Reconciliation": "count" },
	doctypes: { "Stock Entry": stock_entry, "Stock Reconciliation": stock_reconciliation },
	reports_title: () => __("Stock reports"),
	reports: () => [
		[
			__("What there is"),
			{
				"Stock Balance": __("How much of each item is there, and what is it worth?"),
				"Stock Projected Qty": __("How much is left after what is promised and coming?"),
				"Warehouse Wise Stock Balance": __("What is each warehouse worth?"),
				"Stock Ledger": __("What happened to an item, movement by movement?"),
			},
		],
		[
			__("What to do"),
			{
				"Itemwise Recommended Reorder Level": __("At what quantity should we order again?"),
				"Item Shortage Report": __("Which items are short?"),
				"Requested Items To Be Transferred": __("What was requested and did not move yet?"),
				"Delayed Item Report": __("Which goods left late?"),
			},
		],
		[
			__("Old and expiring"),
			{
				"Stock Ageing": __("What has been here for too long?"),
				"Batch Item Expiry Status": __("What expires soon?"),
				"Batch-Wise Balance History": __("How much is left of each batch?"),
				"Serial No Ledger": __("Where did a serial number go?"),
			},
		],
		[
			__("Month by month"),
			{
				"Stock Analytics": __("How does the stock change over time?"),
				"Total Stock Summary": __("How much is there in total?"),
				"Stock and Account Value Comparison": __("Does the stock match the accounts?"),
			},
		],
	],
});
