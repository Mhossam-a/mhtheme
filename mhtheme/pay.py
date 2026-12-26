"""Money for the people of the company: what they spent and get back, and the monthly payroll. The
documents, the checks and the bookkeeping are those of Frappe HR.
"""

import frappe
from frappe.utils import add_months, cint, flt, get_first_day, get_last_day, getdate, nowdate, strip_html

from mhtheme.lines import MOST, act_open, by_key, can, check_user, company_of_user, make_line, make_step, permitted_reports, read_list, read_rows, step_done, step_later, step_now
from mhtheme.people import company_in_view

PAY = "hrms.overrides.employee_payment_entry.get_payment_entry_for_employee"
CLAIM_STEPS = ["claim", "agree", "pay"]
RUN_STEPS = ["slips", "confirm", "pay"]
RUNS = 12

CLAIM_REPORTS = ["Unpaid Expense Claim", "Employee Advance Summary", "Vehicle Expenses", "Accounts Payable", "General Ledger"]
RUN_REPORTS = ["Salary Register", "Bank Remittance", "Salary Payments Based On Payment Mode", "Employee CTC Break-up", "Income Tax Deductions", "Income Tax Computation", "Accrued Earnings Report", "General Ledger"]


def claims_available():
	return can("Expense Claim")


def payroll_available():
	return can("Payroll Entry")


def _scope():
	company = company_in_view()
	return {"company": company} if company else {}


# ---- what employees spent


def _claim_lines(filters=None, advance_filters=None):
	today, out = nowdate(), []
	pay = can("Payment Entry", "create")
	if filters is not None:
		claims = read_list("Expense Claim", filters, ["employee", "employee_name", "posting_date", "docstatus", "status", "approval_status", "grand_total", "total_claimed_amount",
		                                             "total_amount_reimbursed", "currency"], order_by="posting_date asc")
		spent = by_key(read_rows("Expense Claim Detail", "Expense Claim", [c.name for c in claims], ["expense_type"]), "parent")
		payments = _payments("Expense Claim", [c.name for c in claims])
		for c in claims:
			total = flt(c.grand_total) if c.docstatus == 1 else flt(c.total_claimed_amount)
			items = [frappe._dict(item_name=r.expense_type) for r in spent.get(c.name, [])]
			refused, paid = c.approval_status == "Rejected", c.status == "Paid"
			out.append(_owed("Expense Claim", c, items, total, refused, paid, payments.get(c.name), pay, today))
	if advance_filters is not None:
		advances = read_list("Employee Advance", advance_filters, ["employee", "employee_name", "posting_date", "docstatus", "status", "advance_amount", "paid_amount", "currency", "purpose"], order_by="posting_date asc")
		payments = _payments("Employee Advance", [a.name for a in advances])
		for a in advances:
			paid = flt(a.paid_amount) >= flt(a.advance_amount) and a.docstatus == 1
			out.append(_owed("Employee Advance", a, [frappe._dict(item_name=a.purpose)], flt(a.advance_amount), False, paid, payments.get(a.name), pay, today))
	return out


def _payments(doctype, names):
	"""Payments that were started and not confirmed, so nobody starts a second one."""
	rows = read_rows("Payment Entry Reference", "Payment Entry", None, ["reference_name"], reference_doctype=doctype, reference_name=["in", names], docstatus=0) if names and can("Payment Entry") else []
	return {r.reference_name: r.parent for r in rows}


def _owed(doctype, d, items, total, refused, paid, draft, pay, today):
	steps = {"claim": step_done(date=d.posting_date, docs=(doctype, [d.name])), "agree": step_later(), "pay": step_later()}
	if d.docstatus == 0:
		steps["agree"] = step_now(None, act_open(doctype, d.name, "look"))
	elif refused:
		steps["agree"] = make_step("done", None, (doctype, [d.name]), refused=True)
	else:
		steps["agree"] = step_done(docs=(doctype, [d.name]))
		if paid:
			steps["pay"] = step_done()
		elif draft:
			steps["pay"] = step_now("draft", act_open("Payment Entry", draft, "finish"))
		else:
			steps["pay"] = step_now(None, {"kind": "repay", "method": PAY, "args": {"dt": doctype, "dn": d.name}} if pay else None)
	return make_line("expenses", CLAIM_STEPS, doctype, d.name, d.employee_name, items, steps, total, d.currency, d.posting_date)


