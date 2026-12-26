"""Selling as people work on it: one line for each sale, from the quotation to the money.

The same idea as buying.py, with the questions of the other side of the desk: did the customer agree,
do we have the goods, was it invoiced, and who still owes us. It never changes a document.
"""

from collections import defaultdict

import frappe
from frappe.utils import add_days, cint, date_diff, flt, getdate, nowdate, strip_html

from mhtheme.lines import (
	MOST, act_make, act_open, by_key, can, check_user, company_of_user, docs_of, drafted_quantities, make_line, not_billed,
	part_of, permitted_reports, read_list, read_rows, step_done, step_later, step_now, step_skip, unique,
)

STEPS = ["quote", "order", "delivery", "invoice", "pay"]
# A quotation without an end date that nobody answered in this time is not open work any more.
QUOTE_DAYS = 90

ORDER_OPEN = ["Draft", "On Hold", "To Pay", "To Deliver and Bill", "To Deliver", "To Bill"]
QUOTE_OPEN = ["Draft", "Open", "Replied", "Partially Ordered"]

ORDER_FROM_QUOTE = "erpnext.selling.doctype.quotation.quotation.make_sales_order"
MAKE_DELIVERY = "erpnext.selling.doctype.sales_order.sales_order.make_delivery_note"
REQUEST_GOODS = "erpnext.selling.doctype.sales_order.sales_order.make_material_request"
INVOICE_FROM_ORDER = "erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice"
INVOICE_FROM_DELIVERY = "erpnext.stock.doctype.delivery_note.delivery_note.make_sales_invoice"

DOCTYPES = ["Quotation", "Sales Order", "Delivery Note", "Sales Invoice"]
# A report is offered with the question it answers. The words are in public/js/selling/index.js.
REPORTS = [
	"Sales Order Analysis",
	"Pending SO Items For Purchase Request",
	"Lost Quotations",
	"Accounts Receivable",
	"Accounts Receivable Summary",
	"Customer Ledger Summary",
	"Payment Terms Status for Sales Order",
	"Sales Analytics",
	"Gross Profit",
	"Item-wise Sales History",
	"Inactive Customers",
	"Sales Person-wise Transaction Summary",
	"Quotation Trends",
	"Sales Order Trends",
	"Sales Register",
	"Sales Invoice Trends",
]


def available():
	"""Whether this user has any part in selling."""
	return any(can(d) for d in ("Quotation", "Sales Order", "Delivery Note"))


# ---- reading


