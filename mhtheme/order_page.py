"""The page a customer opens to follow one order, and the link that opens it."""

from urllib.parse import quote

import frappe
from frappe import _
from frappe.utils import add_days, flt, get_url, getdate, nowdate

LINK_DAYS = 90


@frappe.whitelist(methods=["POST"])
def link(name: str):
	"""A link for the customer. It uses Frappe's own share key, which can be deleted to close the link."""
	order = frappe.get_doc("Sales Order", name)
	order.check_permission("email")
	if order.docstatus != 1:
		frappe.throw(_("Submit the order first.", context="Mhtheme"))
	key = order.get_document_share_key(expires_on=add_days(nowdate(), LINK_DAYS))
	return {"url": get_url(f"/order-status?name={quote(name)}&key={key}"), "days": LINK_DAYS}


def allowed(order, key):
	if key:
		found = frappe.db.get_value(
			"Document Share Key",
			{"reference_doctype": order.doctype, "reference_docname": order.name, "key": str(key)},
			["name", "expires_on"],
			as_dict=True,
		)
		if found and (not found.expires_on or getdate(found.expires_on) >= getdate(nowdate())):
			return True
	return frappe.session.user != "Guest" and bool(frappe.has_website_permission(order))


def read(order):
	"""Only what the customer already knows about their own order, and nothing internal."""
	picking = any(flt(d.get("picked_qty")) for d in order.items)
	items = []
	for d in order.items:
		steps = [flt(d.qty)]
		if picking:
			# Picking is counted in the stock unit, and the order in the unit it was sold in.
			picked = flt(d.get("picked_qty")) / (flt(d.conversion_factor) or 1)
			steps.append(min(max(picked, flt(d.delivered_qty)), flt(d.qty)))
		steps.append(min(flt(d.delivered_qty), flt(d.qty)))
		items.append({"name": d.item_name, "value": flt(d.amount), "unit": _(d.uom, context="Mhtheme"), "steps": steps})
	delivered = flt(order.per_delivered)
	return {
		"items": items,
		"picking": picking,
		"state": "done" if delivered >= 99.99 else "part" if delivered > 0 else "waiting",
		"date": order.delivery_date,
		"late": bool(order.delivery_date and delivered < 99.99 and getdate(order.delivery_date) < getdate(nowdate())),
		"owed": _owed(order),
	}


def _owed(order):
	"""What is unpaid on invoices that hold this order and nothing else, in the currency of the order."""
	invoices = frappe.get_all(
		"Sales Invoice Item", filters={"sales_order": order.name, "docstatus": 1}, pluck="parent", distinct=True, order_by=None
	)
	owed = 0
	for name in invoices:
		orders = set(frappe.get_all("Sales Invoice Item", filters={"parent": name}, pluck="sales_order"))
		if orders == {order.name}:
			amount, currency = frappe.db.get_value(
				"Sales Invoice", name, ["outstanding_amount", "party_account_currency"]
			)
			owed += flt(amount) if currency == order.currency else 0
	return owed
