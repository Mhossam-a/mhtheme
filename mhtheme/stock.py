"""The warehouse as people work in it: what comes in, what goes out, what moves, and what is where.

Orders are read by buying.py and selling.py, so the warehouse sees the same work as the people who
bought and sold. Nothing here changes a document. What a button makes is an ERPNext draft that is not
saved until the person saves it.
"""

from collections import defaultdict

import frappe
from frappe import _
from frappe.utils import cint, flt, getdate, nowdate, strip_html

from mhtheme import buying, selling
from mhtheme.lines import (
	MOST, act_make, act_open, by_key, can, check_user, company_of_user, make_line, on_shelf, part_of, permitted_reports,
	read_list, read_rows, step_now, unique,
)

MOVE_FROM_REQUEST = "erpnext.stock.doctype.material_request.material_request.make_stock_entry"
ARRIVE = "erpnext.stock.doctype.stock_entry.stock_entry.make_stock_in_entry"

# Items on one page of the table, and warehouses beside them. The rest is one press away.
PAGE = 30
PLACES = 6
# Counting more than this in one document is slow in ERPNext.
MOST_COUNTED = 1000

# A report is offered with the question it answers. The words are in public/js/stock/index.js.
REPORTS = [
	"Stock Balance",
	"Stock Ledger",
	"Warehouse Wise Stock Balance",
	"Stock Projected Qty",
	"Item Shortage Report",
	"Itemwise Recommended Reorder Level",
	"Requested Items To Be Transferred",
	"Stock Ageing",
	"Batch Item Expiry Status",
	"Batch-Wise Balance History",
	"Serial No Ledger",
	"Delayed Item Report",
	"Stock Analytics",
	"Total Stock Summary",
	"Stock and Account Value Comparison",
]


def available():
	"""Whether this user has any part in the warehouse. Reading quantities alone is not one."""
	return can("Stock Entry")


# ---- what waits


@frappe.whitelist()
def board():
	"""The work of the warehouse today, in three lists, and the first page of what is where."""
	check_user(available)
	company = company_of_user()
	own = {"company": company} if company else {}
	places = _places(own)
	lanes = {"coming": _coming(own), "going": _going(own), "moving": _moving(own, places)}
	capped = any(len(rows) >= MOST for rows in lanes.values() if rows)
	for rows in filter(None, lanes.values()):
		rows.sort(key=lambda r: (-r["late"], str(r["due"] or "9999"), str(r["date"])))
	return {
		"lanes": lanes,
		"capped": capped,
		"most": MOST,
		"shelf": shelf(),
		"may": {d: can(d, "create") for d in ("Stock Entry", "Stock Reconciliation", "Material Request", "Item")},
	}


def _waiting(lines, step):
	"""The lines whose goods still have to move, told by that step alone."""
	out = []
	for line in lines:
		s = line["steps"][step]
		if s["state"] == "now":
			out.append({**line, "step": step, "late": cint(s.get("late")), "due": s.get("due")})
	return out


def _coming(own):
	"""None when the user may not read what was bought."""
	if not can("Purchase Order") and not can("Purchase Receipt"):
		return None
	reader = buying.Reader()
	orders = read_list("Purchase Order", {**own, "docstatus": 1, "status": ["in", ["To Receive and Bill", "To Receive"]], "per_received": ["<", 99.99]},
	                   order_by="schedule_date asc")
	drafts = read_list("Purchase Receipt", {**own, "docstatus": 0, "is_return": 0})
	linked = {r.parent for r in read_rows("Purchase Receipt Item", "Purchase Receipt", [d.name for d in drafts], ["purchase_order"]) if r.purchase_order}
	alone = [d.name for d in drafts if d.name not in linked]
	return _waiting(reader.orders([o.name for o in orders]) + reader.receipts(alone), "receipt")


