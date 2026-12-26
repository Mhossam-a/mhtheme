"""People: who is in and who is away, what waits for an answer, and what each employee asks about
their own work. Frappe HR keeps the rules. An answer given here goes through its own documents.
"""

import frappe
from frappe import _
from frappe.utils import add_days, cint, date_diff, flt, getdate, now_datetime, nowdate, strip_html

from mhtheme.lines import by_key, can, check_user, company_of_user, permitted_reports, read_list

# Rows of a calendar that a person still reads. More than that is found by name.
PEOPLE = 60
DAYS = 42
WAITING = 50
HR = {"HR User", "HR Manager", "System Manager"}
ANSWERS = {"Leave Approver", "Expense Approver"}

# What people ask for: when it waits, who answers it, and what the answer is written in. A document
# without an `answer` field is agreed by confirming it. An answer that was chosen and never confirmed
# counts for nothing in Frappe HR, so it still waits.
REQUESTS = {
	"Leave Application": {"waits": {"status": ["in", ["Open", "Approved"]]}, "by": "leave_approver", "answer": "status", "own": "prevent_self_leave_approval",
	                      "fields": ["leave_type", "from_date", "to_date", "total_leave_days", "half_day"]},
	"Expense Claim": {"waits": {"approval_status": ["in", ["Draft", "Approved"]]}, "by": "expense_approver", "answer": "approval_status", "own": "prevent_self_expense_approval",
	                  "fields": ["posting_date", "total_claimed_amount", "currency"]},
	"Employee Advance": {"waits": {}, "by": None, "answer": None, "own": None, "fields": ["posting_date", "advance_amount", "currency", "purpose"]},
	"Attendance Request": {"waits": {}, "by": None, "answer": None, "own": None, "fields": ["from_date", "to_date", "reason", "half_day"]},
	"Shift Request": {"waits": {"status": ["in", ["Draft", "Approved"]]}, "by": "approver", "answer": "status", "own": None, "fields": ["from_date", "to_date", "shift_type"]},
}

REPORTS = [
	"Monthly Attendance Sheet", "Shift Attendance", "Employees working on a holiday", "Employee Hours Utilization Based On Timesheet",
	"Employee Leave Balance", "Employee Leave Balance Summary", "Leave Ledger",
	"Employee Information", "Employee Analytics", "Employee Birthday", "Employee Exits",
]


def available():
	"""Frappe HR is there, and this user keeps people's records answers requests, or is one of the employees."""
	return can("Leave Application") and can("Employee") and (keeps_records() or bool(ANSWERS & set(frappe.get_roles())) or bool(own_employee()))


def keeps_records():
	return bool(HR & set(frappe.get_roles()))


def own_employee(user=None):
	return frappe.db.get_value("Employee", {"user_id": user or frappe.session.user, "status": "Active"}, ["name", "employee_name", "company"], as_dict=True)


def company_in_view():
	"""The company in the user's defaults. An employee who keeps no records only has their own."""
	own = own_employee()
	return company_of_user() if keeps_records() or not own else own.company


# ---- what waits for an answer


def _setting(field):
	return cint(frappe.db.get_single_value("HR Settings", field)) if field else 0


def _has_workflow(doctype):
	from frappe.model.workflow import get_workflow_name

	return bool(get_workflow_name(doctype))


def _may_answer(doctype, doc):
	"""Those who keep the records answer everything, and others what was sent to them."""
	kind = REQUESTS[doctype]
	mine = kind["by"] and doc.get(kind["by"]) == frappe.session.user
	if not (keeps_records() or mine) or not frappe.has_permission(doctype, "submit", doc=doc.name):
		return False
	own = own_employee()
	return not (own and doc.employee == own.name and _setting(kind["own"]))


def _requests(company):
	out = []
	for doctype, kind in REQUESTS.items():
		if not can(doctype):
			continue
		filters = {"docstatus": 0, **kind["waits"], **({"company": company} if company else {})}
		by = [kind["by"]] if kind["by"] else []
		for d in read_list(doctype, filters, ["employee", "employee_name", "creation", *by, *kind["fields"]], order_by="creation asc", limit=WAITING):
			if _may_answer(doctype, d):
				out.append(_short(doctype, d))
	# What starts first cannot wait as long.
	return sorted(out, key=lambda r: str(r["from"] or r["date"] or ""))


