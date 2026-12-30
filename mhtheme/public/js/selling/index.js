// Selling: from the quotation to the money. How it works on the screen is in flow/.
import { boot, esc, money, number } from "../core";
import { late_by, late_sales, short_date } from "../words";
import { __ } from "../text";
import { make_link, may_link } from "../customer_link";
import { Board } from "../flow/board";
import { Goods } from "../flow/goods";
import { Reports } from "../flow/reports";
import { money_in } from "../flow/payment";
import { price_hint } from "../flow/past";
import { add_flow } from "../flow/registry";

const party_of = (frm) => (frm.doctype === "Quotation" ? frm.doc.quotation_to === "Customer" && frm.doc.party_name : frm.doc.customer) || null;

// Under the quantity: what is on the shelf, or what the order says. Under the rate: what they paid before.
const facts = {
	key: (frm) => [frm.docname, party_of(frm), frm.doc.company, ...items_of(frm).map((r) => `${r.name}:${r.item_code}:${r.warehouse}`)].join("|"),
	async ask(frm) {
		const party = party_of(frm);
		const rows = items_of(frm);
		const asked = rows.map((r) => ({ item_code: r.item_code, warehouse: r.warehouse, so_detail: r.so_detail }));
		const [found, customer] = await Promise.all([
			rows.length ? frappe.xcall("mhtheme.selling.facts", { doctype: frm.doctype, rows: JSON.stringify(asked), party, company: frm.doc.company }) : [],
			party ? frappe.xcall("mhtheme.selling.customer", { name: party, company: frm.doc.company }).catch(() => null) : null,
		]);
		return { rows: Object.fromEntries(rows.map((r, i) => [r.name, found[i]])), customer };
	},
	hints(frm, row) {
		const fact = frm.mh_facts.rows[row.name];
		if (!fact) return [];
		const out = [];
		const need = flt(row.qty) * (flt(row.conversion_factor) || 1);
		// An invoice for goods that left before says nothing about the shelf.
		const invoice = frm.doctype === "Sales Invoice";
		if (!(invoice && row.delivery_note) && fact.stock !== null && fact.stock !== undefined) {
			const text = fact.stock > 0 ? __("{0} in stock", [number(fact.stock / (flt(row.conversion_factor) || 1))]) : __("Not in stock");
			// It only stands in the way where this document takes the goods out.
			const leaves = !fact.free && (!invoice || frm.doc.update_stock);
			out.push({ field: "qty", text, late: leaves && fact.stock < need - 0.001, past: true });
			if (fact.elsewhere > 0) out.push({ field: "warehouse", text: __("Elsewhere: {0}", [number(fact.elsewhere / (flt(row.conversion_factor) || 1))]), past: true });
		}
		if (fact.moved) out.push({ field: "qty", text: __("{0} of {1} left before", [number(fact.moved), number(fact.ordered)]) });
		const price = price_hint(frm, row, fact);
		if (price) out.push(price);
		return out;
	},
};
const items_of = (frm) => (frm.doc.items || []).filter((r) => r.item_code);

// What the customer already owes, before more is promised to them.
function balance(frm) {
	const c = frm.doc.docstatus === 0 && frm.mh_facts?.customer;
	if (!c || !c.seen) return [];
	const rows = [];
	if (c.owes) rows.push([__("Customer owes"), money(c.owes, c.currency), c.late > 0]);
	if (c.late) rows.push([__("Oldest one"), late_by(c.late), true]);
	if (c.limit) {
		const left = c.limit - c.owes;
		rows.push([__("Credit left"), money(Math.max(left, 0), c.currency), left < flt(frm.doc.base_grand_total)]);
	}
	return rows;
}

const email = (frm) =>
	frm.doc.docstatus === 1 && frappe.model.can_email(null, frm) ? [{ label: __("Email it to the customer"), run: () => frm.email_doc() }] : [];

