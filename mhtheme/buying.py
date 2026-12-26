"""Buying as people work on it: one line for each purchase, from the request to the payment.

ERPNext keeps a purchase in up to seven documents. This module reads them together and says, for each
of six steps, what is done and what the next person has to do. It never changes a document. The only
thing it creates is a draft purchase order from the quotations someone chose.
"""

from collections import defaultdict

import frappe
from frappe import _
from frappe.utils import add_days, cint, date_diff, flt, getdate, nowdate, strip_html

from mhtheme.lines import (
	MOST, act_make, act_open, by_key, can, check_user, company_of_user, docs_of, drafted_quantities, make_line, not_billed,
	part_of, permitted_reports, read_list, read_rows, step_done, step_later, step_now, step_skip, unique,
)

STEPS = ["request", "quote", "order", "receipt", "bill", "pay"]
# A question to suppliers that nobody answered in this time is not open work any more.
QUOTE_DAYS = 90
PRICE_DAYS = 180

ORDER_OPEN = ["Draft", "On Hold", "To Pay", "To Receive and Bill", "To Receive", "To Bill"]
REQUEST_OPEN = ["Draft", "Pending", "Partially Ordered", "Partially Received"]

MAKE_RECEIPT = "erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_receipt"
BILL_FROM_ORDER = "erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_invoice"
BILL_FROM_RECEIPT = "erpnext.stock.doctype.purchase_receipt.purchase_receipt.make_purchase_invoice"
ORDER_FROM_REQUEST = "erpnext.stock.doctype.material_request.material_request.make_purchase_order"
ORDER_FROM_QUOTE = "erpnext.buying.doctype.supplier_quotation.supplier_quotation.make_purchase_order"
QUOTE_FROM_ASK = "erpnext.buying.doctype.request_for_quotation.request_for_quotation.make_supplier_quotation_from_rfq"

DOCTYPES = [
	"Material Request",
	"Request for Quotation",
	"Supplier Quotation",
	"Purchase Order",
	"Purchase Receipt",
	"Purchase Invoice",
]
# A report is offered with the question it answers. The words are in public/js/buying/reports.js.
REPORTS = [
	"Purchase Order Analysis",
	"Requested Items to Order and Receive",
	"Procurement Tracker",
	"Items To Be Requested",
	"Purchase Analytics",
	"Item-wise Purchase History",
	"Supplier Quotation Comparison",
	"Item Wise Consumption",
	"Purchase Order Trends",
	"Purchase Receipt Trends",
	"Purchase Invoice Trends",
	"Accounts Payable",
	"Purchase Register",
	"Supplier Ledger Summary",
]


# ---- what the user may do


def available():
	"""Whether this user has any part in buying."""
	return any(can(d) for d in ("Purchase Order", "Purchase Receipt", "Material Request"))


# ---- reading