class Reader:
	"""Reads the documents of many sales together, so the page does not ask once for each line."""

	def __init__(self):
		self.today = getdate(nowdate())
		self.may = {d: can(d, "create") for d in (*DOCTYPES, "Payment Entry", "Material Request")}
		self.may_edit = {d: can(d, "write") for d in DOCTYPES}

	def _draft(self, doctype, name, kind="review"):
		return act_open(doctype, name, kind) if self.may_edit[doctype] else None

	# orders

	def orders(self, names):
		orders = read_list(
			"Sales Order",
			{"name": ["in", list(names)], "docstatus": ["<", 2]},
			["customer", "customer_name", "transaction_date", "delivery_date", "status", "docstatus", "currency",
			 "grand_total", "rounded_total", "per_delivered", "per_billed", "skip_delivery_note"],
			limit=0,
		) if names else []
		if not orders:
			return []
		keys = [o.name for o in orders]
		rows = read_rows("Sales Order Item", "Sales Order", keys,
		                 ["item_code", "item_name", "qty", "delivered_qty", "uom", "conversion_factor", "warehouse",
		                  "delivered_by_supplier", "prevdoc_docname"])
		items = by_key(rows, "parent")
		notes = by_key(read_rows("Delivery Note Item", "Delivery Note", None, ["against_sales_order"],
		                         against_sales_order=["in", keys], docstatus=["<", 2]), "against_sales_order")
		invoices = by_key(read_rows("Sales Invoice Item", "Sales Invoice", None, ["sales_order"],
		                            sales_order=["in", keys], docstatus=["<", 2]), "sales_order")
		note_docs = self._deliveries({r.parent for found in notes.values() for r in found})
		invoice_docs, payments = self._invoices({r.parent for found in invoices.values() for r in found})
		stock = _stock((r.item_code, r.warehouse) for r in rows)
		asked = {r.sales_order for r in read_rows("Material Request Item", "Material Request", None, ["sales_order"],
		                                          sales_order=["in", keys], docstatus=["<", 2])}
		return [
			self._order(
				o,
				items.get(o.name, []),
				docs_of(notes.get(o.name, []), note_docs),
				docs_of(invoices.get(o.name, []), invoice_docs),
				payments,
				stock,
				o.name in asked,
			)
			for o in orders
		]

	def _order(self, o, items, notes, invoices, payments, stock, asked):
		quotes = unique(i.prevdoc_docname for i in items)
		draft = o.docstatus == 0
		steps = {"quote": step_done(docs=("Quotation", quotes)) if quotes else step_skip()}
		if draft or o.status == "On Hold":
			steps["order"] = step_now("draft" if draft else "hold", action=self._draft("Sales Order", o.name))
		else:
			steps["order"] = step_done(date=o.transaction_date, docs=("Sales Order", [o.name]))
		steps["delivery"] = self._delivery_step(o, items, notes, stock, asked)
		steps["invoice"] = self._invoice_step(o, notes, invoices, steps["delivery"]["state"])
		steps["pay"] = self._pay_step([i for i in invoices if i.docstatus == 1], payments, billed=flt(o.per_billed) >= 99.99)
		return make_line("sell", STEPS, "Sales Order", o.name, o.customer_name or o.customer, items, steps,
		                 flt(o.rounded_total) or flt(o.grand_total), o.currency, o.transaction_date, o.customer)

	def _delivery_step(self, o, items, notes, stock, asked):
		if o.skip_delivery_note:
			return step_skip()
		if o.docstatus == 0:
			return step_later()
		sent = [n for n in notes if n.docstatus == 1]
		docs = ("Delivery Note", [n.name for n in sent])
		if flt(o.per_delivered) >= 99.99 or o.status in ("Completed", "To Bill"):
			return step_done(date=_last(sent), docs=docs)
		if o.status == "On Hold":
			return step_later()
		step = step_now("due", due=o.delivery_date, today=self.today, docs=docs)
		if flt(o.per_delivered):
			step["part"] = part_of(items, "delivered_qty", "qty", o.per_delivered)
		started = next((n for n in notes if n.docstatus == 0), None)
		if started:
			step["action"] = self._draft("Delivery Note", started.name, "finish")
		elif self.may["Delivery Note"]:
			step["action"] = act_make("deliver", MAKE_DELIVERY, o.name)
		if not started:
			step["stock"] = "asked" if asked and _ready(items, stock) != "all" else _ready(items, stock)
			if step["stock"] == "none" and self.may["Material Request"]:
				# Nothing can leave yet, so the next step is to get it. Delivering stays possible.
				step["move"] = step.get("action")
				step["action"] = act_make("stock", REQUEST_GOODS, o.name)
		return step

	def _invoice_step(self, o, notes, invoices, delivery):
		if o.docstatus == 0 or o.status == "On Hold":
			return step_later()
		done = [i for i in invoices if i.docstatus == 1]
		docs = ("Sales Invoice", [i.name for i in done])
		if flt(o.per_billed) >= 99.99:
			return step_done(docs=docs, date=_last(done))
		started = next((i for i in invoices if i.docstatus == 0), None)
		waiting = not_billed(notes, o.per_delivered, o.per_billed)
		if started:
			return step_now("draft", action=self._draft("Sales Invoice", started.name, "finish"), docs=docs)
		if not waiting and delivery != "skip":
			if done:
				return step_done(docs=docs, date=_last(done))
			step = step_later()
			if self.may["Sales Invoice"]:
				# Some customers are invoiced before they get anything.
				step["action"] = act_make("invoice", INVOICE_FROM_ORDER, o.name)
			return step
		step = step_now("delivered" if waiting else "ordered", docs=docs)
		if self.may["Sales Invoice"]:
			# From the delivery when there is one, so ERPNext matches the invoice with what left.
			one = isinstance(waiting, list) and len(waiting) == 1
			step["action"] = act_make("invoice", INVOICE_FROM_DELIVERY, waiting[0].name) if one else act_make("invoice", INVOICE_FROM_ORDER, o.name)
		return step

	def _pay_step(self, invoices, payments, billed):
		owed = sorted((i for i in invoices if flt(i.outstanding_amount) > 0), key=lambda i: str(i.due_date or "9999"))
		if not owed:
			return step_done() if billed and invoices else step_later()
		first = owed[0]
		step = step_now("due", due=first.due_date, today=self.today, docs=("Sales Invoice", [i.name for i in invoices]))
		step["owed"] = {"amount": sum(flt(i.outstanding_amount) for i in owed), "currency": first.party_account_currency}
		started = next((payments[i.name] for i in owed if i.name in payments), None)
		if started:
			step["action"] = act_open("Payment Entry", started, "finish")
		elif self.may["Payment Entry"]:
			step["action"] = {"kind": "collect", "doctype": "Sales Invoice", "name": first.name}
		return step

	def _deliveries(self, names):
		if not names:
			return {}
		return {
			n.name: n
			for n in read_list(
				"Delivery Note",
				{"name": ["in", list(names)], "is_return": 0},
				["customer", "customer_name", "posting_date", "status", "docstatus", "per_billed", "currency", "grand_total", "rounded_total"],
				limit=0,
			)
		}

	def _invoices(self, names):
		if not names:
			return {}, {}
		invoices = {
			i.name: i
			for i in read_list(
				"Sales Invoice",
				{"name": ["in", list(names)], "is_return": 0},
				["customer", "customer_name", "posting_date", "due_date", "docstatus", "currency", "update_stock",
				 "outstanding_amount", "party_account_currency", "grand_total", "rounded_total"],
				limit=0,
			)
		}
		drafts = {}
		if invoices and can("Payment Entry"):
			for ref in frappe.get_all(
				"Payment Entry Reference",
				filters={"reference_doctype": "Sales Invoice", "reference_name": ["in", list(invoices)], "docstatus": 0},
				fields=["parent", "reference_name"],
				limit=0,
			):
				drafts[ref.reference_name] = ref.parent
		return invoices, drafts

	# sales that are not an order yet, or never were one

	def quotes(self, names):
		quotes = read_list(
			"Quotation",
			{"name": ["in", list(names)], "docstatus": ["<", 2]},
			["party_name", "customer_name", "transaction_date", "valid_till", "status", "docstatus", "currency", "grand_total", "rounded_total"],
			limit=0,
		) if names else []
		items = by_key(read_rows("Quotation Item", "Quotation", [q.name for q in quotes], ["item_code", "item_name", "qty", "stock_qty", "uom"]), "parent")
		drafted = drafted_quantities("Sales Order Item", "Sales Order", "quotation_item", [i.name for rows in items.values() for i in rows])
		out = []
		for q in quotes:
			rows = items.get(q.name, [])
			if q.docstatus == 0:
				steps = {"quote": step_now("draft", action=self._draft("Quotation", q.name)), "order": step_later()}
			else:
				steps = {"quote": step_done(date=q.transaction_date, docs=("Quotation", [q.name])), "order": step_now("answer", due=q.valid_till)}
				if not self.valid(q):
					steps["order"] = step_later()
				elif self.may["Sales Order"]:
					steps["order"]["action"] = act_make("agree", ORDER_FROM_QUOTE, q.name)
			steps.update(delivery=step_later(), invoice=step_later(), pay=step_later())
			line = make_line("sell", STEPS, "Quotation", q.name, q.customer_name or q.party_name, rows, steps,
			                 flt(q.rounded_total) or flt(q.grand_total), q.currency, q.transaction_date, q.party_name)
			# The draft order is the sale now. Asking for a second one would sell the same goods twice.
			line["in_drafts"] = bool(rows) and all(drafted.get(i.name, 0) >= flt(i.stock_qty or i.qty) - 0.001 for i in rows)
			out.append(line)
		return out

	def valid(self, q):
		return q.status in QUOTE_OPEN and not (q.valid_till and getdate(q.valid_till) < self.today)

	def deliveries(self, names):
		notes = [n for n in self._deliveries(names).values() if n.docstatus < 2]
		keys = [n.name for n in notes]
		items = by_key(read_rows("Delivery Note Item", "Delivery Note", keys, ["item_code", "item_name", "qty", "uom"]), "parent")
		linked = by_key(read_rows("Sales Invoice Item", "Sales Invoice", None, ["delivery_note"],
		                          delivery_note=["in", keys], docstatus=["<", 2]), "delivery_note") if keys else {}
		invoice_docs, payments = self._invoices({r.parent for rows in linked.values() for r in rows})
		out = []
		for n in notes:
			invoices = docs_of(linked.get(n.name, []), invoice_docs)
			done = [i for i in invoices if i.docstatus == 1]
			steps = {"quote": step_skip(), "order": step_skip()}
			if n.docstatus == 0:
				steps.update(delivery=step_now("draft", action=self._draft("Delivery Note", n.name)), invoice=step_later())
			else:
				steps["delivery"] = step_done(date=n.posting_date, docs=("Delivery Note", [n.name]))
				started = next((i for i in invoices if i.docstatus == 0), None)
				if not not_billed([n], 0, 0):
					steps["invoice"] = step_done(docs=("Sales Invoice", [i.name for i in done]), date=_last(done))
				elif started:
					steps["invoice"] = step_now("draft", action=self._draft("Sales Invoice", started.name, "finish"))
				else:
					steps["invoice"] = step_now("delivered", action=act_make("invoice", INVOICE_FROM_DELIVERY, n.name) if self.may["Sales Invoice"] else None)
			steps["pay"] = self._pay_step(done, payments, billed=steps["invoice"]["state"] == "done")
			out.append(make_line("sell", STEPS, "Delivery Note", n.name, n.customer_name or n.customer, items.get(n.name, []), steps,
			                     flt(n.rounded_total) or flt(n.grand_total), n.currency, n.posting_date, n.customer))
		return out

	def invoices(self, names):
		invoices, payments = self._invoices(names)
		invoices = [i for i in invoices.values() if i.docstatus < 2]
		items = by_key(read_rows("Sales Invoice Item", "Sales Invoice", [i.name for i in invoices], ["item_code", "item_name", "qty", "uom"]), "parent")
		out = []
		for i in invoices:
			steps = {"quote": step_skip(), "order": step_skip(), "delivery": step_skip()}
			if i.docstatus == 0:
				steps.update(invoice=step_now("draft", action=self._draft("Sales Invoice", i.name)), pay=step_later())
			else:
				if i.update_stock:
					steps["delivery"] = step_done(date=i.posting_date, docs=("Sales Invoice", [i.name]))
				steps["invoice"] = step_done(date=i.posting_date, docs=("Sales Invoice", [i.name]))
				steps["pay"] = self._pay_step([i], payments, billed=True)
			out.append(make_line("sell", STEPS, "Sales Invoice", i.name, i.customer_name or i.customer, items.get(i.name, []), steps,
			                     flt(i.rounded_total) or flt(i.grand_total), i.currency, i.posting_date, i.customer))
		return out