add_flow({
	key: "sell",
	party_type: "Customer",
	payment: money_in,
	module: "Selling",
	api: "mhtheme.selling",
	lines: "mhtheme.selling.sale",
	on: !!boot.selling,
	title: () => __("Selling"),
	steps: ["quote", "order", "delivery", "invoice", "pay"],
	step_name: (step) =>
		({ quote: __("Quotation"), order: __("Order", null, "sell"), delivery: __("Delivery"), invoice: __("Invoice"), pay: __("Collection") }[step]),
	part: (done, of) => __("{0} of {1} sent", [done, of]),
	percent: (n) => __("{0}% sent", [n]),
	path_label: () => __("Steps of this sale"),
	finished: () => __("This sale is finished. Nothing is left to do."),
	views: { "": Board, deliver: Goods, reports: Reports },

	doctypes: {
		Quotation: {
			step: "quote",
			money: true,
			task: ["quotation_to", "party_name", "valid_till", "items", "taxes_and_charges", "taxes"],
			submit: () => __("Submit the quotation"),
			after: () => __("Then you can send it to the customer."),
			facts,
			more: balance,
			side: email,
		},
		"Sales Order": {
			step: "order",
			money: true,
			// ERPNext asks for it on every row, and one date above fills them all.
			needs: ({ doc }) => (doc.order_type === "Sales" && !doc.skip_delivery_note && (doc.items || []).some((r) => !r.delivery_date) ? ["delivery_date"] : []),
			task: ["customer", "delivery_date", "po_no", "set_warehouse", "items", "taxes_and_charges", "taxes"],
			submit: () => __("Submit the order", null, "sell"),
			after: () => __("The order then waits to be delivered."),
			facts,
			more: balance,
			side: (frm) => (may_link(frm) ? [{ label: __("Follow-up link for the customer"), run: () => make_link(frm.docname) }] : []),
		},
		"Delivery Note": {
			step: "delivery",
			money: true,
			task: ["customer", "set_warehouse", "scan_barcode", "items"],
			submit: () => __("Confirm the delivery"),
			after: () => __("The quantities leave the stock."),
			facts,
		},
		"Sales Invoice": {
			step: "invoice",
			money: true,
			moved_by: "delivery_note",
			task: ["customer", "due_date", "items", "taxes_and_charges", "taxes"],
			submit: () => __("Submit the invoice"),
			after: ({ doc }) => (doc.update_stock ? __("The quantities leave the stock, and the customer then owes this amount.") : __("The customer then owes this amount.")),
			facts,
			more: balance,
			side: email,
		},
	},
	sources: [
		["against_sales_order", "Sales Order"],
		["sales_order", "Sales Order"],
		["delivery_note", "Delivery Note"],
		["prevdoc_docname", "Quotation"],
	],

	board: {
		words: {
			none: () => __("No open sales"),
			late: late_sales,
			on_time: () => __("Sales are on time"),
			hint: () => __("Each line is one sale, from the quotation to the money. The button on it is the next step."),
			empty_hint: () => __("A sale shows here from its first document until the customer pays."),
			where: () => __("If the customer agreed, start with an order. If they are still asking about the price, start with a quotation."),
			find: () => __("Find a customer, item or number"),
			who_and_items: () => __("Customer and items"),
			nobody: () => __("No customer yet"),
			no_match: () => __("No sale matches."),
		},
		start: () => ({ "Delivery Note": __("Deliver goods"), Quotation: __("New quotation"), "Sales Order": __("New order", null, "sell") }),
		start_empty: () => ({ "Sales Order": __("New order", null, "sell"), Quotation: __("New quotation") }),
		side: owing,
		go: (customer) => frappe.set_route("List", "Sales Invoice", "List", { customer, docstatus: 1, outstanding_amount: [">", 0] }),
	},
	starts: { "Delivery Note": "deliver" },
	goods: {
		step: "delivery",
		doctype: "Delivery Note",
		order: "Sales Order",
		name: () => __("Deliver goods"),
		title: () => __("When goods leave"),
		words: {
			which: () => __("Which order is leaving?"),
			none: () => __("No order is waiting to be delivered"),
			none_hint: () => __("Create the order first, or record goods that leave without one."),
			find: () => __("Customer, item or order number"),
			blank: () => __("Goods without an order", null, "sell"),
		},
	},

	reports_title: () => __("Selling reports"),
	reports: () => [
		[
			__("Open work"),
			{
				"Sales Order Analysis": __("What is not delivered or invoiced yet?"),
				"Pending SO Items For Purchase Request": __("What did we sell and still need to buy?"),
				"Lost Quotations": __("Which quotations did we lose, and why?"),
			},
		],
		[
			__("Customers and money"),
			{
				"Accounts Receivable": __("Who owes us, and since when?"),
				"Accounts Receivable Summary": __("How much does each customer owe in total?"),
				"Customer Ledger Summary": __("What is the balance of each customer?"),
				"Payment Terms Status for Sales Order": __("Which payments of an order are due?"),
			},
		],
		[
			__("What sells"),
			{
				"Sales Analytics": __("How much do we sell to each customer?"),
				"Gross Profit": __("What do we earn on each sale?"),
				"Item-wise Sales History": __("What did we sell of an item before?"),
				"Inactive Customers": __("Who stopped buying from us?"),
				"Sales Person-wise Transaction Summary": __("What did each sales person sell?"),
			},
		],
		[
			__("Month by month"),
			{
				"Quotation Trends": __("How do quotations change over time?"),
				"Sales Order Trends": __("How do orders change over time?", null, "sell"),
				"Sales Register": __("Which invoices went out in this period?"),
				"Sales Invoice Trends": __("How do invoices change over time?"),
			},
		],
	],
});

function owing({ owing }) {
	// Someone who may not read invoices must not be told that nobody is late.
	if (!owing) return "";
	const rows = owing.map(
		(c) => `<li><button type="button" data-go="${esc(c.customer)}">${esc(c.label)}</button>
			<span class="is-late">${late_by(c.late)}</span><b>${money(c.amount, c.currency)}</b></li>`
	);
	return `<section><h2>${__("Customers who are late to pay")}</h2>${
		rows.length ? `<ul class="mh-prices">${rows.join("")}</ul>` : `<p class="mh-dim">${__("No customer is late.")}</p>`
	}</section>`;
}