def _short(doctype, d):
	return {
		"doctype": doctype, "name": d.name, "employee": d.employee, "who": strip_html(d.employee_name or d.employee),
		"what": strip_html(d.get("leave_type") or d.get("shift_type") or d.get("reason") or d.get("purpose") or ""),
		"from": d.get("from_date"), "to": d.get("to_date"), "days": flt(d.get("total_leave_days")), "date": d.get("posting_date"),
		"amount": flt(d.get("total_claimed_amount") or d.get("advance_amount")), "currency": d.get("currency"),
		"status": d.get("approval_status") or d.get("status"), "docstatus": cint(d.get("docstatus")),
	}


@frappe.whitelist()
def look(doctype: str, name: str):
	"""What a person wants to know before they answer: the balance, who else is away, or what was spent."""
	check_user(available)
	doc = _request(doctype, name)
	doc.check_permission("read")
	out = {**_short(doctype, doc), "modified": str(doc.modified), "reason": strip_html(doc.get("description") or doc.get("explanation") or doc.get("remark") or ""),
	       "answer": doc.docstatus == 0 and _may_answer(doctype, doc) and not _has_workflow(doctype), "refuse": bool(REQUESTS[doctype]["answer"]),
	       "files": frappe.db.count("File", {"attached_to_doctype": doctype, "attached_to_name": name})}
	if doctype == "Leave Application":
		out["balance"] = next((b for b in _balances(doc.employee, doc.from_date, name) if b["type"] == doc.leave_type), None)
		# Others would read "nobody" where the truth is that they may not see it.
		out["away"] = _also_away(doc) if keeps_records() or doc.leave_approver == frappe.session.user else None
	if doctype == "Expense Claim":
		out["rows"] = [{"what": strip_html(r.expense_type or ""), "note": strip_html(r.description or ""), "date": r.expense_date, "amount": flt(r.amount)} for r in doc.expenses]
	return out


def _request(doctype, name):
	if doctype not in REQUESTS:
		raise frappe.PermissionError
	return frappe.get_doc(doctype, name)


def _also_away(doc):
	rows = read_list("Leave Application", {"docstatus": ["<", 2], "status": ["in", ["Open", "Approved"]], "company": doc.company, "employee": ["!=", doc.employee],
	                                       "from_date": ["<=", doc.to_date], "to_date": [">=", doc.from_date]}, ["employee_name", "from_date", "to_date", "status"], order_by="from_date asc", limit=20)
	return [{"who": strip_html(r.employee_name or ""), "from": r.from_date, "to": r.to_date, "open": r.status == "Open"} for r in rows]


@frappe.whitelist(methods=["POST"])
def answer(doctype: str, name: str, agree: bool, modified: str):
	"""Agree or refuse. The document is confirmed the way Frappe HR does it, so its own checks decide."""
	check_user(available)
	doc, kind = _request(doctype, name), REQUESTS[doctype]
	agree = cint(agree)
	if doc.docstatus != 0 or not _may_answer(doctype, doc) or _has_workflow(doctype) or not (agree or kind["answer"]):
		raise frappe.PermissionError
	if str(doc.modified) != modified:
		frappe.throw(_("This request changed since you opened it. Look at it again.", context="Mhtheme"))
	if kind["answer"]:
		doc.set(kind["answer"], "Approved" if agree else "Rejected")
	doc.submit()
	return {"doctype": doctype, "name": doc.name}


# ---- the calendar


