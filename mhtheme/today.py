"""What other people gave this user to do, whatever module it is in. The start page reads the work of each
module from the board of that module, so nothing here repeats it."""

import frappe
from frappe.utils import flt, getdate, strip_html

from mhtheme.lines import read_list

MOST = 50
# The sum of a document, by the name that its doctype gives it.
SUMS = ("grand_total", "total_claimed_amount", "paid_amount", "advance_amount", "total_debit")


@frappe.whitelist()
def given():
	"""Documents that wait for an approval of this user, and what was assigned to them."""
	if frappe.get_cached_value("User", frappe.session.user, "user_type") != "System User":
		raise frappe.PermissionError
	approvals, tasks = _approvals(), _assigned()
	facts = _facts([(r["doctype"], r["name"]) for r in approvals] + [(r["doctype"], r["doc"]) for r in tasks if r["doctype"]])
	return {"approvals": [{**r, **facts.get((r["doctype"], r["name"]), {})} for r in approvals],
	        "tasks": [{**r, **facts.get((r["doctype"], r["doc"]), {})} for r in tasks]}


def _facts(documents):
	"""How much, how long and from when, so a request can be judged from the list. Read as a list of ERPNext,
	which leaves out the fields that this user may not see."""
	out = {}
	for doctype in {d for d, _name in documents}:
		meta = frappe.get_meta(doctype)
		if meta.issingle:
			continue
		amount = next((f for f in SUMS if meta.has_field(f)), None)
		days = "total_leave_days" if meta.has_field("total_leave_days") else None
		start = "from_date" if days else None
		# A journal entry is summed in the currency of its company.
		more = [f for f in ("currency", "company") if meta.has_field(f) and not (f == "currency" and amount == "total_debit")]
		wanted = [f for f in (amount, days, start) if f]
		if not wanted:
			continue
		for r in read_list(doctype, {"name": ["in", [n for d, n in documents if d == doctype]]}, wanted + more):
			row = out[(doctype, r.name)] = {}
			# A field that is masked for this user comes back as text.
			if isinstance(r.get(amount), int | float) and flt(r.get(amount)):
				row.update(amount=flt(r.get(amount)), currency=r.get("currency") or (r.get("company") and frappe.get_cached_value("Company", r.company, "default_currency")))
			if days and r.get(days):
				row.update(days=flt(r.get(days)), **{"from": r.get(start)})
	return out


def _approvals():
	"""ERPNext keeps an open action for each document at a step that one of the user's roles may move."""
	rows = frappe.get_all("Workflow Action", filters={"status": "Open", "name": ["in", _for_my_roles()]},
	                      fields=["reference_doctype", "reference_name", "workflow_state", "creation"], order_by="creation asc", limit=MOST)
	out, seen = [], set()
	for r in rows:
		key = (r.reference_doctype, r.reference_name)
		if key not in seen and _readable(*key):
			seen.add(key)
			out.append({"doctype": key[0], "name": key[1], "what": _title(*key), "state": r.workflow_state, "since": r.creation})
	return out


def _for_my_roles():
	roles = frappe.get_roles()
	return frappe.get_all("Workflow Action Permitted Role", filters={"role": ["in", roles], "parenttype": "Workflow Action"}, pluck="parent", distinct=True, limit=0) or [""]


def _assigned():
	rows = frappe.get_all("ToDo", filters={"allocated_to": frappe.session.user, "status": "Open"},
	                      fields=["name", "description", "date", "priority", "reference_type", "reference_name", "assigned_by", "assigned_by_full_name", "creation"],
	                      order_by="creation asc", limit=MOST)
	out = []
	for r in rows:
		about = (r.reference_type, r.reference_name) if r.reference_type and r.reference_name else None
		if about and not _readable(*about):
			continue
		title = _title(*about) if about else None
		text = " ".join(strip_html(r.description or "").split())[:140]
		# Without a note, ERPNext writes one that only names the document.
		if about and (r.reference_name in text or text == title):
			text = ""
		out.append({"name": r.name, "doctype": about and about[0], "doc": about and about[1], "what": (text or title) if title == r.reference_name else title or text or r.name,
		            "text": "" if title in (None, r.reference_name) else text, "due": _due(r), "urgent": r.priority == "High", "since": r.creation,
		            "by": strip_html(r.assigned_by_full_name or "") if r.assigned_by and r.assigned_by != frappe.session.user else ""})
	return sorted(out, key=lambda r: (str(r["due"] or "9999"), not r["urgent"]))


def _due(todo):
	"""ERPNext dates an assignment on the day it is made when nobody gives it a date. That one is no deadline."""
	return None if todo.date == getdate(todo.creation) else todo.date


def _readable(doctype, name):
	return bool(frappe.db.exists("DocType", doctype) and frappe.db.exists(doctype, name) and frappe.has_permission(doctype, "read", doc=name))


def _title(doctype, name):
	field = frappe.get_meta(doctype).get_title_field()
	return strip_html(str(frappe.db.get_value(doctype, name, field) or name)) if field != "name" else name
