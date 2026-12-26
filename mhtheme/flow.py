"""The threads on the home page: every document that still waits, how much it is worth, and where it stopped."""

import frappe
from frappe.utils import add_days, cint, date_diff, flt, getdate, nowdate, strip_html
from frappe.utils.jinja_globals import is_rtl

from mhtheme import tasks

# How many documents one station reads for its total, how many its time line lists, how many threads get
# a name of their own, and how long a finished one stays in sight.
MOST = 5000
LISTED = 500
NAMED = 13
RECENT_DAYS = 7

OPEN_LEADS = ["Lead", "Open", "Replied", "Interested"]


def _recent(field):
	return lambda: {field: [">=", add_days(nowdate(), -RECENT_DAYS)]}


def source(doctype, filters, due=None, start=None, grace=0, left=None, next=None, who=None, extra=None):
	"""One kind of document at one station.

	due: the date after which it is late, plus `grace` days.
	left: the percent field that says how much of it already moved on, so the rest is counted once only.
	next: the document that comes after it, and ERPNext's own function that prepares it unsaved.
	"""
	return frappe._dict(
		doctype=doctype, filters=filters, due=due, start=start, grace=grace, left=left, next=next, who=who, extra=extra
	)


SALES_BILL = source(
	"Sales Invoice",
	{"docstatus": 1, "outstanding_amount": [">", 0], "is_return": 0},
	due="due_date",
	start="posting_date",
	next=("Payment Entry", None),
)
PURCHASE_BILL = source(
	"Purchase Invoice",
	{"docstatus": 1, "outstanding_amount": [">", 0], "is_return": 0},
	due="due_date",
	start="posting_date",
	next=("Payment Entry", None),
)


def _payment(kind):
	filters = {"docstatus": 1, "payment_type": kind}
	return source("Payment Entry", filters, start="posting_date", extra=_recent("posting_date"))


TRANSFER = {"purpose": "Material Transfer"}