@frappe.whitelist()
def grid(start: str, days: int, text: str | None = None):
	"""Each person's days: on leave, asked for, a holiday, or how their attendance was marked."""
	check_user(available)
	first, days = getdate(start), min(max(cint(days), 1), DAYS)
	last = add_days(first, days - 1)
	company = company_in_view()
	filters = {"status": "Active", **({"company": company} if company else {})}
	or_filters = {"employee_name": ["like", f"%{text}%"], "name": ["like", f"%{text}%"]} if text else None
	fields = ["employee_name", "designation", "company", "date_of_joining", "relieving_date"]
	people = read_list("Employee", filters, fields, or_filters=or_filters, order_by="employee_name asc", limit=PEOPLE + 1)
	if not keeps_records():
		# Frappe HR lets an approver read the requests of their team, and not always the employees behind them.
		have = {p.name for p in people}
		people += [e for e in frappe.get_all("Employee", filters={**filters, "leave_approver": frappe.session.user}, or_filters=or_filters, fields=["name", *fields], order_by="employee_name asc", limit=PEOPLE) if e.name not in have]
	more, people = len(people) > PEOPLE, people[:PEOPLE]
	names = [p.name for p in people]
	cells = {n: {} for n in names}

	for name, rows in _holidays({p.name: p.company for p in people}, first, last).items():
		for h in rows:
			cells[name][str(h.holiday_date)] = {"k": "holiday"}
	in_range = {"employee": ["in", names or [""]], "from_date": ["<=", last], "to_date": [">=", first]}
	for d in read_list("Leave Application", {**in_range, "docstatus": ["<", 2], "status": ["in", ["Open", "Approved"]]},
	                   ["employee", "leave_type", "from_date", "to_date", "status", "half_day", "half_day_date", "docstatus"], limit=0):
		for n in range(date_diff(min(d.to_date, last), max(d.from_date, first)) + 1):
			day = str(add_days(max(d.from_date, first), n))
			# A weekend inside a leave stays a weekend.
			if day in cells[d.employee]:
				continue
			half = d.half_day and str(d.half_day_date or d.from_date) == day
			cells[d.employee][day] = {"k": "leave" if d.docstatus else "asked", "t": d.leave_type, "half": bool(half), "doc": d.name}
	marked = {"Present": "in", "Work From Home": "home", "Absent": "absent", "Half Day": "half", "On Leave": "leave"}
	for d in read_list("Attendance", {"employee": ["in", names or [""]], "docstatus": 1, "attendance_date": ["between", [first, last]]},
	                   ["employee", "attendance_date", "status", "leave_type", "leave_application", "late_entry", "early_exit"], limit=0):
		cells[d.employee][str(d.attendance_date)] = {"k": marked.get(d.status, "in"), "t": d.leave_type, "late": bool(d.late_entry), "early": bool(d.early_exit),
		                                             "doc": d.leave_application, "mark": d.name}
	return {
		"start": str(first), "days": days, "today": nowdate(), "more": more, "company": company, "keeps": keeps_records(),
		"people": [{"name": p.name, "who": strip_html(p.employee_name or p.name), "role": strip_html(p.designation or ""),
		            "from": p.date_of_joining, "to": p.relieving_date, "cells": cells[p.name]} for p in people],
		"may": {"mark": can("Attendance", "create") and keeps_records(), "leave": can("Leave Application", "create")},
	}


def _holidays(companies, first, last):
	"""From the list of each employee, or of their company."""
	try:
		from hrms.utils.holiday_list import get_holiday_list_ranges_for_employees, get_holidays_in_ranges_map

		ranges = get_holiday_list_ranges_for_employees(companies, first, last, raise_exception=False)
		return get_holidays_in_ranges_map(ranges)
	except ImportError:
		from erpnext.setup.doctype.employee.employee import get_holiday_list_for_employee

		lists = {name: get_holiday_list_for_employee(name, raise_exception=False) for name in companies}
		rows = by_key(frappe.get_all("Holiday", filters={"parent": ["in", [v for v in set(lists.values()) if v] or [""]], "holiday_date": ["between", [first, last]]},
		                             fields=["parent", "holiday_date", "description", "weekly_off"], order_by="holiday_date asc", limit=0), "parent")
		return {name: rows.get(own, []) for name, own in lists.items() if own}


# ---- what one employee has left


def _balances(employee, date=None, application=None):
	from hrms.hr.doctype.leave_application.leave_application import get_leave_details

	found = get_leave_details(employee, date or nowdate(), leave_application=application)["leave_allocation"]
	return [{"type": kind, "total": flt(b["total_leaves"]), "taken": flt(b["leaves_taken"]), "asked": flt(b["leaves_pending_approval"]), "left": flt(b["remaining_leaves"])}
	        for kind, b in found.items()]


