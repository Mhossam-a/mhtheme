"""Quality as a day of work: which goods wait for an inspection, what failed, and which problems are open.
A document that needs an inspection cannot be confirmed without it, so those come first.
"""

import frappe
from frappe.utils import add_days, cint, flt, getdate, nowdate, strip_html

from mhtheme.lines import by_key, can, check_user, company_of_user, permitted_reports, read_list, read_rows, reads

# Each document that can need an inspection, the switch on the item, and which way the goods go.
SOURCES = [
	("Purchase Receipt", "inspection_required_before_purchase", "Incoming", "supplier_name"),
	("Purchase Invoice", "inspection_required_before_purchase", "Incoming", "supplier_name"),
	("Subcontracting Receipt", "inspection_required_before_purchase", "Incoming", "supplier_name"),
	("Delivery Note", "inspection_required_before_delivery", "Outgoing", "customer_name"),
	("Sales Invoice", "inspection_required_before_delivery", "Outgoing", "customer_name"),
	("Stock Entry", None, "In Process", None),
]
# Failures and the share of failures are of the last three months.
BACK = 90

REPORTS = ["Quality Inspection Summary", "Review"]


def available():
	return can("Quality Inspection", "create") or can("Non Conformance", "create")


def inspects():
	return reads("Quality Inspection") and can("Quality Inspection", "create")


@frappe.whitelist()
def board():
	"""What waits for an inspection, what failed, and the problems that are still open."""
	check_user(available)
	company = company_of_user()
	own = {"company": company} if company else {}
	out = {"waiting": [], "failed": [], "items": [], "inspects": inspects()}
	if out["inspects"]:
		out.update({"waiting": _waiting(own), **_results(own)})
		# Without a look at any receipt or delivery, an empty list would say that nothing waits.
		out["blind"] = not any(reads(s[0]) for s in SOURCES)
	mine = {} if can("Quality Action", "write") else {"owner": frappe.session.user}
	problems = read_list("Non Conformance", {"status": "Open", **mine}, ["subject", "procedure", "creation", "full_name", "corrective_action"], order_by="creation asc") if reads("Non Conformance") else []
	out["problems"] = [{"name": p.name, "what": strip_html(p.subject or p.name), "days": (getdate() - getdate(p.creation)).days, "who": strip_html(p.full_name or ""), "answered": bool(strip_html(p.corrective_action or "").strip())} for p in problems]
	out["actions"], out["reviews"] = [], []
	if can("Quality Action", "write"):
		out["actions"] = _actions()
		out["reviews"] = [{"name": r.name, "what": strip_html(r.goal or r.name), "date": r.date} for r in read_list("Quality Review", {"status": "Open"}, ["goal", "date"], order_by="date asc")]
	out["may"] = {d: can(d, "create") for d in ("Quality Inspection", "Non Conformance")}
	return out


def _waiting(own):
	"""Rows of drafts whose item must be inspected, those with an inspection that is not confirmed included."""
	drafts = {q.name: q for q in read_list("Quality Inspection", {"docstatus": 0}, ["reference_type", "reference_name", "item_code", "item_name", "sample_size", "status", "child_row_reference", "inspection_type", "creation"], order_by="creation asc")}
	out, used = [], set()
	for doctype, switch, way, party in SOURCES:
		if not frappe.db.exists("DocType", doctype) or not reads(doctype):
			continue
		filters = {**own, "docstatus": 0}
		if doctype in ("Purchase Invoice", "Sales Invoice"):
			filters["update_stock"] = 1
		if doctype == "Stock Entry":
			filters["inspection_required"] = 1
		docs = {d.name: d for d in read_list(doctype, filters, ["creation", *([party] if party else [])], order_by="creation asc")}
		child = "Stock Entry Detail" if doctype == "Stock Entry" else f"{doctype} Item"
		rows = read_rows(child, doctype, list(docs), ["item_code", "item_name", "qty", "quality_inspection", *(["is_finished_item"] if doctype == "Stock Entry" else [])])
		if switch:
			needs = set(frappe.get_all("Item", filters={"name": ["in", list({r.item_code for r in rows}) or [""]], switch: 1}, pluck="name", limit=0))
			rows = [r for r in rows if r.item_code in needs]
		else:
			rows = [r for r in rows if cint(r.is_finished_item)] or rows
		confirmed = set(frappe.get_all("Quality Inspection", filters={"name": ["in", [r.quality_inspection for r in rows if r.quality_inspection] or [""]], "docstatus": 1}, pluck="name", limit=0))
		for r in rows:
			if r.quality_inspection in confirmed:
				continue
			draft = next((q for q in drafts.values() if q.name == r.quality_inspection or q.child_row_reference == r.name or (not q.child_row_reference and q.reference_name == r.parent and q.item_code == r.item_code)), None)
			if draft:
				used.add(draft.name)
			doc = docs[r.parent]
			out.append({"doctype": doctype, "doc": r.parent, "row": r.name, "item": r.item_code, "what": strip_html(r.item_name or r.item_code), "qty": flt(r.qty), "way": way,
			            "party": strip_html(doc.get(party) or "") if party else "", "days": (getdate() - getdate(doc.creation)).days, "draft": draft and draft.name})
	# An inspection that was started for something else still has to be finished.
	for q in drafts.values():
		if q.name not in used:
			out.append({"doctype": q.reference_type, "doc": q.reference_name, "row": None, "item": q.item_code, "what": strip_html(q.item_name or q.item_code or ""), "qty": flt(q.sample_size), "way": q.inspection_type,
			            "party": "", "days": (getdate() - getdate(q.creation)).days, "draft": q.name})
	return sorted(out, key=lambda r: -r["days"])