# Each area: its name, and its stations in order as (key, name, sources). The last station holds what
# has arrived, so it is not counted as still on the way.
AREAS = {
	"sell": (
		"Selling",
		[
			(
				"lead",
				"Lead",
				[
					source(
						"Lead",
						{"status": ["in", OPEN_LEADS]},
						start="creation",
						next=("Quotation", "erpnext.crm.doctype.lead.lead.make_quotation"),
					),
					source(
						"Opportunity",
						{"status": ["in", ["Open", "Replied"]]},
						start="transaction_date",
						next=("Quotation", "erpnext.crm.doctype.opportunity.opportunity.make_quotation"),
					),
				],
			),
			(
				"quote",
				"Quotation",
				[
					source(
						"Quotation",
						{"docstatus": 1, "status": ["in", ["Open", "Replied"]]},
						due="valid_till",
						start="transaction_date",
						next=("Sales Order", "erpnext.selling.doctype.quotation.quotation.make_sales_order"),
					)
				],
			),
			(
				"order",
				"Sales Order",
				[
					source(
						"Sales Order",
						{"docstatus": 1, "status": ["in", ["To Deliver", "To Deliver and Bill"]]},
						due="delivery_date",
						start="transaction_date",
						left="per_delivered",
						next=("Delivery Note", "erpnext.selling.doctype.sales_order.sales_order.make_delivery_note"),
					)
				],
			),
			(
				"delivery",
				"Delivery Note",
				[
					source(
						"Delivery Note",
						{"docstatus": 1, "status": "To Bill", "is_return": 0},
						due="posting_date",
						start="posting_date",
						grace=3,
						left="per_billed",
						next=("Sales Invoice", "erpnext.stock.doctype.delivery_note.delivery_note.make_sales_invoice"),
					)
				],
			),
			("invoice", "Sales Invoice", [SALES_BILL]),
			("payment", "Collected", [_payment("Receive")]),
		],
	),
	"buy": (
		"Buying",
		[
			(
				"request",
				"Material Request",
				[
					source(
						"Material Request",
						{
							"docstatus": 1,
							"material_request_type": "Purchase",
							"status": ["in", ["Pending", "Partially Ordered"]],
						},
						due="schedule_date",
						start="transaction_date",
						left="per_ordered",
						next=(
							"Purchase Order",
							"erpnext.stock.doctype.material_request.material_request.make_purchase_order",
						),
					)
				],
			),
			(
				"order",
				"Purchase Order",
				[
					source(
						"Purchase Order",
						{"docstatus": 1, "status": ["in", ["To Receive", "To Receive and Bill"]]},
						due="schedule_date",
						start="transaction_date",
						left="per_received",
						next=(
							"Purchase Receipt",
							"erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_receipt",
						),
					)
				],
			),
			(
				"receipt",
				"Purchase Receipt",
				[
					source(
						"Purchase Receipt",
						{"docstatus": 1, "status": "To Bill", "is_return": 0},
						due="posting_date",
						start="posting_date",
						grace=3,
						left="per_billed",
						next=(
							"Purchase Invoice",
							"erpnext.stock.doctype.purchase_receipt.purchase_receipt.make_purchase_invoice",
						),
					)
				],
			),
			("invoice", "Purchase Invoice", [PURCHASE_BILL]),
			("payment", "Paid", [_payment("Pay")]),
		],
	),
	"stock": (
		"Stock",
		[
			(
				"asked",
				"Asked for",
				[
					source(
						"Material Request",
						{
							"docstatus": 1,
							"material_request_type": "Material Transfer",
							"per_ordered": ["<", 100],
							"status": ["!=", "Stopped"],
						},
						due="schedule_date",
						start="transaction_date",
						left="per_ordered",
						next=(
							"Stock Entry",
							"erpnext.stock.doctype.material_request.material_request.make_stock_entry",
						),
						who="set_warehouse",
					)
				],
			),
			(
				"packing",
				"Being prepared",
				[source("Stock Entry", {**TRANSFER, "docstatus": 0}, start="posting_date", who="to_warehouse")],
			),
			(
				"moving",
				"On the road",
				[
					source(
						"Stock Entry",
						{**TRANSFER, "docstatus": 1, "add_to_transit": 1, "per_transferred": ["<", 100]},
						due="posting_date",
						start="posting_date",
						grace=3,
						left="per_transferred",
						next=("Stock Entry", "erpnext.stock.doctype.stock_entry.stock_entry.make_stock_in_entry"),
						who="to_warehouse",
					)
				],
			),
			(
				"arrived",
				"Arrived",
				[
					source(
						"Stock Entry",
						{**TRANSFER, "docstatus": 1, "add_to_transit": 0},
						start="posting_date",
						extra=_recent("posting_date"),
						who="to_warehouse",
					)
				],
			),
		],
	),
	"people": (
		"People",
		[
			(
				"asked",
				"Requested",
				[
					source("Leave Application", {"docstatus": 0, "status": "Open"}, start="posting_date", due="from_date"),
					source("Expense Claim", {"docstatus": 0, "approval_status": "Draft"}, start="posting_date"),
					source("Employee Advance", {"docstatus": 0}, start="posting_date"),
				],
			),
			(
				"approved",
				"Approved",
				[
					source("Leave Application", {"docstatus": 0, "status": "Approved"}, start="posting_date", due="from_date"),
					source("Expense Claim", {"docstatus": 0, "approval_status": "Approved"}, start="posting_date"),
				],
			),
			(
				"unpaid",
				"Waiting for payment",
				[
					source("Expense Claim", {"docstatus": 1, "status": "Unpaid"}, start="posting_date", due="posting_date", grace=7),
					source("Employee Advance", {"docstatus": 1, "status": "Unpaid"}, start="posting_date", due="posting_date", grace=7),
				],
			),
			(
				"closed",
				"Closed",
				[
					source("Leave Application", {"docstatus": 1}, start="posting_date", extra=_recent("modified")),
					source("Expense Claim", {"docstatus": 1, "status": "Paid"}, start="posting_date", extra=_recent("modified")),
				],
			),
		],
	),
	"money": (
		"Money",
		[
			("due", "Due", [SALES_BILL, PURCHASE_BILL]),
			("recorded", "Written, not submitted", [source("Payment Entry", {"docstatus": 0}, start="posting_date")]),
			(
				"bank",
				"Waiting for the bank",
				[
					source(
						"Payment Entry",
						{"docstatus": 1, "reference_no": ["is", "set"], "clearance_date": ["is", "not set"]},
						start="posting_date",
						# Companies that never clear payments would see years of them here.
						extra=lambda: {"posting_date": [">=", add_days(nowdate(), -45)]},
						next=("Bank Reconciliation Tool", None),
					)
				],
			),
			(
				"matched",
				"Matched",
				[source("Payment Entry", {"docstatus": 1}, start="posting_date", extra=_recent("clearance_date"))],
			),
		],
	),
}
# In these areas each document counts as one, because leave has no amount.
COUNTED = {"people"}

