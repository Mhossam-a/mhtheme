"""Accounts as people ask about it: how much money there is, whether it covers what is due, who owes us
and whom we owe, and what is still open in the books.

The figures come from the ledgers that ERPNext's own reports read. Nothing here changes a document. What
a button makes is an ERPNext draft that is not saved until the person saves it.
"""

from collections import defaultdict

import frappe
from frappe import _
from frappe.query_builder.functions import Sum
from frappe.utils import add_days, date_diff, flt, getdate, nowdate, strip_html

from mhtheme.lines import by_key, can, check_user, company_of_user, permitted_reports, read_list, read_rows

# The weeks that are looked ahead. Beyond them, what is due is a guess more than a plan.
WEEKS = 4
DAYS = 14
PARTIES = 50
DRAFTS = 30

NAME_FIELD = {"Customer": "customer_name", "Supplier": "supplier_name", "Employee": "employee_name", "Shareholder": "title"}
INVOICES = {"in": "Sales Invoice", "out": "Purchase Invoice"}
PARTY_TYPE = {"in": "Customer", "out": "Supplier"}

# A report is offered with the question it answers. The words are in public/js/accounts/index.js.
REPORTS = [
	"Profit and Loss Statement",
	"Balance Sheet",
	"Cash Flow",
	"Budget Variance Report",
	"Accounts Receivable",
	"Accounts Payable",
	"Customer Ledger Summary",
	"Supplier Ledger Summary",
	"General Ledger",
	"Trial Balance",
	"Trial Balance for Party",
	"Bank Reconciliation Statement",
	"Sales Register",
	"Purchase Register",
	"Delivered Items To Be Billed",
	"Received Items To Be Billed",
	"Profitability Analysis",
	"Gross and Net Profit Report",
]


def available():
	"""Whether this user keeps the books. Making invoices alone is not that."""
	return can("Journal Entry") and can("GL Entry") and can("Payment Ledger Entry")


def _company():
	company = company_of_user()
	if company and frappe.has_permission("Company", "read", company):
		return company
	return next((c.name for c in read_list("Company", order_by="creation asc", limit=1)), None)


# ---- what is owed, both ways


def _open_items(company, party_type=None, party=None):
	"""What each invoice or payment still leaves open, as the reports of ERPNext count it."""
	ledger = frappe.qb.DocType("Payment Ledger Entry")
	left, own = Sum(ledger.amount), Sum(ledger.amount_in_account_currency)
	query = (
		frappe.qb.from_(ledger)
		.select(ledger.account_type, ledger.party_type, ledger.party, ledger.against_voucher_type, ledger.against_voucher_no,
		        ledger.account_currency, left.as_("amount"), own.as_("own_amount"))
		.where((ledger.company == company) & (ledger.delinked == 0) & (ledger.posting_date <= nowdate())
		       & ledger.account_type.isin(["Receivable", "Payable"]) & ledger.party.isnotnull())
		.groupby(ledger.account_type, ledger.party_type, ledger.party, ledger.against_voucher_type, ledger.against_voucher_no, ledger.account_currency)
		.having((left > 0.005) | (left < -0.005))
	)
	if party:
		query = query.where((ledger.party_type == party_type) & (ledger.party == party))
	rows = [r for r in query.run(as_dict=True) if r.party]
	return _permitted(rows)


def _permitted(rows):
	"""A rule that limits this user to some customers or suppliers holds here too."""
	limits = frappe.permissions.get_user_permissions(frappe.session.user) or {}
	for kind in {r.party_type for r in rows} & set(limits):
		allowed = {p.name for p in read_list(kind, {"name": ["in", list({r.party for r in rows if r.party_type == kind})]}, limit=0)}
		rows = [r for r in rows if r.party_type != kind or r.party in allowed]
	return rows