class Reader:
	"""Reads the documents of many purchases together, so the page does not ask once for each line."""

	def __init__(self):
		self.today = getdate(nowdate())
		self.may = {d: can(d, "create") for d in (*DOCTYPES, "Payment Entry")}
		self.may_edit = can("Purchase Order", "write")

	# orders

	def orders(self, names):
		orders = read_list(
			"Purchase Order",
			{"name": ["in", list(names)], "docstatus": ["<", 2]},
			["supplier", "supplier_name", "transaction_date", "schedule_date", "status", "docstatus", "currency",
			 "grand_total", "rounded_total", "per_received", "per_billed"],
			limit=0,
		) if names else []
		if not orders:
			return []
		keys = [o.name for o in orders]
		items = by_key(
			read_rows("Purchase Order Item", "Purchase Order", keys,
			      ["item_code", "item_name", "qty", "received_qty", "uom", "material_request", "supplier_quotation"]),
			"parent",
		)
		receipts = by_key(read_rows("Purchase Receipt Item", "Purchase Receipt", None, ["purchase_order", "docstatus"],
		                     purchase_order=["in", keys], docstatus=["<", 2]), "purchase_order")
		bills = by_key(read_rows("Purchase Invoice Item", "Purchase Invoice", None, ["purchase_order", "docstatus"],
		                  purchase_order=["in", keys], docstatus=["<", 2]), "purchase_order")
		receipt_docs = self._receipts({r.parent for rows in receipts.values() for r in rows})
		bill_docs, payments = self._bills({r.parent for rows in bills.values() for r in rows})
		return [
			self._order(
				o,
				items.get(o.name, []),
				docs_of(receipts.get(o.name, []), receipt_docs),
				docs_of(bills.get(o.name, []), bill_docs),
				payments,
			)
			for o in orders
		]

	def _order(self, o, items, receipts, bills, payments):
		requests = unique(i.material_request for i in items)
		quotes = unique(i.supplier_quotation for i in items)
		draft = o.docstatus == 0
		steps = {
			"request": step_done(docs=("Material Request", requests)) if requests else step_skip(),
			"quote": step_done(docs=("Supplier Quotation", quotes)) if quotes else step_skip(),
		}
		if draft or o.status == "On Hold":
			steps["order"] = step_now("draft" if draft else "hold", action=act_open("Purchase Order", o.name) if self.may_edit else None)
		else:
			steps["order"] = step_done(date=o.transaction_date, docs=("Purchase Order", [o.name]))

		steps["receipt"] = self._receipt_step(o, items, receipts, draft)
		steps["bill"] = self._bill_step(o, receipts, bills, draft)
		steps["pay"] = self._pay_step([b for b in bills if b.docstatus == 1], payments, billed=flt(o.per_billed) >= 99.99)
		return make_line("buy", STEPS, "Purchase Order", o.name, o.supplier_name or o.supplier, items, steps,
		             flt(o.rounded_total) or flt(o.grand_total), o.currency, o.transaction_date, o.supplier)

	def _receipt_step(self, o, items, receipts, draft):
		docs = ("Purchase Receipt", [r.name for r in receipts if r.docstatus == 1])
		if draft:
			return step_later()
		if flt(o.per_received) >= 99.99 or o.status in ("Completed", "Delivered", "To Bill", "To Pay"):
			return step_done(docs=docs)
		if o.status == "On Hold":
			return step_later()
		step = step_now("due", due=o.schedule_date, today=self.today, docs=docs)
		if flt(o.per_received):
			step["part"] = part_of(items, "received_qty", "qty", o.per_received)
		started = next((r for r in receipts if r.docstatus == 0), None)
		if started:
			step["action"] = act_open("Purchase Receipt", started.name, "finish")
		elif self.may["Purchase Receipt"]:
			step["action"] = act_make("receive", MAKE_RECEIPT, o.name)
		return step

	def _bill_step(self, o, receipts, bills, draft):
		done = [b for b in bills if b.docstatus == 1]
		docs = ("Purchase Invoice", [b.name for b in done])
		if draft:
			return step_later()
		if flt(o.per_billed) >= 99.99:
			return step_done(docs=docs, text=done[0].bill_no if len(done) == 1 else None)
		started = next((b for b in bills if b.docstatus == 0), None)
		arrived = not_billed(receipts, o.per_received, o.per_billed)
		if not (started or arrived):
			# Everything that arrived is billed. The step opens again with the next goods.
			return step_done(docs=docs, text=done[0].bill_no if len(done) == 1 else None) if done else step_later()
		step = step_now("arrived", docs=docs)
		if started:
			step["action"] = act_open("Purchase Invoice", started.name, "finish")
		elif self.may["Purchase Invoice"]:
			# From the receipt when there is one, so ERPNext matches the bill with what arrived.
			waiting = [r for r in receipts if r.docstatus == 1 and flt(r.per_billed) < 99.99]
			step["action"] = (
				act_make("bill", BILL_FROM_RECEIPT, waiting[0].name)
				if len(waiting) == 1
				else act_make("bill", BILL_FROM_ORDER, o.name)
			)
		return step

	def _pay_step(self, bills, payments, billed):
		owed = sorted((b for b in bills if flt(b.outstanding_amount) > 0), key=lambda b: str(b.due_date or "9999"))
		docs = ("Purchase Invoice", [b.name for b in bills])
		if not owed:
			return step_done() if billed and bills else step_later()
		first = owed[0]
		step = step_now("due", due=first.due_date, today=self.today, docs=docs)
		step["owed"] = {"amount": sum(flt(b.outstanding_amount) for b in owed), "currency": first.party_account_currency}
		started = next((payments[b.name] for b in owed if b.name in payments), None)
		if started:
			step["action"] = act_open("Payment Entry", started, "finish")
		elif self.may["Payment Entry"]:
			step["action"] = {"kind": "pay", "doctype": "Purchase Invoice", "name": first.name}
		return step

	def _receipts(self, names):
		if not names:
			return {}
		return {
			r.name: r
			for r in read_list(
				"Purchase Receipt",
				{"name": ["in", list(names)], "is_return": 0},
				["supplier", "supplier_name", "posting_date", "status", "docstatus", "per_billed", "currency",
				 "grand_total", "rounded_total"],
				limit=0,
			)
		}

	def _bills(self, names):
		if not names:
			return {}, {}
		bills = {
			b.name: b
			for b in read_list(
				"Purchase Invoice",
				{"name": ["in", list(names)], "is_return": 0},
				["supplier", "supplier_name", "posting_date", "due_date", "bill_no", "docstatus", "currency",
				 "outstanding_amount", "party_account_currency", "grand_total", "rounded_total"],
				limit=0,
			)
		}
		drafts = {}
		if bills and can("Payment Entry"):
			for ref in frappe.get_all(
				"Payment Entry Reference",
				filters={"reference_doctype": "Purchase Invoice", "reference_name": ["in", list(bills)], "docstatus": 0},
				fields=["parent", "reference_name"],
				limit=0,
			):
				drafts[ref.reference_name] = ref.parent
		return bills, drafts

	# requests that were not ordered yet

	def requests(self, names):
		requests = read_list(
			"Material Request",
			{"name": ["in", list(names)], "docstatus": ["<", 2]},
			["transaction_date", "schedule_date", "status", "docstatus", "per_ordered"],
			limit=0,
		) if names else []
		if not requests:
			return []
		keys = [r.name for r in requests]
		items = by_key(read_rows("Material Request Item", "Material Request", keys,
		                  ["item_code", "item_name", "qty", "stock_qty", "ordered_qty", "uom"]), "parent")
		asked = self._asked("material_request", keys)
		drafted = drafted_quantities("Purchase Order Item", "Purchase Order", "material_request_item", [i.name for rows in items.values() for i in rows])
		return [self._request(r, items.get(r.name, []), *asked[r.name], drafted) for r in requests]

	def _request(self, r, items, asks, quotes, drafted):
		if r.docstatus == 0:
			steps = {"request": step_now("draft", action=act_open("Material Request", r.name)), "quote": step_later(), "order": step_later()}
		else:
			steps = {
				"request": step_done(date=r.transaction_date, docs=("Material Request", [r.name])),
				**self._quote_steps(asks, quotes, "material_request", r.name, r.schedule_date),
			}
			if flt(r.per_ordered):
				for item in items:
					item.asked = item.stock_qty or item.qty
				steps["order"]["part"] = part_of(items, "ordered_qty", "asked", r.per_ordered)
		steps.update(receipt=step_later(), bill=step_later(), pay=step_later())
		line = make_line("buy", STEPS, "Material Request", r.name, None, items, steps, 0, None, r.transaction_date)
		# Draft orders hold everything that is left. They are the purchase now, and ordering again would double it.
		line["in_drafts"] = bool(drafted) and all(
			flt(i.ordered_qty) + drafted.get(i.name, 0) >= flt(i.stock_qty or i.qty) - 0.001 for i in items
		)
		return line

	def _quote_steps(self, asks, quotes, source, name, needed):
		"""The price is the step that can go three ways: ask for it, wait for it, or choose between answers."""
		ready = [q for q in quotes if q.docstatus == 1 and self._valid(q)]
		started = next((q for q in quotes if q.docstatus == 0), None)
		sent = [a for a in asks if a.docstatus == 1]
		draft = next((a for a in asks if a.docstatus == 0), None)
		order = step_later()
		if ready:
			quote = step_now("quotes", docs=("Supplier Quotation", [q.name for q in ready]))
			quote["count"] = len(ready)
			quote["action"] = {"kind": "compare", "source": source, "name": name}
		elif started:
			quote = step_now("draft", action=act_open("Supplier Quotation", started.name, "finish"))
		elif sent:
			quote = step_now("asked", docs=("Request for Quotation", [a.name for a in sent]))
			quote["count"] = sum(len(a.suppliers) for a in sent)
			if self.may["Supplier Quotation"]:
				quote["action"] = _price_action(sent)
		elif draft:
			quote = step_now("draft", action=act_open("Request for Quotation", draft.name, "finish"))
		else:
			quote = step_now("needed", due=needed)
			if self.may["Request for Quotation"] and source == "material_request":
				quote["action"] = act_make("ask", "mhtheme.buying.ask_prices", name)
		if not ready and source == "material_request" and self.may["Purchase Order"]:
			# Someone who already knows the supplier and the price does not need a quotation.
			order["action"] = act_make("order", ORDER_FROM_REQUEST, name)
		if needed and quote["text"] != "needed":
			quote["due"] = needed
		return {"quote": quote, "order": order}

	def _valid(self, q):
		return q.status not in ("Expired", "Stopped", "Cancelled", "Ordered") and not (
			q.valid_till and getdate(q.valid_till) < self.today
		)

	def _asked(self, field, keys):
		"""For each request: the questions sent to suppliers and their answers."""
		out = {k: ([], []) for k in keys}
		if field == "material_request" and can("Request for Quotation"):
			found = by_key(read_rows("Request for Quotation Item", "Request for Quotation", None, [field],
			                  **{field: ["in", keys], "docstatus": ["<", 2]}), "parent")
			for ask in self._asks(found):
				for key in unique(r.get(field) for r in found[ask.name]):
					out[key][0].append(ask)
		if can("Supplier Quotation"):
			found = by_key(read_rows("Supplier Quotation Item", "Supplier Quotation", None, [field],
			                  **{field: ["in", keys], "docstatus": ["<", 2]}), "parent")
			for quote in read_list("Supplier Quotation", {"name": ["in", list(found)]},
			                   ["status", "docstatus", "valid_till", "supplier", "supplier_name"], limit=0) if found else []:
				for key in unique(r.get(field) for r in found[quote.name]):
					out[key][1].append(quote)
		return out

	def _asks(self, names):
		asks = read_list("Request for Quotation", {"name": ["in", list(names)], "docstatus": ["<", 2]},
		             ["transaction_date", "schedule_date", "docstatus"], limit=0) if names else []
		suppliers = by_key(read_rows("Request for Quotation Supplier", "Request for Quotation", [a.name for a in asks],
		                      ["supplier", "supplier_name"]), "parent")
		for ask in asks:
			ask.suppliers = suppliers.get(ask.name, [])
		return asks

	# work that did not start with a request or an order

	def asks(self, names):
		asks = self._asks(names)
		if not asks:
			return []
		keys = [a.name for a in asks]
		items = by_key(read_rows("Request for Quotation Item", "Request for Quotation", keys, ["item_code", "item_name", "qty", "uom"]), "parent")
		quotes = self._asked("request_for_quotation", keys)
		out = []
		for a in asks:
			steps = {"request": step_skip()}
			if a.docstatus == 0:
				steps.update(quote=step_now("draft", action=act_open("Request for Quotation", a.name)), order=step_later())
			else:
				steps.update(self._quote_steps([a], quotes[a.name][1], "request_for_quotation", a.name, a.schedule_date))
			steps.update(receipt=step_later(), bill=step_later(), pay=step_later())
			out.append(make_line("buy", STEPS, "Request for Quotation", a.name, None, items.get(a.name, []), steps, 0, None, a.transaction_date))
		return out

	def quotes(self, names):
		quotes = read_list("Supplier Quotation", {"name": ["in", list(names)], "docstatus": ["<", 2]},
		               ["supplier", "supplier_name", "transaction_date", "docstatus", "currency", "grand_total", "rounded_total"],
		               limit=0) if names else []
		items = by_key(read_rows("Supplier Quotation Item", "Supplier Quotation", [q.name for q in quotes], ["item_code", "item_name", "qty", "uom"]), "parent")
		out = []
		for q in quotes:
			if q.docstatus == 0:
				steps = {"quote": step_now("draft", action=act_open("Supplier Quotation", q.name)), "order": step_later()}
			else:
				steps = {"quote": step_done(date=q.transaction_date, docs=("Supplier Quotation", [q.name])), "order": step_now("quotes")}
				steps["order"]["count"] = 1
				if self.may["Purchase Order"]:
					steps["order"]["action"] = act_make("order", ORDER_FROM_QUOTE, q.name)
			steps.update(request=step_skip(), receipt=step_later(), bill=step_later(), pay=step_later())
			out.append(make_line("buy", STEPS, "Supplier Quotation", q.name, q.supplier_name or q.supplier, items.get(q.name, []), steps,
			                 flt(q.rounded_total) or flt(q.grand_total), q.currency, q.transaction_date, q.supplier))
		return out

	def receipts(self, names):
		receipts = [r for r in self._receipts(names).values() if r.docstatus < 2]
		keys = [r.name for r in receipts]
		items = by_key(read_rows("Purchase Receipt Item", "Purchase Receipt", keys, ["item_code", "item_name", "qty", "uom"]), "parent")
		linked = by_key(read_rows("Purchase Invoice Item", "Purchase Invoice", None, ["purchase_receipt"],
		                   purchase_receipt=["in", keys], docstatus=["<", 2]), "purchase_receipt") if keys else {}
		bill_docs, payments = self._bills({r.parent for rows in linked.values() for r in rows})
		out = []
		for r in receipts:
			bills = docs_of(linked.get(r.name, []), bill_docs)
			done = [b for b in bills if b.docstatus == 1]
			steps = {"request": step_skip(), "quote": step_skip(), "order": step_skip()}
			if r.docstatus == 0:
				steps.update(receipt=step_now("draft", action=act_open("Purchase Receipt", r.name)), bill=step_later())
			else:
				steps["receipt"] = step_done(date=r.posting_date, docs=("Purchase Receipt", [r.name]))
				if flt(r.per_billed) >= 99.99 or r.status == "Completed":
					steps["bill"] = step_done(docs=("Purchase Invoice", [b.name for b in done]), text=done[0].bill_no if len(done) == 1 else None)
				else:
					started = next((b for b in bills if b.docstatus == 0), None)
					steps["bill"] = step_now("arrived")
					if started:
						steps["bill"]["action"] = act_open("Purchase Invoice", started.name, "finish")
					elif self.may["Purchase Invoice"]:
						steps["bill"]["action"] = act_make("bill", BILL_FROM_RECEIPT, r.name)
			steps["pay"] = self._pay_step(done, payments, billed=steps["bill"]["state"] == "done")
			out.append(make_line("buy", STEPS, "Purchase Receipt", r.name, r.supplier_name or r.supplier, items.get(r.name, []), steps,
			                 flt(r.rounded_total) or flt(r.grand_total), r.currency, r.posting_date, r.supplier))
		return out

	def bills(self, names):
		bills, payments = self._bills(names)
		bills = [b for b in bills.values() if b.docstatus < 2]
		items = by_key(read_rows("Purchase Invoice Item", "Purchase Invoice", [b.name for b in bills], ["item_code", "item_name", "qty", "uom"]), "parent")
		out = []
		for b in bills:
			steps = {"request": step_skip(), "quote": step_skip(), "order": step_skip(), "receipt": step_skip()}
			if b.docstatus == 0:
				steps.update(bill=step_now("draft", action=act_open("Purchase Invoice", b.name)), pay=step_later())
			else:
				steps["bill"] = step_done(date=b.posting_date, docs=("Purchase Invoice", [b.name]), text=b.bill_no)
				steps["pay"] = self._pay_step([b], payments, billed=True)
			out.append(make_line("buy", STEPS, "Purchase Invoice", b.name, b.supplier_name or b.supplier, items.get(b.name, []), steps,
			                 flt(b.rounded_total) or flt(b.grand_total), b.currency, b.posting_date, b.supplier))
		return out