# The screens of each area in "Everything". A report is marked with a star.
SCREENS = {
	"sell": ["Lead", "Customer", "Quotation", "Sales Order", "Sales Invoice"],
	"buy": ["Material Request", "Supplier", "Purchase Order", "Purchase Invoice"],
	"stock": ["Item", "Delivery Note", "Purchase Receipt", "Stock Entry", "Warehouse"],
	"people": ["Employee", "Attendance", "Leave Application", "Expense Claim", "Salary Slip"],
	"money": ["Payment Entry", "Journal Entry", "Bank Account", "*Trial Balance"],
}
MASTERS = ["Customer", "Supplier", "Item", "Employee"]

# When a document was made without the name of the party, its key is better than a number.
PARTY = ["supplier", "customer", "employee"]
WHO = ["customer_name", "supplier_name", "employee_name", "lead_name", "party_name", "title"]
AMOUNT = ["base_grand_total", "base_opportunity_amount", "base_paid_amount", "total_amount"]
AMOUNT += ["total_claimed_amount", "advance_amount"]


def areas():
	"""The areas this user can use, for the menu. Stations with nothing they may open are left out."""
	out = []
	for key, (label, stations) in AREAS.items():
		seen = [(s, name, list(dict.fromkeys(c.doctype for c in sources if _can(c.doctype)))) for s, name, sources in stations]
		seen = [{"key": s, "label": name, "doctypes": doctypes} for s, name, doctypes in seen if doctypes]
		screens = [s for s in SCREENS[key] if _can_open(s)]
		# People need the HR app. Without it there are screens, but no threads to follow.
		if seen or screens:
			out.append({"key": key, "label": label, "stations": seen, "screens": screens})
	return out


def _can(doctype, ptype="read"):
	return bool(frappe.db.exists("DocType", doctype)) and bool(frappe.has_permission(doctype, ptype))


def _can_open(screen):
	if not screen.startswith("*"):
		return _can(screen)
	report = frappe.db.exists("Report", screen[1:])
	return bool(report) and frappe.get_cached_doc("Report", report).is_permitted()


def _check_user():
	if frappe.get_cached_value("User", frappe.session.user, "user_type") != "System User":
		raise frappe.PermissionError


@frappe.whitelist()
def mine():
	_check_user()
	return tasks.day()


@frappe.whitelist()
def threads(key: str):
	"""Everything the home page draws for one area."""
	_check_user()
	stations = _stations(key)
	last = len(stations) - 1
	rows, out = [], []
	for i, (name, label, sources) in enumerate(stations):
		found, capped = _rows(key, sources, i, final=i == last)
		rows += found
		out.append(
			{
				"key": name,
				"label": label,
				"count": len(found),
				"value": sum(r["value"] for r in found),
				"capped": capped,
			}
		)
	open_rows = [r for r in rows if r["station"] < last]
	late = [r for r in open_rows if r["days"] > 0]
	return {
		"stations": out,
		"threads": _choose(rows, len(stations)),
		"counted": key in COUNTED,
		"currency": _currency(),
		"capped": any(s["capped"] for s in out[:-1]),
		"open": sum(r["value"] for r in open_rows),
		"late": sum(r["value"] for r in late),
		"oldest": max(late, key=lambda r: (r["days"], r["value"]))["who"] if late else None,
		"drafts": _drafts(stations),
	}