def _going(own):
	if not can("Sales Order") and not can("Delivery Note"):
		return None
	reader = selling.Reader()
	orders = read_list("Sales Order", {**own, "docstatus": 1, "status": ["in", ["To Deliver and Bill", "To Deliver"]], "per_delivered": ["<", 99.99]},
	                   order_by="delivery_date asc")
	drafts = read_list("Delivery Note", {**own, "docstatus": 0, "is_return": 0})
	linked = {r.parent for r in read_rows("Delivery Note Item", "Delivery Note", [d.name for d in drafts], ["against_sales_order"]) if r.against_sales_order}
	alone = [d.name for d in drafts if d.name not in linked]
	lines = _waiting(reader.orders([o.name for o in orders]) + reader.deliveries(alone), "delivery")
	for line in lines:
		# Asking for goods is the seller's step. The one at the door sends what there is.
		step = line["steps"]["delivery"]
		if step.get("move"):
			step["action"] = step["move"]
	return lines


def _moving(own, places):
	"""Goods that were asked for from another warehouse, goods on the way, and drafts nobody finished."""
	today, name_of = getdate(nowdate()), {p.name: p.warehouse_name for p in places}
	may, may_edit = can("Stock Entry", "create"), can("Stock Entry", "write")
	requests = read_list(
		"Material Request",
		{**own, "docstatus": 1, "material_request_type": ["in", ["Material Transfer", "Material Issue"]],
		 "status": ["not in", ["Stopped", "Cancelled"]], "per_ordered": ["<", 99.99]},
		["material_request_type", "schedule_date", "transaction_date", "per_ordered"], order_by="schedule_date asc",
	)
	fields = ["stock_entry_type", "purpose", "posting_date", "outgoing_stock_entry", "per_transferred"]
	transit = read_list("Stock Entry", {**own, "docstatus": 1, "purpose": "Material Transfer", "add_to_transit": 1, "per_transferred": ["<", 99.99]},
	                    fields, order_by="posting_date asc")
	drafts = read_list("Stock Entry", {**own, "docstatus": 0}, fields, order_by="posting_date asc")
	counts = read_list("Stock Reconciliation", {**own, "docstatus": 0}, ["posting_date"], order_by="posting_date asc")

	asked = by_key(read_rows("Material Request Item", "Material Request", [r.name for r in requests],
	                         ["item_code", "item_name", "qty", "stock_qty", "ordered_qty", "uom", "warehouse", "from_warehouse"]), "parent")
	moved = by_key(read_rows("Stock Entry Detail", "Stock Entry", [e.name for e in (*transit, *drafts)],
	                         ["item_code", "item_name", "qty", "uom", "s_warehouse", "t_warehouse", "material_request"]), "parent")
	counted = by_key(read_rows("Stock Reconciliation Item", "Stock Reconciliation", [c.name for c in counts], ["item_code", "item_name", "warehouse"]), "parent")

	# A draft belongs to what it was made from, and is finished from there.
	of_request, of_transit = {}, {}
	for draft in drafts:
		if draft.outgoing_stock_entry:
			of_transit[draft.outgoing_stock_entry] = draft.name
		for row in moved.get(draft.name, []):
			if row.material_request:
				of_request[row.material_request] = draft.name

	def line(doctype, doc, rows, step, date, **more):
		out = make_line("stock", ["move"], doctype, doc.name, None, rows, {"move": step}, 0, None, date)
		return {**out, "step": "move", **more}

	def way(rows, source, target):
		"""Where from and where to, in the words people use for their warehouses."""
		return {"source": _one(rows, source, name_of), "target": _one(rows, target, name_of)}

	out, shown = [], set()
	for r in requests:
		rows, started = asked.get(r.name, []), of_request.get(r.name)
		shown.add(started)
		action = (act_open("Stock Entry", started, "finish") if may_edit else None) if started else act_make("move", MOVE_FROM_REQUEST, r.name) if may else None
		step = step_now("due", action=action, due=r.schedule_date, today=today)
		if flt(r.per_ordered):
			step["part"] = part_of(rows, "ordered_qty", "stock_qty", r.per_ordered)
		issue = r.material_request_type == "Material Issue"
		out.append(line("Material Request", r, rows, step, r.transaction_date, kind="issue" if issue else "transfer",
		                **(way(rows, "warehouse", None) if issue else way(rows, "from_warehouse", "warehouse"))))
	for e in transit:
		rows, started = moved.get(e.name, []), of_transit.get(e.name)
		shown.add(started)
		action = (act_open("Stock Entry", started, "finish") if may_edit else None) if started else act_make("arrive", ARRIVE, e.name) if may else None
		out.append(line("Stock Entry", e, rows, step_now("way", action=action), e.posting_date, kind="transit", **way(rows, "s_warehouse", "t_warehouse")))
	for e in drafts:
		if e.name in shown:
			continue
		rows = moved.get(e.name, [])
		out.append(line("Stock Entry", e, rows, step_now("draft", action=act_open("Stock Entry", e.name, "finish") if may_edit else None),
		                e.posting_date, kind="entry", type=e.stock_entry_type, **way(rows, "s_warehouse", "t_warehouse")))
	for c in counts:
		rows = counted.get(c.name, [])
		action = act_open("Stock Reconciliation", c.name, "finish") if can("Stock Reconciliation", "write") else None
		out.append(line("Stock Reconciliation", c, rows, step_now("draft", action=action), c.posting_date, kind="count", **way(rows, "warehouse", None)))
	# Goods that customers send back, and goods that go back to a supplier.
	for doctype, party, place in (("Delivery Note", "customer_name", (None, "warehouse")), ("Purchase Receipt", "supplier_name", ("warehouse", None))):
		if not can(doctype):
			continue
		backs = read_list(doctype, {**own, "docstatus": 0, "is_return": 1}, ["posting_date", party], order_by="posting_date asc")
		back = by_key(read_rows(f"{doctype} Item", doctype, [b.name for b in backs], ["item_code", "item_name", "qty", "uom", "warehouse"]), "parent")
		for b in backs:
			rows = back.get(b.name, [])
			step = step_now("draft", action=act_open(doctype, b.name, "finish") if can(doctype, "write") else None)
			out.append(line(doctype, b, rows, step, b.posting_date, kind="return", party_name=strip_html(b.get(party) or ""), **way(rows, *place)))
	return out