# ---- pieces of a purchase


def _price_action(asks, answered=()):
	"""Entering the price of a supplier who was asked and whose answer is not in ERPNext yet."""
	choices = [{"name": a.name, "supplier": s.supplier, "label": s.supplier_name or s.supplier}
	           for a in asks for s in a.suppliers if s.supplier not in answered]
	return {"kind": "price", "method": QUOTE_FROM_ASK, "choices": choices} if choices else None


# ---- the page


@frappe.whitelist()
def board():
	"""Every purchase that still needs someone."""
	check_user(available)
	reader, company = Reader(), company_of_user()
	own = {"company": company} if company else {}
	since = add_days(nowdate(), -QUOTE_DAYS)

	open_orders = read_list("Purchase Order", {**own, "docstatus": ["<", 2], "status": ["in", ORDER_OPEN]}, order_by="schedule_date asc")
	requests = read_list(
		"Material Request",
		{**own, "docstatus": ["<", 2], "material_request_type": "Purchase", "status": ["in", REQUEST_OPEN], "per_ordered": ["<", 99.99]},
		order_by="schedule_date asc",
	)
	receipts = read_list("Purchase Receipt", {**own, "docstatus": ["<", 2], "is_return": 0, "status": ["in", ["Draft", "To Bill", "Partly Billed"]]},
	                 order_by="posting_date asc")
	bills = read_list("Purchase Invoice", {**own, "docstatus": 1, "is_return": 0, "outstanding_amount": [">", 0]}, order_by="due_date asc")
	bills += read_list("Purchase Invoice", {**own, "docstatus": 0, "is_return": 0}, order_by="posting_date asc")
	capped = any(len(rows) >= MOST for rows in (open_orders, requests, receipts, bills))

	orders = [o.name for o in open_orders]
	# A finished order comes back while its bill is not paid. What has no order gets a line of its own.
	of_receipt, of_bill = defaultdict(set), defaultdict(set)
	for row in read_rows("Purchase Receipt Item", "Purchase Receipt", [r.name for r in receipts], ["purchase_order"]):
		of_receipt[row.parent].add(row.purchase_order or None)
	for row in read_rows("Purchase Invoice Item", "Purchase Invoice", [b.name for b in bills], ["purchase_order", "purchase_receipt"]):
		of_bill[row.parent].add(("order", row.purchase_order) if row.purchase_order else ("receipt", row.purchase_receipt) if row.purchase_receipt else None)
	alone = [r.name for r in receipts if None in of_receipt[r.name] or not of_receipt[r.name]]
	for links in of_bill.values():
		for link in filter(None, links):
			(orders if link[0] == "order" else alone).append(link[1])
	single = [b.name for b in bills if None in of_bill[b.name] or not of_bill[b.name]]

	lines = reader.orders(unique(orders)) + reader.requests([r.name for r in requests])
	lines += reader.receipts(unique(_without_order(alone, of_receipt))) + reader.bills(single)
	lines += _loose_quotes(reader, own, since)
	lines = [line for line in lines if line["current"] and not line.get("in_drafts")]
	lines.sort(key=lambda r: (-r["late"], str(r["due"] or "9999"), str(r["date"])))
	return {
		"lines": lines,
		"capped": capped,
		"most": MOST,
		"today": nowdate(),
		"prices": _price_changes(own),
		"may": {d: reader.may[d] for d in ("Material Request", "Purchase Order", "Purchase Receipt")},
	}