@frappe.whitelist()
def station(key: str, name: str):
	"""Every document at one station, for the time line. The one that is late the longest comes first."""
	_check_user()
	stations = _stations(key)
	i = next((i for i, s in enumerate(stations) if s[0] == name), None)
	if i is None:
		raise frappe.PermissionError
	rows, capped = _rows(key, stations[i][2], i, final=i == len(stations) - 1, most=LISTED)
	rows.sort(key=lambda r: (-r["days"], str(r["due"] or "9999"), -r["value"]))
	return {
		"label": stations[i][1],
		"rows": rows,
		"capped": capped,
		"counted": key in COUNTED,
		"currency": _currency(),
	}


@frappe.whitelist()
def search(text: str):
	"""Documents on the way, then customers, suppliers, items and employees."""
	_check_user()
	text = (text or "").strip()[:80]
	if len(text) < 2:
		return []
	like = "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
	hits, seen = [], set()
	for area in areas():
		stations = _stations(area["key"])
		for i, (_name, label, sources) in enumerate(stations[:-1]):
			for src in sources:
				for row in _read(src, 5, like):
					if (src.doctype, row["name"]) in seen:
						continue
					seen.add((src.doctype, row["name"]))
					hits.append({**row, "area": area["key"], "label": label, "counted": area["key"] in COUNTED})
	hits.sort(key=lambda r: (-r["days"], -r["value"]))
	return hits[:8] + _masters(like)


def _masters(like):
	out = []
	for doctype in MASTERS:
		if not _can(doctype):
			continue
		title = frappe.get_meta(doctype).get_title_field()
		rows = frappe.get_list(
			doctype,
			or_filters=[[doctype, "name", "like", like], [doctype, title, "like", like]],
			fields=["name", f"{title} as `who`"],
			limit=4,
		)
		out += [{"doctype": doctype, "name": r.name, "who": r.who or r.name, "master": 1} for r in rows]
	return out


def _currency():
	company = frappe.defaults.get_user_default("Company")
	currency = company and frappe.get_cached_value("Company", company, "default_currency")
	return currency or frappe.db.get_default("currency")


def _stations(key):
	"""The stations of an area that this user may read, each with the sources they may read."""
	if key not in AREAS:
		raise frappe.PermissionError
	out = [(s, label, [c for c in sources if _can(c.doctype)]) for s, label, sources in AREAS[key][1]]
	out = [s for s in out if s[2]]
	if not out:
		raise frappe.PermissionError
	return out


def _rows(key, sources, index, final=False, most=MOST):
	rows, capped = [], False
	for src in sources:
		found = _read(src, most)
		capped = capped or len(found) >= most
		for row in found:
			row["station"] = index
			if final:
				row.update(days=0, next=None)
			if key in COUNTED:
				row.update(amount=row["value"], value=1)
		rows += found
	return rows, capped


def _filters(src):
	filters = dict(src.filters)
	if src.extra:
		filters.update(src.extra())
	company = frappe.defaults.get_user_default("Company")
	if company and frappe.get_meta(src.doctype).has_field("company"):
		filters["company"] = company
	return filters


def _read(src, limit, like=None):
	"""Reads with get_list, so the user's own permissions decide what comes back."""
	doctype, meta = src.doctype, frappe.get_meta(src.doctype)
	has = lambda field: field == "creation" or bool(meta.has_field(field))
	who = src.who if src.who and has(src.who) else next((f for f in WHO if has(f)), "name")
	due, start = (f if f and has(f) else None for f in (src.due, src.start))
	fields = {"name": "name", "who": who, "due": due, "start": start, "modified": "modified"}
	bill = has("outstanding_amount")
	if bill:
		fields |= {"amount": "outstanding_amount", "rate": "conversion_rate", "currency": "party_account_currency"}
	else:
		fields["amount"] = next((f for f in AMOUNT if has(f)), None)
	fields["party"] = next((f for f in PARTY if has(f)), None)
	fields["moved"] = src.left if src.left and has(src.left) else None
	search = [[doctype, f, "like", like] for f in dict.fromkeys(["name", who])] if like else None
	rows = frappe.get_list(
		doctype,
		filters=_filters(src),
		or_filters=search,
		fields=[f"{field} as `{key}`" for key, field in fields.items() if field],
		order_by=f"{due} asc" if due else "modified desc",
		limit=limit,
	)
	sums, names = _items(rows) if doctype == "Material Request" else ({}, {})
	suffix = _warehouse_suffix() if src.who else ""
	company_currency, today, target = _currency(), getdate(nowdate()), _next(src)
	out = []
	for r in rows:
		value = flt(sums.get(r.name) if sums else r.get("amount"))
		if bill and r.currency and r.currency != company_currency:
			value *= flt(r.rate) or 1
		value *= 1 - min(max(flt(r.get("moved")), 0), 100) / 100
		late = date_diff(today, r.due) - src.grace if r.get("due") else 0
		out.append(
			{
				"id": f"{doctype}:{r.name}",
				"doctype": doctype,
				"name": r.name,
				"who": strip_html(str((not src.who and names.get(r.name)) or r.who or r.get("party") or r.name)).removesuffix(suffix),
				"value": max(value, 0),
				"start": getdate(r.start) if r.get("start") else None,
				"due": add_days(getdate(r.due), src.grace) if r.get("due") else None,
				"days": max(late, 0),
				"next": target,
			}
		)
	return out


