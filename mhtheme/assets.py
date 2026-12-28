"""What the company owns, as people ask about it: where is it, who has it, does it work, and when is it
serviced. Moving and repairing open ERPNext's own drafts. Only "serviced today" is written right away.
"""

import frappe
from frappe import _
from frappe.utils import add_days, flt, getdate, now_datetime, nowdate, strip_html

from mhtheme.lines import can, check_approval, check_user, company_of_user, confirm, permitted_reports, read_list, reads

GONE = ("Sold", "Scrapped", "Capitalized", "Cancelled")
MANY = 1000
# How far ahead a service or the end of an insurance is worth showing.
AHEAD = 30

REPORTS = ["Fixed Asset Register", "Asset Depreciation Ledger", "Asset Depreciations and Balances", "Asset Maintenance", "Asset Activity"]


def available():
	return (reads("Asset") and (can("Asset", "create") or can("Asset Repair", "create"))) or (reads("Asset Maintenance Log") and can("Asset Maintenance Log", "submit"))


def _names(doctype, field, keys):
	keys = {k for k in keys if k}
	return {r.name: strip_html(r[field] or r.name) for r in frappe.get_all(doctype, filters={"name": ["in", list(keys)]}, fields=["name", field], limit=0)} if keys else {}


@frappe.whitelist()
def board():
	"""Everything the company has, and what needs a hand: broken, due for service, or not confirmed yet."""
	check_user(available)
	company = company_of_user()
	own = {"company": company} if company else {}
	rows = read_list("Asset", {**own, "docstatus": ["<", 2], "status": ["not in", GONE]},
	                 ["asset_name", "asset_category", "location", "custodian", "status", "docstatus", "asset_quantity", "value_after_depreciation", "net_purchase_amount", "insurance_end_date", "company", "purchase_date", "depr_entry_posting_status"],
	                 order_by="asset_name asc", limit=MANY) if reads("Asset") else []
	assets = {r.name: r for r in rows}
	people = _names("Employee", "employee_name", {r.custodian for r in rows})
	repairs = read_list("Asset Repair", {"docstatus": 0, "repair_status": "Pending", **own}, ["asset", "failure_date", "description"], order_by="failure_date asc")
	today, until = getdate(), add_days(nowdate(), AHEAD)
	services = read_list("Asset Maintenance Log", {"docstatus": 0, "maintenance_status": ["in", ["Planned", "Overdue"]]},
	                     ["asset_name", "task_name", "due_date", "assign_to_name", "periodicity"], order_by="due_date asc")
	# Whoever repairs and services may not read the assets themselves, but has to know which one it is.
	known = {a.name: a for a in frappe.get_all("Asset", filters={"name": ["in", [*assets, *(r.asset for r in repairs), *(s.asset_name for s in services)] or [""]]}, fields=["name", "asset_name", "location", "company"], limit=0)}
	services = [s for s in services if s.asset_name in known and (not company or known[s.asset_name].company == company)]
	repairs = [r for r in repairs if r.asset in known]
	what = lambda name: strip_html(known[name].asset_name or name)
	where = lambda name: known[name].location
	broken = {r.asset for r in repairs}
	late = {s.asset_name for s in services if s.due_date and s.due_date < today}
	currency = frappe.get_cached_value("Company", company, "default_currency") if company else None
	return {
		"assets": [{
			"name": r.name, "what": what(r.name), "kind": r.asset_category, "place": r.location, "who": people.get(r.custodian), "employee": r.custodian, "qty": flt(r.asset_quantity),
			"value": flt(r.value_after_depreciation) or (flt(r.net_purchase_amount) if r.docstatus == 0 or r.status == "Submitted" else 0), "draft": r.docstatus == 0, "company": r.company,
			"state": "draft" if r.docstatus == 0 else "broken" if r.name in broken else "service" if r.name in late else "",
		} for r in rows],
		"repairs": [{"name": r.name, "asset": r.asset, "what": what(r.asset), "place": where(r.asset), "days": max((today - getdate(r.failure_date)).days, 0) if r.failure_date else 0, "text": strip_html(r.description or "")[:140]} for r in repairs],
		"services": [{"name": s.name, "asset": s.asset_name, "what": what(s.asset_name), "place": where(s.asset_name), "task": s.task_name, "due": s.due_date, "who": s.assign_to_name} for s in services if s.due_date and s.due_date <= getdate(until)],
		"insurance": [{"name": r.name, "what": what(r.name), "due": r.insurance_end_date} for r in sorted(rows, key=lambda r: str(r.insurance_end_date or "")) if r.docstatus == 1 and r.insurance_end_date and r.insurance_end_date <= getdate(until)],
		"unposted": [{"name": r.name, "what": what(r.name)} for r in rows if r.depr_entry_posting_status == "Failed"],
		"drafts": [{"name": r.name, "what": what(r.name), "date": r.purchase_date} for r in rows if r.docstatus == 0],
		"currency": currency,
		"company": company,
		"sees": reads("Asset"),
		"capped": len(rows) >= MANY,
		"may": {"Asset": can("Asset", "create"), "move": can("Asset Movement", "create"), "repair": can("Asset Repair", "create"), "plan": can("Asset Maintenance", "create"), "service": can("Asset Maintenance Log", "submit")},
	}


@frappe.whitelist()
def move_draft(asset: str, place: str | None = None, employee: str | None = None):
	"""A movement of one thing to another place, another person, or both. ERPNext has a name for each case."""
	check_user(available)
	frappe.has_permission("Asset Movement", "create", throw=True)
	doc = frappe.get_doc("Asset", asset)
	doc.check_permission("read")
	place, employee = place or doc.location, employee or None
	moved, handed = place != doc.location, employee != (doc.custodian or None)
	if not moved and not handed:
		frappe.throw(_("It is already there.", context="Mhtheme"))
	if moved and not handed:
		purpose = "Transfer"
	elif not employee:
		purpose = "Receipt"
	elif not moved:
		purpose = "Issue"
	else:
		purpose = "Transfer and Issue" if doc.custodian else "Receipt"
	move = frappe.new_doc("Asset Movement")
	move.update({"company": doc.company, "purpose": purpose, "transaction_date": now_datetime()})
	move.append("assets", {
		"asset": doc.name, "asset_name": doc.asset_name, "source_location": doc.location, "target_location": None if purpose == "Issue" else place,
		"from_employee": doc.custodian if handed else None, "to_employee": employee if handed else None,
	})
	return move.as_dict()


@frappe.whitelist(methods=["POST"])
def serviced(name: str, note: str | None = None):
	"""The service was done today. ERPNext then plans the next one."""
	check_user(available)
	doc = frappe.get_doc("Asset Maintenance Log", name)
	doc.check_permission("submit")
	check_approval(doc, confirming=True)
	doc.update({"maintenance_status": "Completed", "completion_date": nowdate()})
	if (note or "").strip():
		doc.actions_performed = frappe.utils.escape_html(note.strip())
	doc.save()
	confirm(doc)
	return frappe.db.get_value("Asset Maintenance Task", doc.task, "next_due_date")


@frappe.whitelist()
def reports():
	check_user(available)
	return permitted_reports(REPORTS)