def _without_order(names, known):
	"""A receipt that a bill led to may belong to an order, and then the order already shows it."""
	names = unique(names)
	unknown = [n for n in names if n not in known]
	for row in read_rows("Purchase Receipt Item", "Purchase Receipt", unknown, ["purchase_order"]):
		known[row.parent].add(row.purchase_order or None)
	return [n for n in names if None in known[n]]


def _loose_quotes(reader, own, since):
	"""Questions and answers about prices that did not start from a material request."""
	asks = read_list("Request for Quotation", {**own, "docstatus": ["<", 2], "transaction_date": [">=", since]})
	from_request = {r.parent for r in read_rows("Request for Quotation Item", "Request for Quotation", [a.name for a in asks], ["material_request"]) if r.material_request}
	loose = [a.name for a in asks if a.name not in from_request]
	quotes = read_list("Supplier Quotation", {**own, "docstatus": ["<", 2], "transaction_date": [">=", since]}, ["status", "docstatus", "valid_till"])
	rows = by_key(read_rows("Supplier Quotation Item", "Supplier Quotation", [q.name for q in quotes], ["material_request", "request_for_quotation"]), "parent")
	answered = {r.request_for_quotation for q in quotes if q.status in ("Ordered", "Partially Ordered") for r in rows[q.name] if r.request_for_quotation}
	free = [q.name for q in quotes if (q.docstatus == 0 or (reader._valid(q) and q.status != "Partially Ordered"))
	        and not any(r.material_request or r.request_for_quotation for r in rows[q.name])]
	return reader.asks([n for n in loose if n not in answered]) + reader.quotes(free)