def _warehouse_suffix():
	"""ERPNext ends every warehouse with the short name of the company, which says nothing on this page."""
	company = frappe.defaults.get_user_default("Company")
	abbr = company and frappe.get_cached_value("Company", company, "abbr")
	return f" - {abbr}" if abbr else ""


def _items(rows):
	"""A material request has no total and no party of its own: its sum, and what it asks for."""
	if not rows:
		return {}, {}
	items = frappe.get_all(
		"Material Request Item",
		filters={"parent": ["in", [r.name for r in rows]], "parenttype": "Material Request"},
		fields=["parent", "amount", "stock_qty", "rate", "item_name", "item_code"],
		order_by="idx asc",
		limit=0,
	)
	sums, names = {r.name: 0 for r in rows}, {}
	for item in items:
		sums[item.parent] += flt(item.amount) or flt(item.stock_qty) * flt(item.rate)
		names.setdefault(item.parent, []).append(item.item_name or item.item_code)
	comma = "، " if is_rtl() else ", "
	return sums, {name: comma.join(items[:2]) for name, items in names.items()}


def _next(src):
	if not src.next:
		return None
	doctype, method = src.next
	if doctype == "Bank Reconciliation Tool":
		return {"doctype": doctype, "method": None} if _can(doctype, "write") else None
	return {"doctype": doctype, "method": method} if _can(doctype, "create") else None


def _choose(rows, stations):
	"""Names the threads that matter most, and joins the rest of each station into one thread.

	Every station names at least one, so none of them looks empty when it is not. What is late and
	what is not stay in separate threads, because they have different colours.
	"""
	rank = lambda r: (-(r["days"] > 0), -r["value"], -r["days"])
	if len(rows) <= NAMED:
		return rows
	by_station = [sorted((r for r in rows if r["station"] == i), key=rank) for i in range(stations)]
	named = {rows[0]["id"]: rows[0] for rows in by_station if rows}
	for row in sorted(rows, key=rank):
		if len(named) >= NAMED - 2:
			break
		named[row["id"]] = row
	out = list(named.values())
	for i, station_rows in enumerate(by_station):
		for late in (True, False):
			rest = [r for r in station_rows if r["id"] not in named and (r["days"] > 0) == late]
			if len(rest) == 1:
				out += rest
			elif rest:
				out.append(
					{
						"id": f"rest:{i}:{cint(late)}",
						"rest": len(rest),
						"station": i,
						"value": sum(r["value"] for r in rest),
						"days": max(r["days"] for r in rest),
					}
				)
	return out


def _drafts(stations):
	"""Documents someone started and did not submit. They are not on the way yet, so they get no thread."""
	out = []
	drawn = {s.doctype for _k, _l, sources in stations for s in sources if s.filters.get("docstatus") == 0}
	for doctype in dict.fromkeys(s.doctype for _key, _label, sources in stations for s in sources):
		if doctype in drawn or not frappe.get_meta(doctype).is_submittable:
			continue
		filters = {"docstatus": 0}
		company = frappe.defaults.get_user_default("Company")
		if company and frappe.get_meta(doctype).has_field("company"):
			filters["company"] = company
		count = len(frappe.get_list(doctype, filters=filters, pluck="name", limit=100, order_by=None))
		if count:
			out.append({"doctype": doctype, "count": count})
	return out
