"""What the pages of all modules share: reading documents with the user's own permissions, and the
steps and lines that a purchase or a sale is shown as."""

from collections import defaultdict

import frappe
from frappe import _
from frappe.utils import cint, date_diff, flt, strip_html

# Reading stops here. The page says so, and the oldest ones come first.
MOST = 300


def can(doctype, ptype="read"):
	return bool(frappe.db.exists("DocType", doctype)) and bool(frappe.has_permission(doctype, ptype))


def reads(doctype):
	"""Read by role. Who is only given one document may read that one, and Frappe then also says yes to the whole."""
	return bool(frappe.db.exists("DocType", doctype)) and bool(frappe.permissions.get_role_permissions(frappe.get_meta(doctype)).get("read"))


def company_of_user():
	return frappe.defaults.get_user_default("Company")


def read_list(doctype, filters=None, fields=None, **kwargs):
	"""The user's own permissions decide what comes back. Nothing, when they may not read the doctype."""
	if not can(doctype):
		return []
	kwargs.setdefault("limit", MOST)
	return frappe.get_list(doctype, filters=filters or {}, fields=["name", *(fields or [])], **kwargs)


def read_rows(child, parent_type, parents=None, fields=None, **filters):
	"""Rows of documents. `parents` are documents the user was already allowed to read."""
	if parents is not None:
		if not parents:
			return []
		filters["parent"] = ["in", list(parents)]
	return frappe.get_all(
		child,
		filters={"parenttype": parent_type, **filters},
		fields=["name", "parent", *(fields or [])],
		order_by="parent, idx",
		limit=0,
	)


def by_key(rows, key):
	out = defaultdict(list)
	for row in rows:
		if row.get(key):
			out[row.get(key)].append(row)
	return out


# ---- the small pieces a line is made of


def unique(values):
	return list(dict.fromkeys(v for v in values if v))


def docs_of(rows, docs):
	return [docs[n] for n in unique(r.parent for r in rows) if n in docs]


def make_step(state, text=None, docs=None, **more):
	step = {"state": state, "text": text, **more}
	if docs and docs[1]:
		step["docs"] = [{"doctype": docs[0], "name": n} for n in docs[1]]
	return step


def step_done(text=None, date=None, docs=None):
	return make_step("done", text, docs, date=date)


def step_skip():
	return make_step("skip")


def step_later():
	return make_step("later")


def step_now(text, action=None, due=None, today=None, docs=None):
	late = max(date_diff(today, due), 0) if due and today else 0
	return make_step("now", text, docs, action=action, due=due, late=late)


def act_open(doctype, name, kind="review"):
	return {"kind": kind, "doctype": doctype, "name": name}


def act_make(kind, method, source):
	return {"kind": kind, "method": method, "source": source}


def part_of(items, moved, whole, percent):
	"""In units when every item is counted the same way. Adding boxes to metres would say nothing."""
	if len({i.uom for i in items}) == 1:
		of = sum(flt(i.get(whole)) for i in items)
		return {"done": min(sum(flt(i.get(moved)) for i in items), of), "of": of}
	return {"percent": cint(percent)}


def make_line(module, order, doctype, name, who, items, steps, amount, currency, date, party=None):
	# The step to show first: what is late, then what comes first on the way.
	waiting = [s for s in order if steps[s]["state"] == "now"]
	current = max(waiting, key=lambda s: (steps[s].get("late") or 0, -order.index(s))) if waiting else None
	step = steps[current] if current else {}
	return {
		"module": module,
		"doctype": doctype,
		"name": name,
		"who": strip_html(who or "") or None,
		"party": party,
		"items": unique(strip_html(i.item_name or i.item_code or "") for i in items)[:4],
		"count": len(items),
		"amount": flt(amount),
		"currency": currency,
		"date": date,
		"steps": steps,
		"current": current,
		"late": cint(step.get("late")),
		"due": step.get("due"),
	}


def check_user(available):
	if frappe.get_cached_value("User", frappe.session.user, "user_type") != "System User" or not available():
		raise frappe.PermissionError


def approval_of(doctype):
	"""The approval workflow of a kind of document, if the site has one."""
	from frappe.model.workflow import get_workflow_name

	name = get_workflow_name(doctype)
	return frappe.get_cached_doc("Workflow", name) if name else None


def check_approval(doc, confirming=False):
	"""A document in an approval workflow is confirmed there and nowhere else, and changed only by whoever its state allows.

	ERPNext keeps to this by not showing the buttons on its form. A button of the theme works from outside the form,
	so it has to ask.
	"""
	workflow = approval_of(doc.doctype)
	if not workflow:
		return
	state = doc.get(workflow.workflow_state_field) or workflow.states[0].state
	allowed = {s.allow_edit for s in workflow.states if s.state == state} & set(frappe.get_roles())
	if confirming or not allowed:
		frappe.throw(_("{0} goes through an approval. Open it and choose the next step from Actions.", context="Mhtheme").format(frappe.utils.get_link_to_form(doc.doctype, doc.name)))


def confirm(doc):
	check_approval(doc, confirming=True)
	doc.submit()


def drafted_quantities(child, parent, field, keys):
	"""How much of each row is already on a document that was not submitted yet, in stock units."""
	out = defaultdict(float)
	for row in read_rows(child, parent, None, [field, "stock_qty"], **{field: ["in", keys]}, docstatus=0) if keys else []:
		out[row.get(field)] += flt(row.stock_qty)
	return out


def not_billed(notes, moved, billed):
	"""Goods that moved and are on no invoice yet. The notes know best. Percentages of an order count
	quantities on one side and money on the other, so they only help someone who may not read the notes."""
	sent = [n for n in notes if n.docstatus == 1]
	if sent:
		return [n for n in sent if flt(n.per_billed) < 99.99 and n.status not in ("Completed", "Closed", "Return Issued")]
	return flt(moved) > flt(billed) + 0.01


def on_shelf(places, always=False):
	"""What is on the shelf now, for each item in its warehouse. Items that are not kept in stock are left out."""
	places = {(item, warehouse) for item, warehouse in places if item and warehouse}
	if not places or not can("Bin"):
		return {}
	# Where stock may go below zero, the count on the shelf does not decide what can leave.
	if not always and cint(frappe.db.get_single_value("Stock Settings", "allow_negative_stock")):
		return {}
	kept = set(frappe.get_all("Item", filters={"name": ["in", list({i for i, w in places})], "is_stock_item": 1}, pluck="name", limit=0))
	out = {place: 0.0 for place in places if place[0] in kept}
	for b in frappe.get_all("Bin", filters={"item_code": ["in", list(kept)], "warehouse": ["in", list({w for i, w in places})]},
	                        fields=["item_code", "warehouse", "actual_qty"], limit=0) if kept else []:
		if (b.item_code, b.warehouse) in out:
			out[(b.item_code, b.warehouse)] = flt(b.actual_qty)
	return out


def permitted_reports(names):
	return [n for n in names if frappe.db.exists("Report", {"name": n, "disabled": 0}) and frappe.get_cached_doc("Report", n).is_permitted()]