def _price_changes(own, limit=5):
	"""Items whose last two orders had different prices, each for one stock unit in the company's currency."""
	orders = read_list("Purchase Order", {**own, "docstatus": 1, "transaction_date": [">=", add_days(nowdate(), -PRICE_DAYS)]},
	               ["transaction_date"], order_by="transaction_date desc, creation desc", limit=500)
	place = {o.name: i for i, o in enumerate(orders)}
	rows = read_rows("Purchase Order Item", "Purchase Order", list(place), ["item_code", "item_name", "base_rate", "conversion_factor"])
	rows.sort(key=lambda r: place[r.parent])
	seen, out = {}, []
	for r in rows:
		price = flt(r.base_rate) / (flt(r.conversion_factor) or 1)
		if not r.item_code or not price:
			continue
		if r.item_code not in seen:
			seen[r.item_code] = (r, price)
		elif seen[r.item_code]:
			last, now = seen[r.item_code]
			if last.parent == r.parent:
				continue
			seen[r.item_code] = None
			change = (now - price) / price * 100
			if abs(change) >= 1:
				out.append({"item": r.item_code, "label": strip_html(last.item_name or r.item_code), "now": now, "before": price, "change": change, "order": last.parent})
	currency = own and frappe.get_cached_value("Company", own["company"], "default_currency")
	for row in out:
		row["currency"] = currency or frappe.db.get_default("currency")
	return sorted(out[:20], key=lambda r: -abs(r["change"]))[:limit]