@frappe.whitelist()
def board():
	"""Claims and advances that are not finished."""
	check_user(claims_available)
	scope = _scope()
	lines = _claim_lines({**scope, "docstatus": 0}, {**scope, "docstatus": 0})
	lines += _claim_lines({**scope, "docstatus": 1, "status": ["in", ["Unpaid", "Partially Paid"]]}, {**scope, "docstatus": 1, "status": ["in", ["Unpaid", "Partially Paid"]]})
	lines.sort(key=lambda line: (CLAIM_STEPS.index(line["current"]) if line["current"] else 9, str(line["date"])))
	return {"lines": lines, "capped": len(lines) >= MOST, "most": MOST, "may": {d: can(d, "create") for d in ("Expense Claim", "Employee Advance")}}


@frappe.whitelist()
def claim_lines(doctype: str, name: str):
	check_user(claims_available)
	if doctype not in ("Expense Claim", "Employee Advance"):
		return []
	found = {"name": name, "docstatus": ["<", 2]}
	return _claim_lines(found) if doctype == "Expense Claim" else _claim_lines(None, found)


@frappe.whitelist()
def reports():
	check_user(claims_available)
	return permitted_reports(CLAIM_REPORTS)


# ---- payroll


def _run_lines(filters, limit=RUNS):
	runs = read_list("Payroll Entry", filters, ["start_date", "end_date", "posting_date", "docstatus", "status", "number_of_employees", "salary_slips_created", "salary_slips_submitted", "currency", "department", "branch"],
	                 order_by="start_date desc, creation desc", limit=limit)
	names = [r.name for r in runs]
	slips = by_key(read_list("Salary Slip", {"payroll_entry": ["in", names], "docstatus": ["<", 2]}, ["payroll_entry", "docstatus", "net_pay"], limit=0), "payroll_entry") if names else {}
	paid = _bank_entries(names)
	out = []
	for r in runs:
		mine = slips.get(r.name, [])
		steps = {s: step_later() for s in RUN_STEPS}
		confirmed = [s for s in mine if s.docstatus == 1]
		if r.docstatus == 0 or (not mine and r.status in ("Failed", "Queued", "Submitted")):
			steps["slips"] = step_now("failed" if r.status == "Failed" else "working" if r.status == "Queued" else None, act_open("Payroll Entry", r.name, "slips"))
		else:
			steps["slips"] = step_done(date=r.posting_date, docs=("Payroll Entry", [r.name]))
			if len(confirmed) < len(mine) or not mine:
				steps["confirm"] = step_now("failed" if r.status == "Failed" else None, act_open("Payroll Entry", r.name, "confirm"))
			else:
				steps["confirm"] = step_done(docs=("Payroll Entry", [r.name]))
				bank = paid.get(r.name, [])
				if any(b.docstatus == 1 for b in bank):
					steps["pay"] = step_done(date=max(b.posting_date for b in bank), docs=("Journal Entry", [b.name for b in bank if b.docstatus == 1]))
				elif bank:
					steps["pay"] = step_now("draft", act_open("Journal Entry", bank[0].name, "finish"))
				else:
					steps["pay"] = step_now(None, act_open("Payroll Entry", r.name, "payout"))
		line = make_line("payroll", RUN_STEPS, "Payroll Entry", r.name, r.department or r.branch, [], steps, sum(flt(s.net_pay) for s in mine), r.currency, r.posting_date)
		out.append({**line, "from": r.start_date, "to": r.end_date, "people": len(mine) or cint(r.number_of_employees), "confirmed": len(confirmed)})
	return out


