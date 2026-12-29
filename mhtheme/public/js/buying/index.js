// Buying: from the request to the payment. How it works on the screen is in flow/.
import { boot, esc, money, number } from "../core";
import { late_purchases, short_date } from "../words";
import { __ } from "../text";
import { Board } from "../flow/board";
import { Goods } from "../flow/goods";
import { Reports } from "../flow/reports";
import { money_out } from "../flow/payment";
import { act } from "../flow/actions";
import { add_flow } from "../flow/registry";
import { Compare } from "./compare";

const item_facts = (key_field) => ({
	key: (frm) => rows_with(frm, key_field).length && [frm.doc.company, ...rows_with(frm, key_field).map((r) => r[key_field])].join("|"),
	ask: (frm) =>
		frappe.xcall("mhtheme.buying.facts", { doctype: frm.doctype, company: frm.doc.company, rows: JSON.stringify(rows_with(frm, key_field).map((r) => ({ [key_field]: r[key_field] }))) }),
});
const rows_with = (frm, field) => (frm.doc.items || []).filter((r) => r[field]);

const last_price = {
	...item_facts("item_code"),
	hints(frm, row) {
		const fact = frm.mh_facts[row.item_code];
		if (!fact) return [];
		const last = (fact.price * (flt(row.conversion_factor) || 1)) / (flt(frm.doc.conversion_rate) || 1);
		const same = Math.abs(flt(row.rate) - last) < 0.005 * Math.max(last, 1);
		return [{
			field: "rate",
			text: same ? __("Same as last price") : __("Last price {0}", [money(last, frm.doc.currency)]),
			title: `${fact.supplier}, ${short_date(fact.date)}`,
			late: flt(row.rate) > last && !same,
		}];
	},
};
const ordered = {
	...item_facts("purchase_order_item"),
	hints(frm, row) {
		const fact = frm.mh_facts[row.purchase_order_item];
		if (!fact) return [];
		const text = fact.received
			? __("{0} ordered, {1} came before", [number(fact.ordered), number(fact.received)])
			: __("{0} ordered", [number(fact.ordered)]);
		return [{ field: "qty", text }];
	},
};

// A request can also ask for goods that are in another warehouse, and nobody has to sell us those.
const moves = (doc) => ["Material Transfer", "Material Issue"].includes(doc.material_request_type);