# ---- the purchase a document belongs to


@frappe.whitelist()
def purchase(doctype: str, name: str):
	"""The lines this document is part of, for the top of its form."""
	if doctype not in DOCTYPES:
		raise frappe.PermissionError
	check_user(available)
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	if doc.docstatus == 2 or doc.get("is_return"):
		return []
	reader = Reader()
	if doctype == "Purchase Order":
		return reader.orders([name])
	if doctype == "Material Request":
		if doc.material_request_type != "Purchase":
			return []
		orders = unique(r.parent for r in read_rows("Purchase Order Item", "Purchase Order", None, material_request=name, docstatus=["<", 2]))
		left = [] if flt(doc.per_ordered) >= 99.99 and orders else [name]
		return [line for line in reader.requests(left) if not line["in_drafts"]] + reader.orders(orders)
	linked = lambda field: unique(i.get(field) for i in doc.items)
	if doctype == "Request for Quotation":
		return reader.requests(linked("material_request")) or reader.asks([name])
	if doctype == "Supplier Quotation":
		orders = unique(r.parent for r in read_rows("Purchase Order Item", "Purchase Order", None, supplier_quotation=name, docstatus=["<", 2]))
		return (reader.orders(orders) or reader.requests(linked("material_request"))
		        or reader.asks(linked("request_for_quotation")) or reader.quotes([name]))
	if doctype == "Purchase Receipt":
		return reader.orders(linked("purchase_order")) or reader.receipts([name])
	return reader.orders(linked("purchase_order")) or reader.receipts(linked("purchase_receipt")) or reader.bills([name])


