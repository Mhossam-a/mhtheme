"""What was paid for an item before, and where it is now, for who fills in a sale or a purchase. It only reads.

A price comes from the order or, where there was none, from the invoice itself: many people sell and buy without orders."""

import frappe
from frappe.utils import flt

from mhtheme.lines import can, check_user, company_of_user, read_list, read_rows, unique

SIDES = {
	"sell": {"party": "customer", "party_name": "customer_name", "order": "Sales Order", "invoice": "Sales Invoice", "link": "so_detail"},
	"buy": {"party": "supplier", "party_name": "supplier_name", "order": "Purchase Order", "invoice": "Purchase Invoice", "link": "po_detail"},
}
DATES = {"Sales Order": "transaction_date", "Purchase Order": "transaction_date", "Sales Invoice": "posting_date", "Purchase Invoice": "posting_date"}
# Only the newest documents are looked through, so a busy item does not slow the form down.
NEWEST = 200
SHOWN = 4
PLACES = 5


def _sees_rates(child, parent):
	"""A company can close the rate for some roles, or show it masked. Then nothing here tells it."""
	meta = frappe.get_meta(child)
	df = meta.get_field("rate")
	masked = {f.fieldname for f in meta.get_masked_fields(parent)} if hasattr(meta, "get_masked_fields") else set()
	return bool(df) and (df.permlevel or 0) in meta.get_permlevel_access("read", parent) and not masked & {"rate", "base_rate"}


def deals(way, items, party=None, company=None, but_party=None):
	"""The lines that these items were sold or bought on, the latest first, from what this user may read."""
	company = company or company_of_user()
	if not items:
		return []
	side, out = SIDES[way], []
	for doctype in (side["invoice"], side["order"]):
		child, date = f"{doctype} Item", DATES[doctype]
		if not can(doctype) or not _sees_rates(child, doctype):
			continue
		filters = {"docstatus": 1, **({"company": company} if company else {})}
		if doctype == side["invoice"]:
			filters["is_return"] = 0
			if way == "sell":
				filters["is_debit_note"] = 0
		if party:
			filters[side["party"]] = party
		else:
			filters["name"] = ["in", unique(frappe.get_all(child, filters={"item_code": ["in", items], "docstatus": 1}, pluck="parent", order_by="creation desc", limit=NEWEST * 2))]
			if but_party:
				filters[side["party"]] = ["!=", but_party]
		documents = {d.name: d for d in read_list(doctype, filters, [f"{side['party']} as party", f"{side['party_name']} as who", f"{date} as date", "currency", "creation"],
		                                          order_by=f"{date} desc, creation desc", limit=NEWEST)}
		link = [side["link"]] if doctype == side["invoice"] else []
		for r in read_rows(child, doctype, list(documents), ["item_code", "rate", "base_rate", "qty", "uom", "conversion_factor", *link], item_code=["in", items]):
			if not flt(r.base_rate):
				continue
			d, factor = documents[r.parent], flt(r.conversion_factor) or 1
			out.append(frappe._dict(row=r.name, of=r.get(side["link"]), item=r.item_code, doctype=doctype, name=r.parent, date=d.date, creation=d.creation, party=d.party, who=d.who or d.party,
			                        qty=flt(r.qty), uom=r.uom, currency=d.currency, own=flt(r.rate) / factor, price=flt(r.base_rate) / factor))
	# An invoice says what was really charged, so its order is not told beside it.
	billed = {r.of for r in out if r.of}
	return sorted((r for r in out if r.row not in billed), key=lambda r: (str(r.date), str(r.creation)), reverse=True)


def last_prices(way, items, party=None, company=None):
	out = {}
	for r in deals(way, items, party, company):
		out.setdefault(r.item, {k: r[k] for k in ("price", "own", "currency", "date", "who", "doctype", "name")})
	return out


def shelves(items, company):
	"""Where each item is, in the warehouses of this company that the user may see. The fullest first."""
	if not items or not can("Bin"):
		return {}
	places = {w.name: w.warehouse_name for w in read_list("Warehouse", {"is_group": 0, **({"company": company} if company else {})}, ["warehouse_name"], limit=0)}
	bins = frappe.get_all("Bin", filters={"item_code": ["in", items], "warehouse": ["in", list(places)], "actual_qty": ["!=", 0]},
	                      fields=["item_code", "warehouse", "actual_qty"], order_by="actual_qty desc", limit=0) if places else []
	out = {i: [] for i in frappe.get_all("Item", filters={"name": ["in", items], "is_stock_item": 1}, pluck="name", limit=0)}
	for b in bins:
		if b.item_code in out:
			out[b.item_code].append({"warehouse": b.warehouse, "label": places[b.warehouse], "qty": flt(b.actual_qty)})
	return out


@frappe.whitelist()
def past(way: str, item: str, party: str | None = None, company: str | None = None):
	"""The last prices of one item, and where it is. When this customer never had it, what others paid."""
	from mhtheme import buying, selling

	if way not in SIDES:
		raise frappe.PermissionError
	check_user({"sell": selling, "buy": buying}[way].available)
	if not frappe.db.exists("Item", item) or not (frappe.has_permission("Item", "select", item) or frappe.has_permission("Item", "read", item)):
		raise frappe.PermissionError
	company = company or company_of_user()
	rows = deals(way, [item], party if way == "sell" else None, company)
	others = way == "sell" and party and not rows
	if others:
		rows = deals(way, [item], None, company, but_party=party)
	places = shelves([item], company).get(item)
	return {
		"name": frappe.get_cached_value("Item", item, "item_name"),
		"stock_uom": frappe.get_cached_value("Item", item, "stock_uom"),
		"others": bool(others and rows),
		"rows": [{k: r[k] for k in ("doctype", "name", "date", "who", "price", "own", "currency", "qty", "uom")} for r in rows[:SHOWN]],
		"shelves": places and places[:PLACES],
		"kept": places is not None,
		"total": sum(s["qty"] for s in places or []),
	}