def _due_dates(rows):
	"""When each invoice is due. One that is paid in parts is due in parts."""
	out = {}
	for doctype in ("Sales Invoice", "Purchase Invoice"):
		names = list({r.against_voucher_no for r in rows if r.against_voucher_type == doctype and r.amount > 0})
		if not names:
			continue
		for i in frappe.get_all(doctype, filters={"name": ["in", names]}, fields=["name", "due_date"], limit=0):
			out[(doctype, i.name)] = [(i.due_date, 1)]
		terms = by_key(read_rows("Payment Schedule", doctype, names, ["due_date", "outstanding"], outstanding=[">", 0]), "parent")
		for name, parts in terms.items():
			whole = sum(flt(p.outstanding) for p in parts)
			if len(parts) > 1 and whole:
				out[(doctype, name)] = [(p.due_date, flt(p.outstanding) / whole) for p in parts]
	return out


def _parts(rows):
	"""Every amount that is owed, with the day it is due and how late it is."""
	due, today, out = _due_dates(rows), getdate(nowdate()), []
	for r in rows:
		if r.amount <= 0:
			continue
		for date, share in due.get((r.against_voucher_type, r.against_voucher_no), [(None, 1)]):
			late = max(date_diff(today, date), 0) if date else 0
			out.append(frappe._dict(way="in" if r.account_type == "Receivable" else "out", party_type=r.party_type, party=r.party,
			                        doctype=r.against_voucher_type, name=r.against_voucher_no, amount=flt(r.amount) * share, due=date, late=late))
	return out


def _parties(rows, parts, way):
	"""One row for each party, the latest first, with what was paid and is not matched to an invoice yet."""
	names, out = defaultdict(set), {}
	kind = "Receivable" if way == "in" else "Payable"
	for p in parts:
		if p.way != way:
			continue
		row = out.setdefault((p.party_type, p.party), {"party_type": p.party_type, "party": p.party, "amount": 0, "late": 0, "late_amount": 0,
		                                               "due": None, "loose": 0, "docs": set()})
		row["amount"] += p.amount
		row["docs"].add((p.doctype, p.name))
		if p.late:
			row["late"], row["late_amount"] = max(row["late"], p.late), row["late_amount"] + p.amount
		if p.due and (not row["due"] or p.due < row["due"]):
			row["due"] = p.due
	for r in rows:
		if r.account_type == kind and r.amount < 0 and (r.party_type, r.party) in out:
			out[(r.party_type, r.party)]["loose"] -= flt(r.amount)
	for party_type, party in out:
		names[party_type].add(party)
	labels = {}
	for party_type, keys in names.items():
		field = NAME_FIELD.get(party_type)
		if field:
			labels.update({(party_type, p.name): p.get(field) for p in frappe.get_all(party_type, filters={"name": ["in", list(keys)]}, fields=["name", field], limit=0)})
	result = []
	for key, row in out.items():
		docs = row.pop("docs")
		invoices = [name for doctype, name in docs if doctype == INVOICES[way]]
		row.update(label=strip_html(labels.get(key) or key[1]), count=len(docs), invoices=len(invoices) if key[0] == PARTY_TYPE[way] else 0)
		if len(docs) == 1:
			row["doc"] = dict(zip(("doctype", "name"), next(iter(docs)), strict=True))
		result.append(row)
	result.sort(key=lambda r: (-r["late"], str(r["due"] or "9999"), -r["amount"]))
	return result


# ---- the money there is


def _cash_accounts(company):
	accounts = read_list("Account", {"company": company, "is_group": 0, "disabled": 0, "account_type": ["in", ["Bank", "Cash"]]},
	                     ["account_name", "account_type", "account_currency"], order_by="account_type asc, lft asc", limit=0)
	have = _balances([a.name for a in accounts])
	return [{"name": a.name, "label": a.account_name, "type": a.account_type, "currency": a.account_currency, **have.get(a.name, {"balance": 0, "own": 0})} for a in accounts]


def _balances(accounts):
	rows = read_list("GL Entry", {"account": ["in", accounts], "is_cancelled": 0, "posting_date": ["<=", nowdate()]},
	                 ["account", {"SUM": "debit", "as": "debit"}, {"SUM": "credit", "as": "credit"},
	                  {"SUM": "debit_in_account_currency", "as": "own_debit"}, {"SUM": "credit_in_account_currency", "as": "own_credit"}],
	                 group_by="account", order_by="account", limit=0) if accounts else []
	return {r.account: {"balance": flt(r.debit) - flt(r.credit), "own": flt(r.own_debit) - flt(r.own_credit)} for r in rows}