def _results(own):
	rows = read_list("Quality Inspection", {**({"company": ["in", [own["company"], ""]]} if own else {}), "docstatus": 1, "report_date": [">=", add_days(nowdate(), -BACK)]},
	                 ["item_code", "item_name", "status", "report_date", "reference_type", "reference_name"], order_by="report_date desc", limit=1000)
	readings = by_key(read_rows("Quality Inspection Reading", "Quality Inspection", [r.name for r in rows if r.status == "Rejected"], ["specification", "status"]), "parent")
	items = {}
	for r in rows:
		item = items.setdefault(r.item_code, {"item": r.item_code, "what": strip_html(r.item_name or r.item_code), "all": 0, "bad": 0})
		item["all"] += 1
		item["bad"] += r.status == "Rejected"
	return {
		"failed": [{"name": r.name, "what": strip_html(r.item_name or r.item_code), "date": r.report_date, "doctype": r.reference_type, "doc": r.reference_name,
		            "why": [x.specification for x in readings.get(r.name, []) if x.status == "Rejected"]} for r in rows if r.status == "Rejected"][:20],
		"items": sorted((i for i in items.values() if i["bad"]), key=lambda i: (-i["bad"] / i["all"], -i["bad"]))[:8],
		"passed": sum(1 for r in rows if r.status == "Accepted"), "all": len(rows),
	}


def _actions():
	names = {a.name: a for a in read_list("Quality Action", {"status": "Open"}, ["date", "corrective_preventive"], order_by="date asc")}
	rows = [r for r in read_rows("Quality Action Resolution", "Quality Action", list(names), ["problem", "resolution", "status", "responsible", "completion_by"]) if r.status != "Completed"]
	out = [{"name": r.parent, "what": strip_html(r.resolution or r.problem or r.parent)[:140], "who": strip_html(frappe.utils.get_fullname(r.responsible) or "") if r.responsible else "", "due": r.completion_by} for r in rows]
	return sorted(out, key=lambda r: str(r["due"] or "9999"))


@frappe.whitelist()
def inspect_draft(doctype: str, name: str, row: str):
	"""An inspection of one row, with the questions of its item already in it."""
	check_user(available)
	frappe.has_permission("Quality Inspection", "create", throw=True)
	source = next((s for s in SOURCES if s[0] == doctype), None)
	if not source:
		raise frappe.ValidationError
	parent = frappe.get_doc(doctype, name)
	parent.check_permission("read")
	line = next((r for r in parent.items if r.name == row), None)
	if not line:
		raise frappe.ValidationError
	doc = frappe.new_doc("Quality Inspection")
	doc.update({
		"company": parent.company, "inspection_type": source[2], "reference_type": doctype, "reference_name": name, "item_code": line.item_code, "item_name": line.item_name, "description": line.description,
		"sample_size": min(flt(line.qty), 1) or 1, "batch_no": line.get("batch_no"), "child_row_reference": line.name, "inspected_by": frappe.session.user, "report_date": nowdate(),
	})
	doc.get_item_specification_details()
	return doc.as_dict()


@frappe.whitelist()
def reports():
	check_user(available)
	return permitted_reports(REPORTS)
