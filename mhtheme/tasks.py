"""The work that waits for one user: tasks assigned to them, and approvals."""

import frappe
from frappe.utils import getdate, nowdate, strip_html


def get():
	return _todos() + _approvals()


def _can(doctype, ptype="read"):
	return bool(frappe.db.exists("DocType", doctype)) and frappe.has_permission(doctype, ptype)


def _todos():
	rows = frappe.get_all(
		"ToDo",
		filters={"allocated_to": frappe.session.user, "status": "Open"},
		fields=["name", "description", "reference_type", "reference_name", "date", "priority"],
		order_by="creation desc",
		limit=50,
	)
	rows = sorted(rows, key=lambda r: (r.date is None, r.date or getdate()))[:20]
	return [
		{
			"kind": "todo",
			"name": r.name,
			"text": strip_html(r.description or "").strip()[:180],
			"doctype": r.reference_type or "ToDo",
			"docname": r.reference_name or r.name,
			"date": r.date,
			"late": bool(r.date and getdate(r.date) < getdate(nowdate())),
			"high": r.priority == "High",
		}
		for r in rows
	]


def _approvals():
	if not _can("Workflow Action"):
		return []
	rows = frappe.get_list(
		"Workflow Action",
		filters={"status": "Open"},
		fields=["reference_doctype", "reference_name", "workflow_state", "creation"],
		order_by="creation asc",
		limit=20,
	)
	return [
		{
			"kind": "approval",
			"text": r.workflow_state,
			"doctype": r.reference_doctype,
			"docname": r.reference_name,
			"date": getdate(r.creation),
		}
		for r in rows
	]


def day():
	"""What the "My day" screen shows: today's events, tasks and approvals, and the user's own requests."""
	return {"tasks": get(), "events": _events(), "requests": _requests()}


def _events():
	from frappe.desk.doctype.event.event import get_events

	if not _can("Event"):
		return []
	today = nowdate()
	return [
		{
			"name": e.name,
			"subject": strip_html(e.subject or ""),
			"starts_on": e.starts_on,
			"ends_on": e.ends_on,
			"all_day": e.all_day,
		}
		for e in get_events(today, today)
	][:20]


def _requests():
	"""The user's own leave, expenses and salary. Only with the HR app, and only for an employee."""
	employee = frappe.db.get_value("Employee", {"user_id": frappe.session.user, "status": "Active"})
	if not employee:
		return []
	out = []
	if _can("Leave Application", "create"):
		out.append({"doctype": "Leave Application", "left": _leave_left(employee)})
	if _can("Expense Claim", "create"):
		waiting = frappe.db.count("Expense Claim", {"employee": employee, "docstatus": ["<", 2], "status": ["in", ["Draft", "Unpaid"]]})
		out.append({"doctype": "Expense Claim", "waiting": waiting})
	if _can("Salary Slip"):
		last = frappe.db.get_value("Salary Slip", {"employee": employee, "docstatus": 1}, "end_date", order_by="end_date desc")
		out.append({"doctype": "Salary Slip", "last": last})
	return out


def _leave_left(employee):
	try:
		from hrms.hr.doctype.leave_application.leave_application import get_leave_details

		details = get_leave_details(employee, nowdate())
	except Exception:
		# The balance is a convenience. The button still works without it.
		return None
	return sum(row.get("remaining_leaves") or 0 for row in (details.get("leave_allocation") or {}).values())
