// Goods or money that go back. ERPNext keeps a return as the same document with quantities below zero, so
// everything that the form says about it has to be the other way round.
import { esc } from "../core";
import { __ } from "../text";

const KINDS = {
	"Sales Invoice": {
		method: "erpnext.accounts.doctype.sales_invoice.sales_invoice.make_sales_return",
		total: () => __("Credit to the customer"),
		submit: () => __("Submit the credit note"),
		after: ({ doc }) => (doc.update_stock ? __("The customer then owes less, and the goods are back in stock.") : __("The customer then owes less by this amount.")),
		start: () => __("Create a credit note"),
	},
	"Delivery Note": {
		method: "erpnext.stock.doctype.delivery_note.delivery_note.make_sales_return",
		total: () => __("Returned by the customer"),
		submit: () => __("Confirm the return"),
		after: () => __("The quantities are added back to the stock."),
		start: () => __("Record a return"),
	},
	"Purchase Invoice": {
		method: "erpnext.accounts.doctype.purchase_invoice.purchase_invoice.make_debit_note",
		total: () => __("Debit to the supplier"),
		submit: () => __("Submit the debit note"),
		after: ({ doc }) => (doc.update_stock ? __("We then owe the supplier less, and the goods leave the stock.") : __("We then owe the supplier less by this amount.")),
		start: () => __("Create a debit note"),
	},
	"Purchase Receipt": {
		method: "erpnext.stock.doctype.purchase_receipt.purchase_receipt.make_purchase_return",
		total: () => __("Returned to the supplier"),
		submit: () => __("Confirm the return"),
		after: () => __("The quantities leave the stock."),
		start: () => __("Record a return"),
	},
};

export const return_of = (frm) => (frm.doc.is_return ? KINDS[frm.doctype] : null);

// The document that it takes back.
export function against({ doc, doctype }) {
	if (!doc.return_against) return [];
	return [[__("Against"), `<a href="${frappe.utils.get_form_link(doctype, doc.return_against)}">${esc(doc.return_against)}</a>`]];
}

export function start_return({ doc, doctype }) {
	const kind = KINDS[doctype];
	const over = ["Return Issued", "Credit Note Issued", "Debit Note Issued", "Closed"].includes(doc.status);
	if (!kind || doc.docstatus !== 1 || doc.is_return || over || !frappe.model.can_create(doctype)) return [];
	return [{ label: kind.start(), run: () => frappe.model.open_mapped_doc({ method: kind.method, source_name: doc.name }) }];
}