def _last(docs):
	return max((d.posting_date for d in docs), default=None)


# ---- the goods


def _stock(places):
	"""What is on the shelf now, for each item in its warehouse. Items that are not kept in stock are left out."""
	places = {(item, warehouse) for item, warehouse in places if item and warehouse}
	# Where stock may go below zero, the count on the shelf does not decide what can leave.
	if not places or not can("Bin") or cint(frappe.db.get_single_value("Stock Settings", "allow_negative_stock")):
		return {}
	kept = set(frappe.get_all("Item", filters={"name": ["in", list({i for i, w in places})], "is_stock_item": 1}, pluck="name", limit=0))
	out = {place: 0.0 for place in places if place[0] in kept}
	for b in frappe.get_all("Bin", filters={"item_code": ["in", list(kept)], "warehouse": ["in", list({w for i, w in places})]},
	                        fields=["item_code", "warehouse", "actual_qty"], limit=0) if kept else []:
		if (b.item_code, b.warehouse) in out:
			out[(b.item_code, b.warehouse)] = flt(b.actual_qty)
	return out


def _ready(items, stock):
	"""Whether what is left of an order can leave now: all of it, some of it, or none."""
	shelf, left, have = dict(stock), 0, 0
	for i in items:
		place = (i.item_code, i.warehouse)
		need = max(flt(i.qty) - flt(i.delivered_qty), 0) * (flt(i.conversion_factor) or 1)
		if place not in shelf or not need or i.delivered_by_supplier:
			continue
		take = min(max(shelf[place], 0), need)
		shelf[place] -= take
		left, have = left + need, have + take
	if not left:
		return None
	return "all" if have >= left - 0.001 else "some" if have > 0 else "none"


