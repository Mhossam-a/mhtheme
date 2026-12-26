// Accounts: the money there is, the weeks ahead, what is owed both ways, and the entries of the books.
import { boot, esc, money } from "../core";
import { __ } from "../text";
import { money_moved } from "../flow/payment";
import { Reports } from "../flow/reports";
import { add_flow } from "../flow/registry";
import { AccountsHome } from "./home";
import { Record } from "./record";

const rows_of = (frm) => (frm.doc.accounts || []).filter((r) => r.account);
const currency_of = (frm) => frappe.get_doc(":Company", frm.doc.company)?.default_currency;
const gap = (frm) => flt(rows_of(frm).reduce((sum, r) => sum + flt(r.debit) - flt(r.credit), 0), 2);
// What a debit does to each kind of account. A credit does the opposite.
const GROWS = ["Asset", "Expense"];

const journal_entry = {
	table: "accounts",
	task: ["voucher_type", "posting_date", "accounts", "user_remark"],
	shows: (frm) => {
		const { doc } = frm;
		return [
			...(gap(frm) && !doc.docstatus ? ["get_balance"] : []),
			...(["Bank Entry", "Cash Entry", "Credit Card Entry", "Contra Entry"].includes(doc.voucher_type) ? ["cheque_no", "cheque_date"] : []),
			...(doc.multi_currency ? ["multi_currency"] : []),
			...(doc.voucher_type === "Write Off Entry" ? ["write_off_based_on", "write_off_amount", "get_outstanding_invoices"] : []),
		];
	},
	needs: ({ doc }) => (doc.voucher_type === "Bank Entry" ? ["cheque_no", "cheque_date"] : []),
	total: (frm) => [__("Amount"), money(rows_of(frm).reduce((sum, r) => sum + flt(r.debit), 0), currency_of(frm))],
	rows(frm) {
		const left = gap(frm);
		const out = [[__("Accounts"), rows_of(frm).length]];
		if (frm.doc.user_remark) out.push([__("Note"), esc(frm.doc.user_remark)]);
		if (left) out.push([left > 0 ? __("Credit is short of debit by") : __("Debit is short of credit by"), money(Math.abs(left), currency_of(frm)), true]);
		return out;
	},
	submit: () => __("Confirm the entry"),
	after: () => __("The balances of these accounts change right away."),
	// Beside each account: what is on it, and whether this row adds to it or takes from it.
	facts: {
		key: (frm) => [frm.docname, ...rows_of(frm).map((r) => `${r.name}:${r.account}`)].join("|"),
		async ask(frm) {
			const accounts = [...new Set(rows_of(frm).map((r) => r.account))];
			return accounts.length ? frappe.xcall("mhtheme.accounts.facts", { accounts: JSON.stringify(accounts) }) : {};
		},
		hints(frm, row) {
			const fact = frm.mh_facts[row.account];
			if (!fact) return [];
			// Money owed or earned sits on the credit side, and people expect to read it without a minus.
			const usual = GROWS.includes(fact.root) ? fact.balance : -fact.balance;
			const out = [{ field: "account", text: __("Balance {0}", [money(usual, fact.currency)]) }];
			const debit = flt(row.debit_in_account_currency);
			const credit = flt(row.credit_in_account_currency);
			if (!debit && !credit) return out;
			const more = GROWS.includes(fact.root) === !!debit;
			const after = usual + (more ? 1 : -1) * (debit || credit);
			return [...out, { field: debit ? "debit_in_account_currency" : "credit_in_account_currency", text: more ? __("Goes up") : __("Goes down"), title: __("Balance after it: {0}", [money(after, fact.currency)]) }];
		},
	},
	side(frm) {
		if (frm.doc.docstatus !== 1 || frm.doc.reversal_of || !frappe.model.can_create("Journal Entry")) return [];
		const method = "erpnext.accounts.doctype.journal_entry.journal_entry.make_reverse_journal_entry";
		return [{ label: __("Undo it with an opposite entry"), run: () => frappe.model.open_mapped_doc({ method, source_name: frm.doc.name }) }];
	},
};

add_flow({
	key: "accounts",
	module: "Accounts",
	workspace: "Accounting",
	api: "mhtheme.accounts",
	payment: money_moved,
	on: !!boot.accounts,
	title: () => __("Accounts"),
	steps: [],
	views: { "": AccountsHome, record: Record, reports: Reports },
	starts: { "Payment Entry": "record" },
	doctypes: { "Journal Entry": journal_entry, "Payment Entry": money_moved },
	reports_title: () => __("Accounting reports"),
	reports: () => [
		[
			__("How the company is doing"),
			{
				"Profit and Loss Statement": __("Did we make a profit or a loss?"),
				"Balance Sheet": __("What do we own, and what do we owe?"),
				"Cash Flow": __("Where did the money come from, and where did it go?"),
				"Budget Variance Report": __("Did we spend more than planned?"),
				"Gross and Net Profit Report": __("What is left after costs?"),
				"Profitability Analysis": __("Which project or cost center earns more?"),
			},
		],
		[
			__("Customers and suppliers"),
			{
				"Accounts Receivable": __("Who owes us, and since when?"),
				"Accounts Payable": __("Whom do we owe, and when is it due?"),
				"Customer Ledger Summary": __("What is the balance of each customer?"),
				"Supplier Ledger Summary": __("What is the balance of each supplier?"),
			},
		],
		[
			__("The books"),
			{
				"General Ledger": __("What happened on an account, entry by entry?"),
				"Trial Balance": __("What is the balance of every account?"),
				"Trial Balance for Party": __("What is the balance of everyone we deal with?"),
				"Bank Reconciliation Statement": __("Do our books match the bank?"),
			},
		],
		[
			__("Invoices and tax"),
			{
				"Sales Register": __("Which sales invoices went out, and with what tax?"),
				"Purchase Register": __("Which purchase invoices came in, and with what tax?"),
				"Delivered Items To Be Billed": __("What did we deliver and not invoice?"),
				"Received Items To Be Billed": __("What did we receive without an invoice?"),
			},
		],
	],
});
