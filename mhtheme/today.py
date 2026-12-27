"""What other people gave this user to do, whatever module it is in. The start page reads the work of each
module from the board of that module, so nothing here repeats it."""

import frappe
from frappe.utils import getdate, strip_html

MOST = 50


@frappe.whitelist()
def given():
	"""Documents that wait for an approval of this user, and what was assigned to them."""
	if frappe.get_cached_value("User", frappe.session.user, "user_type") != "System User":
		raise frappe.PermissionError
	return {"approvals": _approvals(), "tasks": _assigned()}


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
		            "text": "" if title in (None, r.reference_name) else text, "due": _due(r), "urgent": r.priority == "High",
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