# ---- the page


@frappe.whitelist()
def board():
	"""Every sale that still needs someone."""
	check_user(available)
	reader, company = Reader(), company_of_user()
	own = {"company": company} if company else {}

	open_orders = read_list("Sales Order", {**own, "docstatus": ["<", 2], "status": ["in", ORDER_OPEN]}, order_by="delivery_date asc")
	quotes = read_list("Quotation", {**own, "docstatus": ["<", 2], "status": ["in", QUOTE_OPEN]},
	                   ["status", "valid_till", "transaction_date"], order_by="transaction_date desc")
	since = getdate(add_days(nowdate(), -QUOTE_DAYS))
	live = [q.name for q in quotes if reader.valid(q) and (q.valid_till or getdate(q.transaction_date) >= since)]
	notes = read_list("Delivery Note", {**own, "docstatus": ["<", 2], "is_return": 0, "status": ["in", ["Draft", "To Bill", "Partially Billed"]]},
	                  order_by="posting_date asc")
	invoices = read_list("Sales Invoice", {**own, "docstatus": 1, "is_return": 0, "outstanding_amount": [">", 0]}, order_by="due_date asc")
	invoices += read_list("Sales Invoice", {**own, "docstatus": 0, "is_return": 0}, order_by="posting_date asc")
	capped = any(len(rows) >= MOST for rows in (open_orders, quotes, notes, invoices))

	# A delivered and invoiced order comes back while it is not paid. What has no order gets a line of its own.
	orders, alone, single = [o.name for o in open_orders], [], []
	of_note = _orders_of_notes([n.name for n in notes])
	alone += [n.name for n in notes if None in of_note[n.name] or not of_note[n.name]]
	links = by_key(read_rows("Sales Invoice Item", "Sales Invoice", [i.name for i in invoices], ["sales_order", "delivery_note"]), "parent")
	of_note.update(_orders_of_notes({r.delivery_note for rows in links.values() for r in rows if r.delivery_note and not r.sales_order} - set(of_note)))
	for i in invoices:
		rows = links.get(i.name, [])
		orders += [r.sales_order for r in rows if r.sales_order]
		alone += [r.delivery_note for r in rows if r.delivery_note and not r.sales_order and None in of_note[r.delivery_note]]
		if not rows or any(not r.sales_order and not r.delivery_note for r in rows):
			single.append(i.name)

	lines = reader.orders(unique(orders)) + reader.quotes(live) + reader.deliveries(unique(alone)) + reader.invoices(single)
	lines = [line for line in lines if line["current"] and not line.get("in_drafts")]
	lines.sort(key=lambda r: (-r["late"], str(r["due"] or "9999"), str(r["date"])))
	return {
		"lines": lines,
		"capped": capped,
		"most": MOST,
		"today": nowdate(),
		"owing": _owing(own),
		"may": {d: reader.may[d] for d in DOCTYPES},
	}


