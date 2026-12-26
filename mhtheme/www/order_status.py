import frappe
from frappe import _
from frappe.utils.jinja_globals import is_rtl
from frappe.utils import flt, fmt_money, format_date

from mhtheme import order_page

no_cache = 1
sitemap = 0

# How many items get a strand of their own. The rest share one, and the list below names them all.
STRANDS = 4


def get_context(context):
	name, key = frappe.form_dict.get("name"), frappe.form_dict.get("key")
	order = frappe.get_doc("Sales Order", name) if name and frappe.db.exists("Sales Order", str(name)) else None
	# A wrong number and a wrong key get the same answer, so nobody can use this page to find orders.
	found = bool(order) and order.docstatus == 1 and order_page.allowed(order, key)
	if found and order.language:
		frappe.local.lang = order.language
	context.found = found
	context.lang = frappe.local.lang or "en"
	context.dir = "rtl" if is_rtl() else "ltr"
	if not found:
		context.title = _("This link does not work", context="Mhtheme")
		return context

	data = order_page.read(order)
	date = format_date(data["date"], "EEEE d MMMM") if data["date"] else ""
	context.title = {
		"done": _("All of your order has arrived", context="Mhtheme"),
		"part": _("Part of your order has arrived", context="Mhtheme"),
		"waiting": _("Your order is being prepared", context="Mhtheme"),
	}[data["state"]]
	if data["state"] == "done" or not date:
		context.note = ""
	elif data["late"]:
		context.note = _("It was expected on {0}. Contact us for the new date.", context="Mhtheme").format(date)
	else:
		context.note = _("Expected on {0}", context="Mhtheme").format(date)
	context.order = order.name
	context.company = order.company
	context.stages = [_("Confirmed", context="Mhtheme")] + ([_("Ready", context="Mhtheme")] if data["picking"] else []) + [_("With you", context="Mhtheme")]
	context.items = [{**i, "text": _step_text(i)} for i in data["items"]]
	context.strands = _strands(data["items"])
	money = lambda value: fmt_money(value, currency=order.currency)
	context.total = money(order.rounded_total or order.grand_total)
	context.owed = money(data["owed"]) if data["owed"] > 0 else None
	context.phone, context.email = frappe.db.get_value("Company", order.company, ["phone_no", "email"]) or (None, None)
	return context


def _number(value):
	return frappe.format(value, {"fieldtype": "Float", "precision": 2}).rstrip("0").rstrip(".") if value % 1 else str(int(value))


def _step_text(item):
	return _("{0} of {1}", context="Mhtheme").format(_number(item["steps"][-1]), _number(item["steps"][0]))


def _strands(items):
	"""Each strand is as wide as the item is worth, and gets thinner by the share that did not get further."""
	items = sorted(items, key=lambda i: -i["value"])
	split = len(items) if len(items) <= STRANDS + 1 else STRANDS
	out = [
		{"name": i["name"], "value": i["value"], "steps": [s / i["steps"][0] if i["steps"][0] else 0 for s in i["steps"]]}
		for i in items[:split]
	]
	rest = items[split:]
	if rest:
		value = sum(i["value"] for i in rest) or 1
		share = lambda n: sum(i["value"] * flt(i["steps"][n]) / (i["steps"][0] or 1) for i in rest) / value
		steps = [share(n) for n in range(len(rest[0]["steps"]))]
		out.append({"name": _("{0} other items", context="Mhtheme").format(len(rest)), "value": value, "steps": steps})
	return out