def _one(rows, field, name_of):
	names = unique(r.get(field) for r in rows) if field else []
	if not names:
		return None
	first = name_of.get(names[0], names[0])
	return first if len(names) == 1 else f"{first} +{len(names) - 1}"


# ---- what is where


def _places(own):
	return read_list("Warehouse", {**own, "is_group": 0, "disabled": 0}, ["warehouse_name", "warehouse_type"], order_by="lft asc", limit=0)


@frappe.whitelist()
def shelf(text: str = "", start: int = 0, low: int = 0):
	"""Items against warehouses. What is running out comes first. None when the user may not know."""
	check_user(available)
	company = company_of_user()
	places = _places({"company": company} if company else {})
	if not can("Bin") or not can("Item") or not places:
		return None
	keys, text, start = [p.name for p in places], (text or "").strip(), max(cint(start), 0)
	short = _short(keys)
	more = False
	if text:
		found = _find(text)
		codes = [c for c in found if c in short or not cint(low)]
	elif cint(low):
		codes = sorted(short)
	else:
		# Quantities are read as documents, so a rule that limits a user to some items or places holds here too.
		rows = read_list("Bin", {"warehouse": ["in", keys], "actual_qty": ["!=", 0], **({"item_code": ["not in", list(short)]} if short else {})},
		                 ["item_code"], group_by="item_code", order_by="item_code asc", limit_start=start, limit=PAGE + 1)
		more = len(rows) > PAGE
		codes = (sorted(short) if not start else []) + [r.item_code for r in rows[:PAGE]]
	items = {i.name: i for i in read_list("Item", {"name": ["in", codes or [""]], "disabled": 0}, ["item_name", "stock_uom"], limit=0)}
	codes = [c for c in codes if c in items]
	bins = by_key(read_list("Bin", {"item_code": ["in", codes or [""]], "warehouse": ["in", keys]},
	                        ["item_code", "warehouse", "actual_qty", "reserved_qty", "ordered_qty", "projected_qty"], limit=0), "item_code")
	return {
		"places": _columns(places, keys),
		"rows": [_shelf_row(items[c], bins.get(c, []), short.get(c)) for c in codes],
		"next": start + PAGE if more else None,
		"low": len(short),
	}