@frappe.whitelist()
def facts(doctype: str, rows: str | list):
	"""What the person needs beside each item while they fill a form, so they do not have to look it up."""
	check_user(available)
	rows = frappe.parse_json(rows)[:200]
	if doctype == "Purchase Receipt":
		wanted = unique(r.get("purchase_order_item") for r in rows)
		if not wanted:
			return {}
		found = frappe.get_all("Purchase Order Item", filters={"name": ["in", wanted]}, fields=["name", "parent", "qty", "received_qty", "uom"], limit=0)
		readable = {o.name for o in read_list("Purchase Order", {"name": ["in", unique(r.parent for r in found)]}, limit=0)}
		return {r.name: {"ordered": flt(r.qty), "received": flt(r.received_qty), "uom": r.uom} for r in found if r.parent in readable}
	return _last_prices(unique(r.get("item_code") for r in rows))


def _last_prices(items):
	if not items:
		return {}
	company = company_of_user()
	orders = read_list("Purchase Order", {"docstatus": 1, **({"company": company} if company else {}), "name": ["in", unique(
		frappe.get_all("Purchase Order Item", filters={"item_code": ["in", items], "docstatus": 1}, pluck="parent", order_by="creation desc", limit=500)
	)]}, ["supplier_name", "supplier", "transaction_date"], order_by="transaction_date desc, creation desc", limit=500)
	place = {o.name: i for i, o in enumerate(orders)}
	rows = read_rows("Purchase Order Item", "Purchase Order", list(place), ["item_code", "base_rate", "conversion_factor"], item_code=["in", items])
	out = {}
	for r in sorted(rows, key=lambda r: place[r.parent]):
		if r.item_code not in out and flt(r.base_rate):
			order = orders[place[r.parent]]
			out[r.item_code] = {
				"price": flt(r.base_rate) / (flt(r.conversion_factor) or 1),
				"supplier": order.supplier_name or order.supplier,
				"date": order.transaction_date,
				"order": order.name,
			}
	return out


# ---- asking for prices, and choosing between them


@frappe.whitelist()
def ask_prices(source_name: str, target_doc: str | None = None):
	"""ERPNext's own request for quotation, with the suppliers who sold these items before already on it."""
	from erpnext.stock.doctype.material_request.material_request import make_request_for_quotation

	doc = make_request_for_quotation(source_name, target_doc)
	known = {s.supplier for s in doc.get("suppliers") or []}
	for supplier in _usual_suppliers([i.item_code for i in doc.items]):
		if supplier not in known:
			doc.append("suppliers", {"supplier": supplier, "supplier_name": frappe.get_cached_value("Supplier", supplier, "supplier_name")})
	return doc


def _usual_suppliers(items, most=4):
	items = unique(items)
	if not items or not can("Supplier"):
		return []
	parents = frappe.get_all("Purchase Order Item", filters={"item_code": ["in", items], "docstatus": 1}, pluck="parent", order_by="creation desc", limit=200)
	found = [o.supplier for o in read_list("Purchase Order", {"name": ["in", unique(parents)]}, ["supplier"], order_by="transaction_date desc")] if parents else []
	found += frappe.get_all("Item Supplier", filters={"parent": ["in", items], "parenttype": "Item"}, pluck="supplier")
	found = unique(found)[: most * 3]
	open_ones = {s.name for s in read_list("Supplier", {"name": ["in", found], "disabled": 0})} if found else set()
	return [s for s in found if s in open_ones][:most]