def _bank_entries(names):
	if not names or not can("Journal Entry"):
		return {}
	rows = read_rows("Journal Entry Account", "Journal Entry", None, ["reference_name", "docstatus"], reference_type="Payroll Entry", reference_name=["in", names], docstatus=["<", 2])
	found = {e.name: e for e in frappe.get_all("Journal Entry", filters={"name": ["in", list({r.parent for r in rows})], "voucher_type": ["in", ["Bank Entry", "Cash Entry"]]},
	                                          fields=["name", "docstatus", "posting_date"], limit=0)} if rows else {}
	out = {}
	for r in rows:
		if r.parent in found and found[r.parent] not in out.setdefault(r.reference_name, []):
			out[r.reference_name].append(found[r.parent])
	return out


def _month(runs):
	"""The month to pay next. In the first days of a month people still close the one before."""
	today = getdate(nowdate())
	this, before = get_first_day(today), get_first_day(add_months(today, -1))
	covered = {str(get_first_day(r["from"])) for r in runs}
	first = before if today.day <= 10 and covered and str(before) not in covered else this
	return {"from": first, "to": get_last_day(first), "started": str(first) in covered}


@frappe.whitelist()
def payroll():
	"""This month's payroll, what is missing before it, and the months before."""
	check_user(payroll_available)
	scope = _scope()
	runs = _run_lines({**scope, "docstatus": ["<", 2]})
	month = _month(runs)
	people = read_list("Employee", {**scope, "status": "Active", "date_of_joining": ["<=", month["to"]]}, ["employee_name"], order_by="employee_name asc", limit=0)
	names = [p.name for p in people]
	ready = set(frappe.get_all("Salary Structure Assignment", filters={"employee": ["in", names or [""]], "docstatus": 1, "from_date": ["<=", month["to"]]}, pluck="employee", limit=0)) if can("Salary Structure Assignment") else set(names)
	waiting = read_list("Leave Application", {**scope, "docstatus": 0, "status": ["in", ["Open", "Approved"]], "from_date": ["<=", month["to"]], "to_date": [">=", month["from"]]}, ["employee_name"], limit=0)
	return {
		"runs": runs, "month": month, "people": len(people), "waiting": len(waiting),
		"without": [{"name": p.name, "who": strip_html(p.employee_name or p.name)} for p in people if p.name not in ready],
		"account": _payable(scope.get("company")),
		"structures": len(read_list("Salary Structure", {**scope, "docstatus": 1, "is_active": "Yes"}, limit=0)),
		"may": {d: can(d, "create") for d in ("Payroll Entry", "Salary Structure Assignment", "Salary Structure", "Additional Salary")},
	}


def _payable(company):
	"""Frappe HR refuses a payroll without this account, and says so only at the end."""
	if not company or not can("Account"):
		return None
	account = frappe.get_cached_value("Company", company, "default_payroll_payable_account")
	if not account:
		return {"doctype": "Company", "name": company}
	return None if frappe.get_cached_value("Account", account, "account_type") == "Payable" else {"doctype": "Account", "name": account}


@frappe.whitelist()
def run_lines(doctype: str, name: str):
	check_user(payroll_available)
	return _run_lines({"name": name, "docstatus": ["<", 2]}) if doctype == "Payroll Entry" else []


@frappe.whitelist()
def payroll_draft(start: str):
	"""A payroll for the month with its employees in it. It is not saved until the person saves it."""
	check_user(payroll_available)
	frappe.has_permission("Payroll Entry", "create", throw=True)
	first = get_first_day(getdate(start))
	company = company_of_user()
	own = frappe.get_cached_value("Company", company, ["default_currency", "cost_center", "default_payroll_payable_account"], as_dict=True) or frappe._dict()
	doc = frappe.new_doc("Payroll Entry")
	doc.update({"company": company, "payroll_frequency": "Monthly", "start_date": first, "end_date": get_last_day(first), "posting_date": min(getdate(get_last_day(first)), getdate(nowdate())),
	            "currency": own.default_currency, "exchange_rate": 1, "cost_center": own.cost_center, "payroll_payable_account": own.default_payroll_payable_account})
	try:
		doc.fill_employee_details()
	except frappe.ValidationError:
		# Nobody fits yet, or an account is missing. The form says so when the person asks for the employees there.
		frappe.clear_last_message()
	return doc.as_dict()


@frappe.whitelist()
def payroll_reports():
	check_user(payroll_available)
	return permitted_reports(RUN_REPORTS)