def _shelf_row(item, bins, short):
	return {
		"item": item.name,
		"name": item.item_name or item.name,
		"uom": item.stock_uom,
		"at": {b.warehouse: flt(b.actual_qty) for b in bins if flt(b.actual_qty)},
		"total": sum(flt(b.actual_qty) for b in bins),
		"reserved": sum(flt(b.reserved_qty) for b in bins),
		"coming": sum(flt(b.ordered_qty) for b in bins),
		"short": short,
	}


def _columns(places, keys):
	"""The warehouses that hold the most items. An empty one would only take room."""
	held = {r.warehouse: r.held for r in frappe.get_all("Bin", filters={"warehouse": ["in", keys], "actual_qty": ["!=", 0]},
	                                                     fields=["warehouse", {"COUNT": "name", "as": "held"}], group_by="warehouse", limit=0)}
	most = sorted(held, key=lambda w: -held[w])[:PLACES]
	return [{"name": p.name, "label": p.warehouse_name or p.name} for p in places if p.name in most]


def _short(keys):
	"""Items to get more of: at the level that was set for them, or promised beyond what is there and coming."""
	out = {}
	for b in read_list("Bin", {"warehouse": ["in", keys], "projected_qty": ["<", 0]}, ["item_code", "warehouse", "projected_qty"], limit=0):
		row = out.setdefault(b.item_code, {"why": "promised", "missing": 0, "warehouse": b.warehouse, "ask": 0})
		row["missing"] -= flt(b.projected_qty)
		row["ask"] = row["missing"]
	levels = frappe.get_all("Item Reorder", filters={"parenttype": "Item", "warehouse": ["in", keys], "warehouse_reorder_level": [">", 0]},
	                        fields=["parent", "warehouse", "warehouse_group", "warehouse_reorder_level", "warehouse_reorder_qty"], limit=0)
	if not levels:
		return out
	expected = defaultdict(float)
	for b in frappe.get_all("Bin", filters={"item_code": ["in", unique(r.parent for r in levels)]}, fields=["item_code", "warehouse", "projected_qty"], limit=0):
		expected[(b.item_code, b.warehouse)] = flt(b.projected_qty)
	under = {}
	for r in levels:
		if r.warehouse_group and r.warehouse_group not in under:
			under[r.warehouse_group] = [r.warehouse_group, *frappe.db.get_descendants("Warehouse", r.warehouse_group)]
		have = sum(expected[(r.parent, w)] for w in (under[r.warehouse_group] if r.warehouse_group else [r.warehouse]))
		level = flt(r.warehouse_reorder_level)
		if have <= level and r.parent not in out:
			out[r.parent] = {"why": "level", "level": level, "warehouse": r.warehouse, "ask": max(flt(r.warehouse_reorder_qty), level - have)}
	return out


def _find(text, limit=PAGE):
	"""By name, code or barcode, because people type the first two and scan the third."""
	by_barcode = frappe.get_all("Item Barcode", filters={"barcode": text}, pluck="parent", limit=5)
	like = f"%{text}%"
	named = read_list("Item", {"is_stock_item": 1, "has_variants": 0, "disabled": 0}, or_filters={"name": ["like", like], "item_name": ["like", like]},
	                  order_by="item_name asc", limit=limit)
	return unique([*by_barcode, *(i.name for i in named)])


# ---- drafts that start from an item


def _item(name):
	if not frappe.db.exists("Item", name) or not frappe.has_permission("Item", "read", name):
		raise frappe.PermissionError
	return frappe.get_cached_doc("Item", name)


def _warehouse(name):
	if not frappe.db.exists("Warehouse", {"name": name, "is_group": 0}) or not frappe.has_permission("Warehouse", "read", name):
		raise frappe.PermissionError
	return frappe.get_cached_doc("Warehouse", name)