add_flow({
	key: "buy",
	party_type: "Supplier",
	payment: money_out,
	module: "Buying",
	api: "mhtheme.buying",
	lines: "mhtheme.buying.purchase",
	on: !!boot.buying,
	title: () => __("Buying"),
	steps: ["request", "quote", "order", "receipt", "bill", "pay"],
	step_name: (step) =>
		({ request: __("Request"), quote: __("Quotation"), order: __("Order"), receipt: __("Receipt"), bill: __("Bill"), pay: __("Payment") }[step]),
	part: (done, of) => __("{0} of {1} in", [done, of]),
	percent: (n) => __("{0}% in", [n]),
	path_label: () => __("Steps of this purchase"),
	finished: () => __("This purchase is finished. Nothing is left to do."),
	views: { "": Board, receive: Goods, compare: Compare, reports: Reports },

	doctypes: {
		"Material Request": {
			step: "request",
			task: ["material_request_type", "customer", "schedule_date", "set_warehouse", "set_from_warehouse", "items"],
			submit: () => __("Submit the request"),
			after: ({ doc }) => (moves(doc) ? __("The goods then wait to be moved in Stock.") : __("Then you can ask suppliers for a price.")),
			side: ({ doc }) =>
				moves(doc) && doc.docstatus === 1 && doc.status !== "Stopped" && flt(doc.per_ordered) < 99.99 && frappe.model.can_create("Stock Entry")
					? [{ label: __("Record the move"), run: () => act({ kind: "move", method: "erpnext.stock.doctype.material_request.material_request.make_stock_entry", source: doc.name }) }]
					: [],
		},
		"Request for Quotation": {
			step: "quote",
			task: ["subject", "schedule_date", "suppliers", "items", "message_for_supplier", "send_attached_files"],
			submit: () => __("Submit the question"),
			after: () => __("Then you can email it to the suppliers and enter their prices."),
		},
		"Supplier Quotation": {
			step: "quote",
			money: true,
			task: ["supplier", "quotation_number", "valid_till", "items", "taxes_and_charges", "taxes"],
			submit: () => __("Submit the quotation"),
			after: () => __("Then it can be compared with the other quotations."),
			facts: last_price,
		},
		"Purchase Order": {
			step: "order",
			money: true,
			task: ["supplier", "schedule_date", "set_warehouse", "items", "taxes_and_charges", "taxes"],
			submit: () => __("Submit the order"),
			after: () => __("The order then waits for the goods."),
			facts: last_price,
		},
		"Purchase Receipt": {
			step: "receipt",
			money: true,
			task: ["supplier", "supplier_delivery_note", "set_warehouse", "scan_barcode", "items"],
			submit: () => __("Confirm the receipt"),
			after: () => __("The quantities go into stock."),
			facts: ordered,
		},
		"Purchase Invoice": {
			step: "bill",
			money: true,
			moved_by: "purchase_receipt",
			task: ["supplier", "bill_no", "bill_date", "due_date", "items", "taxes_and_charges", "taxes"],
			submit: () => __("Submit the bill"),
			after: ({ doc }) => (doc.update_stock ? __("The quantities go into stock, and the amount is then owed to the supplier.") : __("The amount is then owed to the supplier.")),
		},
	},
	// The field of a new document's items that names the document it came from.
	sources: [
		["purchase_order", "Purchase Order"],
		["purchase_receipt", "Purchase Receipt"],
		["material_request", "Material Request"],
		["request_for_quotation", "Request for Quotation"],
	],

	board: {
		words: {
			none: () => __("No open purchases"),
			late: late_purchases,
			on_time: () => __("Purchases are on time"),
			hint: () => __("Each line is one purchase, from the request to the payment. The button on it is the next step."),
			empty_hint: () => __("A purchase shows here from its first document until it is paid."),
			where: () => __("If you know the supplier and the price, start with an order. If you are still looking, start with a request."),
			find: () => __("Find a supplier, item or number"),
			who_and_items: () => __("Supplier and items"),
			nobody: () => __("No supplier yet"),
			no_match: () => __("No purchase matches."),
		},
		start: () => ({ "Purchase Receipt": __("Receive goods"), "Material Request": __("New request"), "Purchase Order": __("New order") }),
		start_empty: () => ({ "Purchase Order": __("New order"), "Material Request": __("New request") }),
		side: prices,
		go: (item) => frappe.set_route("Form", "Item", item),
	},
	starts: { "Purchase Receipt": "receive" },
	goods: {
		step: "receipt",
		doctype: "Purchase Receipt",
		order: "Purchase Order",
		name: () => __("Receive goods"),
		title: () => __("When goods arrive"),
		words: {
			which: () => __("Which order do these goods belong to?"),
			none: () => __("No order is waiting for goods"),
			none_hint: () => __("Create the order first, or record goods that came without one."),
			find: () => __("Supplier, item or order number"),
			blank: () => __("Goods without an order"),
		},
	},

	reports_title: () => __("Buying reports"),
	reports: () => [
		[
			__("Open work"),
			{
				"Purchase Order Analysis": __("What has not arrived or been billed yet?"),
				"Requested Items to Order and Receive": __("What was requested and not ordered?"),
				"Procurement Tracker": __("Where is each request now?"),
				"Items To Be Requested": __("What is running out and needs a request?"),
			},
		],
		[
			__("Prices and suppliers"),
			{
				"Item-wise Purchase History": __("What did we pay for an item before?"),
				"Supplier Quotation Comparison": __("What did each supplier offer?"),
				"Purchase Analytics": __("How much do we buy from each supplier?"),
			},
		],
		[
			__("Bills and payments"),
			{
				"Accounts Payable": __("What do we owe, and since when?"),
				"Supplier Ledger Summary": __("What is the balance of each supplier?"),
				"Purchase Register": __("Which bills came in this period?"),
			},
		],
		[
			__("Month by month"),
			{
				"Purchase Order Trends": __("How do orders change over time?"),
				"Purchase Receipt Trends": __("How do receipts change over time?"),
				"Purchase Invoice Trends": __("How do bills change over time?"),
				"Item Wise Consumption": __("How much of each item do we use?"),
			},
		],
	],
});

function prices({ prices }) {
	const rows = prices.map((p) => {
		const up = p.change > 0;
		const change = Math.abs(p.change) < 10 ? Math.abs(p.change).toFixed(1).replace(/\.0$/, "") : Math.round(Math.abs(p.change));
		return `<li><button type="button" data-go="${esc(p.item)}">${esc(p.label)}</button>
			<span>${__("was {0}", [money(p.before, p.currency)])}</span>
			<b class="${up ? "is-late" : ""}">${money(p.now, p.currency)}<small>${up ? __("up {0}%", [change]) : __("down {0}%", [change])}</small></b></li>`;
	});
	return `<section><h2>${__("Prices that changed since the last order")}</h2>${
		rows.length ? `<ul class="mh-prices">${rows.join("")}</ul>` : `<p class="mh-dim">${__("No item changed its price between its last two orders.")}</p>`
	}</section>`;
}