def _ahead(have, parts):
	"""Week by week: what should come in, what has to go out, and what is left. Money that customers are
	late with is shown and not counted, because nobody knows when it comes."""
	weeks = [{"from": add_days(nowdate(), 7 * n), "in": 0, "out": 0} for n in range(WEEKS)]
	late, later = {"in": 0, "out": 0}, {"in": 0, "out": 0}
	for p in parts:
		ahead = -date_diff(nowdate(), p.due) if p.due else 0
		place = late if p.late else weeks[ahead // 7] if ahead < 7 * WEEKS else later
		place[p.way] += p.amount
	left = have - late["out"]
	for week in weeks:
		left += week["in"] - week["out"]
		week["left"] = left
	return {"late": {**late, "left": have - late["out"]}, "weeks": weeks, "later": later}


def _soon(parts, sides):
	"""Day by day for two weeks: who pays and who has to be paid. What is late stands before the first day."""
	labels = {(way, p["party_type"], p["party"]): p["label"] for way, side in sides.items() for p in side}
	out = {}
	for p in parts:
		day = -1 if p.late else -date_diff(nowdate(), p.due) if p.due else 0
		if day >= DAYS:
			continue
		row = out.setdefault((p.way, p.party_type, p.party, day), {"way": p.way, "party_type": p.party_type, "party": p.party, "day": day, "amount": 0, "count": 0, "late": 0,
		                                                           "label": labels.get((p.way, p.party_type, p.party), p.party)})
		row["amount"], row["count"], row["late"] = row["amount"] + p.amount, row["count"] + 1, max(row["late"], p.late)
	return sorted(out.values(), key=lambda r: (r["day"], -r["amount"]))


# ---- what is still open


def _unfinished(company):
	"""Drafts of the books, the oldest first."""
	out = []
	fields = {
		"Payment Entry": ["posting_date", "payment_type", "party_name", "paid_amount as amount", "paid_from_account_currency as currency"],
		"Journal Entry": ["posting_date", "voucher_type", "user_remark", "total_debit as amount"],
		"Sales Invoice": ["posting_date", "customer_name as party_name", "grand_total as amount", "currency"],
		"Purchase Invoice": ["posting_date", "supplier_name as party_name", "grand_total as amount", "currency"],
	}
	for doctype, wanted in fields.items():
		if not can(doctype, "write"):
			continue
		for d in read_list(doctype, {"company": company, "docstatus": 0}, wanted, order_by="posting_date asc", limit=DRAFTS):
			out.append({"doctype": doctype, "name": d.name, "who": strip_html(d.get("party_name") or d.get("user_remark") or ""),
			            "type": d.get("voucher_type") or (d.get("payment_type") if not d.get("party_name") else None),
			            "amount": flt(d.amount), "currency": d.get("currency"), "date": d.posting_date})
	return sorted(out, key=lambda d: str(d["date"]))[:DRAFTS]


@frappe.whitelist()
def board():
	"""The money, the weeks ahead, both sides of what is owed, and the work that waits."""
	check_user(available)
	company = _company()
	if not company:
		return {"company": None}
	rows = _open_items(company)
	parts = _parts(rows)
	cash = _cash_accounts(company)
	have = sum(a["balance"] for a in cash)
	sides = {way: _parties(rows, parts, way) for way in ("in", "out")}
	return {
		"company": company,
		"currency": frappe.get_cached_value("Company", company, "default_currency"),
		"today": nowdate(),
		"cash": cash,
		"have": have,
		"ahead": _ahead(have, parts),
		"soon": _soon(parts, sides),
		"owed": {way: {"parties": side[:PARTIES], "count": len(side), "amount": sum(p["amount"] for p in side), "late": sum(p["late_amount"] for p in side)}
		         for way, side in sides.items()},
		"unfinished": _unfinished(company),
		"bank": frappe.db.count("Bank Transaction", {"company": company, "docstatus": 1, "unallocated_amount": [">", 0]}) if can("Bank Transaction") else 0,
		"may": {d: can(d, "create") for d in ("Payment Entry", "Journal Entry", "Payment Reconciliation")},
	}


# ---- settling with one party


@frappe.whitelist()
def invoices(way: str, party: str):
	"""The invoices this party has open, for choosing which ones a payment is for."""
	check_user(available)
	company, party_type = _company(), PARTY_TYPE[_way(way)]
	kind = "Receivable" if way == "in" else "Payable"
	rows = [r for r in _open_items(company, party_type, party) if r.account_type == kind]
	by_name = defaultdict(list)
	for p in _parts(rows):
		if p.doctype == INVOICES[way]:
			by_name[p.name].append(p)
	currency = {r.against_voucher_no: (r.account_currency, flt(r.own_amount)) for r in rows}
	own = frappe.get_cached_value("Company", company, "default_currency")
	bills = {}
	if way == "out" and by_name:
		bills = {b.name: b.bill_no for b in frappe.get_all("Purchase Invoice", filters={"name": ["in", list(by_name)]}, fields=["name", "bill_no"], limit=0)}
	# Parts and other currencies need a payment of their own.
	found = [
		{"name": name, "bill_no": bills.get(name), "amount": currency[name][1], "currency": currency[name][0],
		 "due": min((p.due for p in parts if p.due), default=None), "late": max(p.late for p in parts), "alone": len(parts) > 1 or currency[name][0] != own}
		for name, parts in by_name.items()
	]
	field = NAME_FIELD[party_type]
	return {
		"label": strip_html(frappe.db.get_value(party_type, party, field) or party),
		"loose": -sum(flt(r.amount) for r in rows if r.amount < 0),
		"currency": own,
		"invoices": sorted(found, key=lambda i: (-i["late"], str(i["due"] or "9999"))),
	}


def _way(way):
	if way not in INVOICES:
		raise frappe.PermissionError
	return way


@frappe.whitelist()
def pay_draft(way: str, names: str | list):
	"""One payment for the invoices that were chosen. ERPNext makes it from the first one, and the others are added to it."""
	from erpnext.accounts.doctype.payment_entry.payment_entry import get_payment_entry

	check_user(available)
	doctype = INVOICES[_way(way)]
	names = frappe.parse_json(names)
	if not names or len(names) > 100:
		frappe.throw(_("Choose at least one invoice.", context="Mhtheme"))
	entry = get_payment_entry(doctype, names[0])
	if len(names) == 1:
		return entry.as_dict()
	account = entry.paid_from if way == "in" else entry.paid_to
	field, party_field = ("debit_to", "customer") if way == "in" else ("credit_to", "supplier")
	own = frappe.get_cached_value("Company", entry.company, "default_currency")
	if entry.paid_from_account_currency != own or entry.paid_to_account_currency != own:
		frappe.throw(_("Invoices in another currency are paid one at a time.", context="Mhtheme"))
	for name in names[1:]:
		invoice = frappe.get_doc(doctype, name)
		invoice.check_permission("read")
		if invoice.docstatus != 1 or invoice.get(party_field) != entry.party or invoice.get(field) != account or invoice.company != entry.company:
			frappe.throw(_("These invoices cannot be paid together. Pay {0} on its own.", context="Mhtheme").format(name))
		left = flt(invoice.outstanding_amount)
		entry.append("references", {
			"reference_doctype": doctype, "reference_name": name, "bill_no": invoice.get("bill_no"), "due_date": invoice.due_date,
			"total_amount": flt(invoice.base_rounded_total) or flt(invoice.base_grand_total), "outstanding_amount": left, "allocated_amount": left, "account": account,
			"exchange_rate": 1,
		})
	entry.paid_amount = entry.received_amount = sum(flt(r.allocated_amount) for r in entry.references)
	entry.set_amounts()
	return entry.as_dict()


# ---- recording what happened, without knowing which side is debit


@frappe.whitelist()
def places():
	"""Where our money is, for choosing where it came from or went to."""
	check_user(available)
	company = _company()
	return {"company": company, "accounts": _cash_accounts(company), "usual": frappe.db.get_value("Company", company, "default_cash_account"),
	        "currency": frappe.get_cached_value("Company", company, "default_currency")}


def _money_account(name, company):
	account = _account(name, company)
	if account.account_type not in ("Bank", "Cash"):
		frappe.throw(_("Choose a cash or bank account.", context="Mhtheme"))
	return account


def _account(name, company):
	account = frappe.get_doc("Account", name)
	account.check_permission("read")
	if account.is_group or account.company != company:
		frappe.throw(_("Choose an account of {0}.", context="Mhtheme").format(company))
	return account


@frappe.whitelist()
def expense_draft(account: str, amount: float, paid_from: str, date: str, note: str | None = None):
	"""An expense that was paid right away: it goes up, and the money goes down."""
	check_user(available)
	frappe.has_permission("Journal Entry", "create", throw=True)
	company, amount = _company(), flt(amount)
	spent, paid = _account(account, company), _money_account(paid_from, company)
	own = frappe.get_cached_value("Company", company, "default_currency")
	if amount <= 0 or spent.root_type != "Expense" or {spent.account_currency or own, paid.account_currency or own} != {own}:
		frappe.throw(_("Record this one as a journal entry.", context="Mhtheme"))
	center = frappe.get_cached_value("Company", company, "cost_center")
	doc = frappe.new_doc("Journal Entry")
	doc.update({"company": company, "voucher_type": "Bank Entry" if paid.account_type == "Bank" else "Cash Entry", "posting_date": getdate(date), "user_remark": note,
	            "cheque_date": getdate(date) if paid.account_type == "Bank" else None})
	doc.append("accounts", {"account": spent.name, "account_type": spent.account_type, "account_currency": own, "exchange_rate": 1, "cost_center": center,
	                        "debit_in_account_currency": amount, "debit": amount})
	doc.append("accounts", {"account": paid.name, "account_type": paid.account_type, "account_currency": own, "exchange_rate": 1, "cost_center": center,
	                        "credit_in_account_currency": amount, "credit": amount})
	doc.total_debit = doc.total_credit = amount
	return doc.as_dict()


@frappe.whitelist()
def transfer_draft(paid_from: str, paid_to: str, amount: float, date: str):
	"""Money that moved between two of our own accounts."""
	check_user(available)
	frappe.has_permission("Payment Entry", "create", throw=True)
	company, amount = _company(), flt(amount)
	source, target = _money_account(paid_from, company), _money_account(paid_to, company)
	own = frappe.get_cached_value("Company", company, "default_currency")
	if amount <= 0 or source.name == target.name:
		frappe.throw(_("Choose two different accounts and an amount.", context="Mhtheme"))
	doc = frappe.new_doc("Payment Entry")
	doc.update({
		"payment_type": "Internal Transfer", "company": company, "posting_date": getdate(date), "paid_from": source.name, "paid_to": target.name,
		"paid_from_account_currency": source.account_currency or own, "paid_to_account_currency": target.account_currency or own,
		"paid_from_account_type": source.account_type, "paid_to_account_type": target.account_type, "paid_amount": amount, "party_account_currency": None, "reference_date": getdate(date),
	})
	if doc.paid_from_account_currency == doc.paid_to_account_currency:
		doc.received_amount = amount
	doc.set_exchange_rate()
	doc.set_amounts()
	return doc.as_dict()


# ---- what the person would otherwise look up


@frappe.whitelist()
def facts(accounts: str | list):
	"""Beside each account of an entry: what is on it now, and which kind of account it is."""
	check_user(available)
	names = list(dict.fromkeys(frappe.parse_json(accounts)))[:100]
	have = _balances(names)
	return {
		a.name: {"root": a.root_type, "balance": have.get(a.name, {}).get("own", 0), "currency": a.account_currency}
		for a in read_list("Account", {"name": ["in", names or [""]]}, ["root_type", "account_currency"], limit=0)
	}


@frappe.whitelist()
def reports():
	"""The accounting reports this user may open."""
	check_user(available)
	return permitted_reports(REPORTS)