@frappe.whitelist()
def move_draft(item: str, warehouse: str):
	"""A transfer of this item out of this warehouse. The person says where to and how many."""
	check_user(available)
	frappe.has_permission("Stock Entry", "create", throw=True)
	item, warehouse = _item(item), _warehouse(warehouse)
	doc = frappe.new_doc("Stock Entry")
	doc.update({"company": warehouse.company, "stock_entry_type": "Material Transfer", "purpose": "Material Transfer", "from_warehouse": warehouse.name})
	doc.append("items", {
		"item_code": item.name, "item_name": item.item_name, "description": item.description, "s_warehouse": warehouse.name,
		"qty": 1, "transfer_qty": 1, "uom": item.stock_uom, "stock_uom": item.stock_uom, "conversion_factor": 1,
	})
	doc.set_actual_qty()
	return doc.as_dict()


@frappe.whitelist()
def ask_draft(item: str, warehouse: str, qty: float = 1):
	"""A request to buy more of an item that is running out."""
	check_user(available)
	frappe.has_permission("Material Request", "create", throw=True)
	item, warehouse = _item(item), _warehouse(warehouse)
	doc = frappe.new_doc("Material Request")
	doc.update({"company": warehouse.company, "material_request_type": "Purchase", "schedule_date": nowdate(), "set_warehouse": warehouse.name})
	doc.append("items", {
		"item_code": item.name, "item_name": item.item_name, "description": item.description or item.item_name, "warehouse": warehouse.name,
		"qty": flt(qty) or 1, "stock_qty": flt(qty) or 1, "uom": item.stock_uom, "stock_uom": item.stock_uom, "conversion_factor": 1, "schedule_date": nowdate(),
	})
	return doc.as_dict()


# ---- counting


@frappe.whitelist()
def to_count():
	"""The warehouses, how many items each holds, and when each was last counted."""
	check_user(available)
	company = company_of_user()
	places = _places({"company": company} if company else {})
	keys = [p.name for p in places]
	held = {r.warehouse: r.held for r in read_list("Bin", {"warehouse": ["in", keys or [""]], "actual_qty": ["!=", 0]},
	                                                ["warehouse", {"COUNT": "name", "as": "held"}], group_by="warehouse", order_by="warehouse", limit=0)}
	counts = {c.name: c.posting_date for c in read_list("Stock Reconciliation", {"docstatus": 1, "purpose": "Stock Reconciliation"}, ["posting_date"],
	                                                    order_by="posting_date desc", limit=500)}
	last = {}
	for r in read_rows("Stock Reconciliation Item", "Stock Reconciliation", list(counts), ["warehouse"]):
		last[r.warehouse] = max(last.get(r.warehouse) or counts[r.parent], counts[r.parent])
	rows = [{"name": p.name, "label": p.warehouse_name or p.name, "items": cint(held.get(p.name)), "last": last.get(p.name)} for p in places]
	# Longest since the last count first, and what was never counted before that. Empty ones at the end.
	rows.sort(key=lambda r: (not r["items"], str(r["last"] or "")))
	return {"places": rows, "may": can("Stock Reconciliation", "create")}


@frappe.whitelist()
def count(warehouse: str, item: str | None = None):
	"""What the system says is in this warehouse. With an item: that item, even when none should be there."""
	check_user(available)
	frappe.has_permission("Stock Reconciliation", "create", throw=True)
	place = _warehouse(warehouse)
	bins = {b.item_code: flt(b.actual_qty) for b in read_list("Bin", {"warehouse": place.name, **({"item_code": item} if item else {"actual_qty": ["!=", 0]})},
	                                                          ["item_code", "actual_qty"], limit=0)}
	codes = [_item(item).name] if item else list(bins)
	items = read_list("Item", {"name": ["in", codes or [""]], "disabled": 0, "is_stock_item": 1, "has_variants": 0},
	                  ["item_name", "item_group", "stock_uom", "has_serial_no", "has_batch_no"], order_by="item_group asc, item_name asc", limit=0)
	barcodes = by_key(read_rows("Item Barcode", "Item", [i.name for i in items], ["barcode"]), "parent")
	# A batch or a serial number is counted one by one, and ERPNext's own form asks for each.
	plain = [i for i in items if not i.has_serial_no and not i.has_batch_no]
	return {
		"warehouse": place.name,
		"label": place.warehouse_name or place.name,
		"rows": [
			{"item": i.name, "name": i.item_name or i.name, "group": i.item_group, "uom": i.stock_uom, "qty": bins.get(i.name, 0.0),
			 "barcodes": [b.barcode for b in barcodes.get(i.name, [])]}
			for i in plain[:MOST_COUNTED]
		],
		"numbered": len(items) - len(plain),
		"left_out": max(len(plain) - MOST_COUNTED, 0),
	}