def _orders_of_notes(names):
	out = defaultdict(set)
	for row in read_rows("Delivery Note Item", "Delivery Note", list(names), ["against_sales_order"]):
		out[row.parent].add(row.against_sales_order or None)
	return out


def _open_invoices(filters):
	"""What customers owe, in the company's currency."""
	currency = {}
	rows = read_list("Sales Invoice", {**filters, "docstatus": 1, "outstanding_amount": [">", 0]},
	                 ["customer", "customer_name", "company", "due_date", "outstanding_amount", "currency", "party_account_currency", "conversion_rate"], limit=0)
	for r in rows:
		own = currency.setdefault(r.company, frappe.get_cached_value("Company", r.company, "default_currency"))
		r.amount = flt(r.outstanding_amount) * (1 if r.party_account_currency == own else flt(r.conversion_rate) or 1)
		r.late = max(date_diff(nowdate(), r.due_date), 0) if r.due_date else 0
		r.own = own
	return rows


def _owing(own, limit=5):
	"""The customers whose payments are late, the largest first. None when the user may not know."""
	if not can("Sales Invoice"):
		return None
	out = {}
	for r in _open_invoices(own):
		if r.late:
			row = out.setdefault(r.customer, {"customer": r.customer, "label": strip_html(r.customer_name or r.customer), "amount": 0, "late": 0, "count": 0, "currency": r.own})
			row["amount"] += r.amount
			row["late"] = max(row["late"], r.late)
			row["count"] += 1
	return sorted(out.values(), key=lambda r: -r["amount"])[:limit]


