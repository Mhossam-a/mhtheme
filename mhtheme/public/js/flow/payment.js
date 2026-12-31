// The last step of buying and of selling is the same form of ERPNext. The two differ in who pays whom.
import { esc, money, number } from "../core";
import { __ } from "../text";

// What the bank or the tax takes from a payment. ERPNext keeps it in two tables far down the form, and a payment that
// has them looks like one that has none. It is only told here: the amounts are the ones ERPNext worked out.
function costs(doc) {
	const own = frappe.get_doc(":Company", doc.company)?.default_currency;
	const taxes = (doc.taxes || []).reduce((all, r) => all + (r.add_deduct_tax === "Deduct" ? -1 : 1) * flt(r.base_tax_amount || r.tax_amount), 0);
	const deducted = (doc.deductions || []).reduce((all, r) => all + flt(r.amount), 0);
	const rows = [];
	if (taxes) rows.push([__("Fees and taxes"), money(taxes, own)]);
	if (deducted) rows.push([__("Deductions"), money(deducted, own)]);
	// ERPNext refuses to submit until this is zero.
	if (flt(doc.difference_amount) && doc.docstatus === 0) rows.push([__("Difference to settle"), money(doc.difference_amount, own), true]);
	return rows;
}

const base = {
	step: "pay",
	money: true,
	total: ({ doc }) => {
		const received = doc.payment_type === "Receive";
		return [__("Amount"), money(received ? doc.received_amount : doc.paid_amount, received ? doc.paid_to_account_currency : doc.paid_from_account_currency)];
	},
	rows({ doc }) {
		const documents = (doc.references || []).filter((r) => r.reference_name);
		const rows = documents.slice(0, 4).map((r) => [esc(r.reference_name), money(r.allocated_amount, doc.party_account_currency)]);
		if (documents.length > 4) rows.push([__("Other invoices"), number(documents.length - 4)]);
		const party_currency = doc.payment_type === "Receive" ? doc.paid_from_account_currency : doc.paid_to_account_currency;
		rows.push(...costs(doc));
		if (flt(doc.unallocated_amount)) rows.push([__("Not matched to an invoice"), money(doc.unallocated_amount, party_currency), true]);
		return rows;
	},
	// What the usual payment does not need, and an unusual one does.
	shows({ doc }) {
		const out = [];
		if (doc.paid_from_account_currency !== doc.paid_to_account_currency) out.push("paid_amount", "received_amount", "source_exchange_rate", "target_exchange_rate");
		if (doc.taxes?.length) out.push("taxes", "total_taxes_and_charges");
		if (flt(doc.difference_amount)) out.push("difference_amount", "write_off_difference_amount", "deductions");
		if (flt(doc.unallocated_amount)) out.push("unallocated_amount");
		if (!doc.references?.length) out.push("get_outstanding_invoices", "payment_type", "party_type");
		return out;
	},
	source: ({ doc }, doctypes) => {
		const from = doc.references?.find((r) => r.reference_doctype in doctypes);
		return from && [from.reference_doctype, from.reference_name];
	},
};

export const money_in = {
	...base,
	task: ["party", "posting_date", "mode_of_payment", "paid_amount", "paid_to", "reference_no", "reference_date", "references"],
	submit: () => __("Confirm the collection"),
	after: () => __("The amount then comes off what the customer owes."),
};
// Money that is not from a customer or to a supplier: between our own accounts, or with an employee.
export const money_moved = {
	...base,
	task: ["payment_type", "party_type", "party", "posting_date", "mode_of_payment", "paid_from", "paid_to", "paid_amount", "received_amount", "reference_no", "reference_date", "references"],
	rows(frm) {
		const { doc } = frm;
		if (doc.payment_type !== "Internal Transfer") return base.rows(frm);
		return [
			...(doc.paid_from ? [[__("From", null, "stock"), esc(doc.paid_from)]] : []),
			...(doc.paid_to ? [[__("To", null, "stock"), esc(doc.paid_to)]] : []),
		];
	},
	shows: (frm) => (frm.doc.payment_type === "Internal Transfer" ? base.shows(frm).filter((f) => !["party_type", "get_outstanding_invoices"].includes(f)) : base.shows(frm)),
	submit: ({ doc }) => (doc.payment_type === "Internal Transfer" ? __("Confirm the transfer") : __("Confirm the payment")),
	after: ({ doc }) => (doc.payment_type === "Internal Transfer" ? __("The money then shows in the other account.") : __("The balance of the account changes right away.")),
};
// Money an employee spent for the company, or needs before spending it.
export const money_back = {
	...base,
	task: ["party", "posting_date", "mode_of_payment", "paid_amount", "paid_from", "reference_no", "reference_date", "references"],
	submit: () => __("Confirm the payment"),
	after: () => __("The amount then comes off what the company owes the employee."),
};
export const money_out = {
	...base,
	task: ["party", "posting_date", "mode_of_payment", "paid_amount", "paid_from", "reference_no", "reference_date", "references"],
	submit: () => __("Confirm the payment"),
	after: () => __("The amount then comes off what you owe the supplier."),
};