@frappe.whitelist()
def compare(source: str, name: str):
	"""The answers of the suppliers side by side: one row for each item that is still needed."""
	doctype, child, link = _question(source)
	check_user(available)
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	reader = Reader()
	asks, answered = reader._asked(source, [name])[name]
	if source == "request_for_quotation":
		asks = reader._asks([name])
	quotes = [q for q in answered if q.docstatus == 1 and reader._valid(q)]
	quotes = {q.name: q for q in quotes}
	details = {q.name: q for q in read_list("Supplier Quotation", {"name": ["in", list(quotes)]}, ["currency", "conversion_rate", "valid_till", "transaction_date"], limit=0)} if quotes else {}
	answers = by_key(read_rows("Supplier Quotation Item", "Supplier Quotation", list(quotes),
	                    ["item_code", "qty", "uom", "conversion_factor", "base_rate", "base_net_rate", "lead_time_days", "expected_delivery_date", link]), link)
	rows = []
	drafted = drafted_quantities("Purchase Order Item", "Purchase Order", "material_request_item", [i.name for i in doc.items]) if source == "material_request" else {}
	of_answer = drafted_quantities("Purchase Order Item", "Purchase Order", "supplier_quotation_item", [a.name for rows_ in answers.values() for a in rows_]) if not drafted else {}
	for item in doc.items:
		on_draft = drafted.get(item.name) or sum(of_answer.get(a.name, 0) for a in answers.get(item.name, []))
		left = flt(item.stock_qty or item.qty) - flt(item.get("ordered_qty")) - on_draft
		offers = {}
		for a in answers.get(item.name, []):
			price = (flt(a.base_net_rate) or flt(a.base_rate)) / (flt(a.conversion_factor) or 1)
			if price and (a.parent not in offers or price < offers[a.parent]["price"]):
				days = date_diff(a.expected_delivery_date, details[a.parent].transaction_date) if a.expected_delivery_date else cint(a.lead_time_days)
				offers[a.parent] = {"row": a.name, "price": price, "days": max(days or 0, 0)}
		if left > 0:
			rows.append({"name": item.name, "label": strip_html(item.item_name or item.item_code), "qty": left, "uom": item.get("stock_uom") or item.uom, "offers": offers})
	company = doc.company
	return {
		"rows": rows,
		"quotes": [{"name": q.name, "supplier": q.supplier_name or q.supplier, "valid_till": details[q.name].valid_till} for q in quotes.values() if q.name in details],
		"currency": frappe.get_cached_value("Company", company, "default_currency"),
		"waiting": _price_action([a for a in asks if a.docstatus == 1], {q.supplier for q in answered}) if reader.may["Supplier Quotation"] else None,
		"may_order": reader.may["Purchase Order"],
		"doctype": doctype,
	}


def _question(source):
	found = {
		"material_request": ("Material Request", "Material Request Item", "material_request_item"),
		"request_for_quotation": ("Request for Quotation", "Request for Quotation Item", "request_for_quotation_item"),
	}.get(source)
	if not found:
		raise frappe.PermissionError
	return found


@frappe.whitelist(methods=["POST"])
def order_choice(picks: str | dict):
	"""Drafts one purchase order for each supplier. `picks` is {quotation: [its item rows]}.

	ERPNext's own mapper writes the order, with the permissions of the user, and nothing is submitted.
	"""
	from erpnext.buying.doctype.supplier_quotation.supplier_quotation import make_purchase_order

	frappe.has_permission("Purchase Order", "create", throw=True)
	picks = frappe.parse_json(picks)
	if not picks or len(picks) > 20:
		frappe.throw(_("Choose a price first.", context="Mhtheme"))
	made = []
	for quotation, rows in picks.items():
		frappe.get_doc("Supplier Quotation", quotation).check_permission("read")
		if not rows:
			continue
		order = make_purchase_order(quotation, args={"filtered_children": rows})
		needed = [i.schedule_date for i in order.items if i.schedule_date] or [order.schedule_date]
		day = max(getdate(max(map(str, filter(None, needed)), default=nowdate())), getdate(nowdate()))
		order.schedule_date = order.schedule_date or day
		for item in order.items:
			item.schedule_date = item.schedule_date or day
		order.insert()
		made.append(order.name)
	return made


@frappe.whitelist()
def reports():
	"""The buying reports this user may open."""
	check_user(available)
	return permitted_reports(REPORTS)