# ---- the sale a document belongs to


@frappe.whitelist()
def sale(doctype: str, name: str):
	"""The lines this document is part of, for the top of its form."""
	if doctype not in DOCTYPES:
		raise frappe.PermissionError
	check_user(available)
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	if doc.docstatus == 2 or doc.get("is_return"):
		return []
	reader = Reader()
	linked = lambda field: unique(i.get(field) for i in doc.items)
	if doctype == "Quotation":
		orders = unique(r.parent for r in read_rows("Sales Order Item", "Sales Order", None, prevdoc_docname=name, docstatus=["<", 2]))
		return reader.orders(orders) or reader.quotes([name])
	if doctype == "Sales Order":
		return reader.orders([name])
	if doctype == "Delivery Note":
		return reader.orders(linked("against_sales_order")) or reader.deliveries([name])
	return reader.orders(linked("sales_order")) or reader.deliveries(linked("delivery_note")) or reader.invoices([name])


# ---- what the person would otherwise look up


@frappe.whitelist()
def facts(doctype: str, rows: str | list, party: str | None = None):
	"""Beside each item: what is on the shelf, what the order says, and the last price this customer paid."""
	check_user(available)
	if doctype not in DOCTYPES:
		raise frappe.PermissionError
	rows = [frappe._dict(r) for r in frappe.parse_json(rows)[:200]]
	stock = _stock((r.item_code, r.warehouse) for r in rows)
	prices = _last_prices(unique(r.item_code for r in rows), party) if party and doctype != "Delivery Note" else {}
	ordered = {}
	if doctype == "Delivery Note" and (wanted := unique(r.so_detail for r in rows)):
		found = frappe.get_all("Sales Order Item", filters={"name": ["in", wanted]}, fields=["name", "parent", "qty", "delivered_qty"], limit=0)
		readable = {o.name for o in read_list("Sales Order", {"name": ["in", unique(r.parent for r in found)]}, limit=0)}
		ordered = {r.name: {"ordered": flt(r.qty), "moved": flt(r.delivered_qty)} for r in found if r.parent in readable}
	return [{"stock": stock.get((r.item_code, r.warehouse)), **ordered.get(r.so_detail, {}), **prices.get(r.item_code, {})} for r in rows]


def _last_prices(items, customer):
	if not items:
		return {}
	company = company_of_user()
	orders = read_list("Sales Order", {"docstatus": 1, "customer": customer, **({"company": company} if company else {})},
	                   ["transaction_date"], order_by="transaction_date desc, creation desc", limit=200)
	place = {o.name: i for i, o in enumerate(orders)}
	out = {}
	for r in sorted(read_rows("Sales Order Item", "Sales Order", list(place), ["item_code", "base_rate", "conversion_factor"], item_code=["in", items]),
	                key=lambda r: place[r.parent]):
		if r.item_code not in out and flt(r.base_rate):
			out[r.item_code] = {"price": flt(r.base_rate) / (flt(r.conversion_factor) or 1), "date": orders[place[r.parent]].transaction_date}
	return out


@frappe.whitelist()
def customer(name: str, company: str | None = None):
	"""What to know before promising this customer more: what they owe, since when, and their limit."""
	check_user(available)
	if not frappe.db.exists("Customer", name) or not frappe.has_permission("Customer", "read", name):
		raise frappe.PermissionError
	company = company or company_of_user()
	own = {"company": company} if company else {}
	invoices = _open_invoices({**own, "customer": name})
	limit = frappe.db.get_value("Customer Credit Limit", {"parent": name, "parenttype": "Customer", **own}, "credit_limit")
	return {
		"seen": can("Sales Invoice"),
		"owes": sum(i.amount for i in invoices),
		"late": max((i.late for i in invoices), default=0),
		"limit": flt(limit),
		"currency": frappe.get_cached_value("Company", company, "default_currency") if company else None,
	}


@frappe.whitelist()
def reports():
	"""The selling reports this user may open."""
	check_user(available)
	return permitted_reports(REPORTS)