@frappe.whitelist()
def balances(employee: str):
	check_user(available)
	return _balances(employee)


# ---- the pages


@frappe.whitelist()
def board():
	"""The first page: what waits for an answer, and what is coming."""
	check_user(available)
	company, own = company_in_view(), own_employee()
	return {
		"company": company, "keeps": keeps_records(), "me": own and own.name, "today": nowdate(),
		"requests": _requests(company),
		"coming": _coming(company) if keeps_records() else [],
		"people": len(read_list("Employee", {"status": "Active", **({"company": company} if company else {})}, limit=0)) if keeps_records() else 0,
		"may": {d: can(d, "create") for d in ("Employee", "Leave Application", "Expense Claim")},
	}


def _coming(company):
	"""The next month of dates that somebody has to act on. Birthdays are left to ERPNext's own report."""
	today, last = nowdate(), add_days(nowdate(), 30)
	scope = {"status": "Active", **({"company": company} if company else {})}
	out = []
	for field, kind in (("date_of_joining", "joins"), ("contract_end_date", "contract"), ("final_confirmation_date", "confirm"), ("relieving_date", "leaves")):
		out += [{"kind": kind, "name": e.name, "who": strip_html(e.employee_name or e.name), "date": e.get(field)}
		        for e in read_list("Employee", {**scope, field: ["between", [today, last]]}, ["employee_name", field], order_by=f"{field} asc", limit=20)]
	return sorted(out, key=lambda c: str(c["date"]))


@frappe.whitelist()
def me():
	"""An employee's own page. Nothing on it is about anyone else."""
	check_user(available)
	own = own_employee()
	if not own:
		return {"me": None}
	mine = {"employee": own.name}
	asked = []
	for doctype, kind in REQUESTS.items():
		status = [f for f in ("status", "approval_status") if frappe.get_meta(doctype).has_field(f)] if can(doctype) else []
		asked += [{**_short(doctype, d), "status": d.get("approval_status") if d.docstatus == 0 else d.get("status"), "at": d.creation} for d in read_list(
			doctype, {**mine, "docstatus": ["<", 2]}, ["employee", "employee_name", "creation", "docstatus", *status, *kind["fields"]], order_by="creation desc", limit=10)]
	holidays = _holidays({own.name: own.company}, getdate(nowdate()), getdate(add_days(nowdate(), 120))).get(own.name, [])
	return {
		"me": own.name, "who": strip_html(own.employee_name or ""), "today": nowdate(),
		"balances": _balances(own.name),
		"asked": sorted(asked, key=lambda r: str(r["at"]), reverse=True)[:10],
		"slips": read_list("Salary Slip", {**mine, "docstatus": 1}, ["start_date", "end_date", "net_pay", "rounded_total", "currency"], order_by="start_date desc", limit=6),
		"holidays": [{"date": h.holiday_date, "name": strip_html(h.description or "")} for h in holidays if not h.weekly_off][:4],
		"check": _check_state(own.name),
		"may": {d: can(d, "create") for d in ("Leave Application", "Expense Claim", "Employee Advance", "Attendance Request")},
	}


def _check_state(employee):
	"""Coming in and going out, where the company lets employees record it themselves."""
	if not can("Employee Checkin", "create") or not _setting("allow_employee_checkin_from_mobile_app") or _setting("allow_geolocation_tracking"):
		return None
	last = frappe.get_all("Employee Checkin", filters={"employee": employee, "time": [">=", nowdate()]}, fields=["log_type", "time"], order_by="time desc", limit=1)
	return {"last": last[0].log_type if last else None, "at": last[0].time if last else None}


@frappe.whitelist(methods=["POST"])
def check(log_type: str):
	check_user(available)
	own = own_employee()
	if not own or log_type not in ("IN", "OUT") or not _check_state(own.name):
		raise frappe.PermissionError
	frappe.get_doc({"doctype": "Employee Checkin", "employee": own.name, "log_type": log_type, "time": now_datetime()}).insert()
	return _check_state(own.name)


@frappe.whitelist()
def reports():
	check_user(available)
	return permitted_reports(REPORTS)
