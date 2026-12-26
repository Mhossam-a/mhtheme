"""The document path: every document a deal went through, from the first quotation to the payment."""

import frappe
from frappe.utils import flt

SELLING = ["Quotation", "Sales Order", "Delivery Note", "Sales Invoice", "Payment Entry"]
BUYING = ["Material Request", "Purchase Order", "Purchase Receipt", "Purchase Invoice", "Payment Entry"]

# (row doctype, document that holds the row, field that names the earlier document, earlier doctype)
LINKS = [
	("Sales Order Item", "Sales Order", "prevdoc_docname", "Quotation"),
	("Delivery Note Item", "Delivery Note", "against_sales_order", "Sales Order"),
	("Delivery Note Item", "Delivery Note", "against_sales_invoice", "Sales Invoice"),
	("Sales Invoice Item", "Sales Invoice", "sales_order", "Sales Order"),
	("Sales Invoice Item", "Sales Invoice", "delivery_note", "Delivery Note"),
	("Purchase Order Item", "Purchase Order", "material_request", "Material Request"),
	("Purchase Receipt Item", "Purchase Receipt", "purchase_order", "Purchase Order"),
	("Purchase Receipt Item", "Purchase Receipt", "purchase_invoice", "Purchase Invoice"),
	("Purchase Invoice Item", "Purchase Invoice", "purchase_order", "Purchase Order"),
	("Purchase Invoice Item", "Purchase Invoice", "purchase_receipt", "Purchase Receipt"),
]
PAYABLE = ("Sales Order", "Sales Invoice", "Purchase Order", "Purchase Invoice")
AMOUNT = {"Payment Entry": "paid_amount", "Material Request": None}
DATE = dict.fromkeys(("Quotation", "Sales Order", "Purchase Order", "Material Request"), "transaction_date")
MAX_PER_STEP = 20


@frappe.whitelist()
def get(doctype: str, name: str):
	flow = _flow_for(doctype, name)
	if not flow or not frappe.has_permission(doctype, "read", doc=name):
		return None

	found = _walk(doctype, name)
	stages = []
	for step in flow:
		if not frappe.has_permission(step, "read"):
			continue
		docs = _read(step, found.get(step, ()), current=name if step == doctype else None)
		stages.append({"doctype": step, "docs": docs, "current": step == doctype})
	_add_progress(stages)
	return stages


def _flow_for(doctype, name):
	if doctype == "Payment Entry":
		kinds = frappe.get_all("Payment Entry Reference", filters={"parent": name}, pluck="reference_doctype")
		if any(k in SELLING for k in kinds):
			return SELLING
		return BUYING if any(k in BUYING for k in kinds) else None
	return next((flow for flow in (SELLING, BUYING) if doctype in flow), None)


def _earlier(doctype, names):
	for row, holder, field, target in LINKS:
		if holder == doctype:
			yield target, _pluck(row, {"parent": ["in", names], "parenttype": holder, field: ["is", "set"]}, field)
	if doctype == "Payment Entry":
		for target in PAYABLE:
			filters = {"parent": ["in", names], "reference_doctype": target}
			yield target, _pluck("Payment Entry Reference", filters, "reference_name")


def _later(doctype, names):
	for row, holder, field, target in LINKS:
		if target == doctype:
			yield holder, _pluck(row, {field: ["in", names], "parenttype": holder, "docstatus": ["<", 2]}, "parent")
	if doctype in PAYABLE:
		filters = {"reference_doctype": doctype, "reference_name": ["in", names], "docstatus": ["<", 2]}
		yield "Payment Entry", _pluck("Payment Entry Reference", filters, "parent")


def _pluck(doctype, filters, field):
	return frappe.get_all(doctype, filters=filters, pluck=field, distinct=True, limit=MAX_PER_STEP, order_by=None)


def _spread(start, step_from):
	"""Follows links in one direction until there is nothing new."""
	seen = {k: set(v) for k, v in start.items()}
	queue = [(k, list(v)) for k, v in start.items() if v]
	while queue:
		doctype, names = queue.pop()
		for target, hits in step_from(doctype, names):
			known = seen.setdefault(target, set())
			new = [n for n in hits if n and n not in known][: MAX_PER_STEP - len(known)]
			if new:
				known.update(new)
				queue.append((target, new))
	return seen


def _walk(doctype, name):
	earlier = _spread({doctype: {name}}, _earlier)
	# A payment can settle many unrelated deals, so follow only what led to it.
	return earlier if doctype == "Payment Entry" else _spread(earlier, _later)


def _read(doctype, names, current=None):
	if not names:
		return []
	meta = frappe.get_meta(doctype)
	amount = AMOUNT.get(doctype, "grand_total")
	currency = "paid_from_account_currency" if doctype == "Payment Entry" else "currency"
	wanted = {"date": DATE.get(doctype, "posting_date"), "amount": amount, "currency": currency, "status": "status"}
	wanted |= {"delivered": "per_delivered", "billed": "per_billed", "received": "per_received"}
	wanted["outstanding"] = "outstanding_amount"
	fields = ["name", "docstatus"] + [f"{f} as `{k}`" for k, f in wanted.items() if f and meta.has_field(f)]
	# get_list applies user permissions, so a document the user may not open is left out.
	docs = frappe.get_list(doctype, filters={"name": ["in", list(names)]}, fields=fields, order_by="creation asc")
	docs = [d for d in docs if d.docstatus < 2 or d.name == current]
	for d in docs:
		d.current = d.name == current
	return docs


def _add_progress(stages):
	"""Percent done for each step. A step with nothing in it has no percent."""
	docs = {s["doctype"]: [d for d in s["docs"] if d.docstatus == 1] for s in stages}

	def average(doctype, key):
		rows = docs.get(doctype) or []
		return sum(flt(d.get(key)) for d in rows) / len(rows) if rows else None

	for stage in stages:
		doctype, submitted = stage["doctype"], docs[stage["doctype"]]
		percent = 100.0 if submitted else 0.0 if stage["docs"] else None
		if submitted and doctype in ("Delivery Note", "Purchase Receipt"):
			order, key = ("Sales Order", "delivered") if doctype == "Delivery Note" else ("Purchase Order", "received")
			percent = _or(average(order, key), percent)
		elif submitted and doctype in ("Sales Invoice", "Purchase Invoice"):
			percent = _or(average("Sales Order" if doctype == "Sales Invoice" else "Purchase Order", "billed"), percent)
		elif submitted and doctype == "Payment Entry":
			bills = (docs.get("Sales Invoice") or []) + (docs.get("Purchase Invoice") or [])
			total = sum(flt(d.amount) for d in bills)
			if total > 0:
				percent = 100 * (1 - sum(flt(d.outstanding) for d in bills) / total)
		stage["percent"] = None if percent is None else round(min(max(percent, 0), 100))


def _or(value, fallback):
	return fallback if value is None else value