@frappe.whitelist()
def find_items(text: str):
	"""Items that match what was typed or scanned, wherever they are."""
	check_user(available)
	codes = _find((text or "").strip(), limit=8) if (text or "").strip() else []
	names = {i.name: i.item_name for i in read_list("Item", {"name": ["in", codes or [""]]}, ["item_name"], limit=0)}
	return [{"item": c, "name": names[c] or c} for c in codes if c in names]


@frappe.whitelist()
def count_draft(warehouse: str, counted: str | dict):
	"""A stock reconciliation with the items that differ. ERPNext drops the ones that do not."""
	check_user(available)
	frappe.has_permission("Stock Reconciliation", "create", throw=True)
	place = _warehouse(warehouse)
	counted = {code: flt(qty) for code, qty in frappe.parse_json(counted).items()}
	if not counted or len(counted) > MOST_COUNTED or min(counted.values()) < 0:
		frappe.throw(_("Check the quantities and try again.", context="Mhtheme"))
	items = {i.name: i for i in read_list("Item", {"name": ["in", list(counted)], "disabled": 0, "is_stock_item": 1}, ["item_name", "stock_uom"], limit=0)}
	bins = {b.item_code: b for b in frappe.get_all("Bin", filters={"warehouse": place.name, "item_code": ["in", list(counted)]},
	                                               fields=["item_code", "actual_qty", "valuation_rate"], limit=0)}
	rates = _rates([c for c in counted if not flt(bins.get(c, {}).get("valuation_rate"))], place.company)
	doc = frappe.new_doc("Stock Reconciliation")
	doc.update({"company": place.company, "purpose": "Stock Reconciliation", "set_warehouse": place.name})
	for code, qty in counted.items():
		have = bins.get(code) or frappe._dict(actual_qty=0, valuation_rate=0)
		if code not in items or flt(have.actual_qty) == qty:
			continue
		current = flt(have.valuation_rate)
		rate = current or rates.get(code, 0)
		doc.append("items", {
			"item_code": code, "item_name": items[code].item_name, "stock_uom": items[code].stock_uom, "warehouse": place.name,
			"qty": qty, "valuation_rate": rate, "current_qty": flt(have.actual_qty), "current_valuation_rate": current, "amount": qty * rate,
			"current_amount": flt(have.actual_qty) * current, "quantity_difference": qty - flt(have.actual_qty),
		})
	return doc.as_dict() if doc.items else None


def _rates(items, company):
	"""What an item costs when this warehouse never had it: as in the company's other warehouses, or what was last paid."""
	if not items:
		return {}
	out = {i.name: flt(i.valuation_rate) or flt(i.last_purchase_rate)
	       for i in frappe.get_all("Item", filters={"name": ["in", items]}, fields=["name", "valuation_rate", "last_purchase_rate"], limit=0)}
	places = frappe.get_all("Warehouse", filters={"company": company, "is_group": 0}, pluck="name")
	for b in frappe.get_all("Bin", filters={"item_code": ["in", items], "warehouse": ["in", places], "valuation_rate": [">", 0]},
	                        fields=["item_code", "valuation_rate"], order_by="actual_qty asc", limit=0):
		out[b.item_code] = flt(b.valuation_rate)
	return out


# ---- what the person would otherwise look up


@frappe.whitelist()
def facts(rows: str | list):
	"""What is on the shelf where each row takes from."""
	check_user(available)
	rows = [frappe._dict(r) for r in frappe.parse_json(rows)[:200]]
	stock = on_shelf(((r.item_code, r.warehouse) for r in rows), always=True)
	return [stock.get((r.item_code, r.warehouse)) for r in rows]


@frappe.whitelist()
def reports():
	"""The stock reports this user may open."""
	check_user(available)
	return permitted_reports(REPORTS)
