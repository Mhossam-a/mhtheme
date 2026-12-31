"""A second look at a draft before it is submitted: an invoice that is there already, a price far from the last one,
a tax that is missing. It only reads and it only tells. Whether the document may be submitted is for ERPNext and for
the person, and nothing here changes either. Where ERPNext refuses something by itself, it still does."""

import re

import frappe
from frappe.utils import add_days, cint, date_diff, flt, getdate, nowdate

from mhtheme.lines import can, on_shelf, read_list
from mhtheme.prices import DATES, SIDES, _sees_rates, last_prices

SELL = ("Quotation", "Sales Order", "Sales Invoice")
BUY = ("Purchase Order", "Purchase Invoice")
KINDS = (*SELL, *BUY, "Delivery Note", "Purchase Receipt", "Journal Entry", "Payment Entry", "Stock Entry", "Expense Claim")
# The number that the other side wrote on its own paper.
NUMBERS = {"Purchase Invoice": "bill_no", "Purchase Receipt": "supplier_delivery_note"}
# So many days apart, the same thing twice may be a mistake. What comes again and again is a habit, and nobody is told.
NEAR = 7
HABIT = 3
OLD = 31
ITEMS = 200


def available(settings):
	return cint(settings.enabled) and cint(settings.check_before_submit)


@frappe.whitelist()
def look(doctype: str, name: str):
	from mhtheme.theme import get_settings

	settings = get_settings()
	if doctype not in KINDS or not available(settings):
		return {"notes": []}
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	if doc.docstatus != 0:
		return {"notes": []}
	return {"notes": notes_of(doc, flt(settings.price_gap))}


def notes_of(doc, gap=20):
	"""The most serious first. One that fails says nothing: a hint must never stand between a person and the work."""
	doc._mh_gap = gap
	out = []
	for part in (same_number, twin, claimed_before, tax, prices, no_price, twice_inside, shelf, date, owes, unlinked, number_missing, remark, receipt):
		try:
			note = part(doc)
		except frappe.PermissionError:
			note = None
		except Exception:
			note = None
			frappe.log_error(f"Mhtheme: the look before submitting ({part.__name__})", reference_doctype=doc.doctype, reference_name=doc.name)
		if note:
			out.append({"kind": part.__name__, **note})
	frappe.clear_messages()
	return out


# ---- what a document is


def _date(doc):
	return doc.get(DATES.get(doc.doctype) or "posting_date") or doc.get("transaction_date")


def _party_field(doc):
	if doc.doctype == "Quotation":
		return "party_name"
	return next((f for f in ("customer", "supplier", "party", "employee") if doc.meta.has_field(f)), None)


def _odd(doc):
	"""A return goes the other way, and an opening entry brings in what is old. Neither compares with the rest."""
	return cint(doc.get("is_return")) or cint(doc.get("is_debit_note")) or doc.get("is_opening") == "Yes"


def _others(doc, filters, fields, **more):
	names = [n for n in (doc.name, doc.get("amended_from")) if n]
	return read_list(doc.doctype, {"company": doc.company, "docstatus": ["<", 2], "name": ["not in", names], **filters}, ["docstatus", *fields], **more)


def _shown(doc, rows, date, total=None):
	return [{"doctype": doc.doctype, "name": r.name, "date": r.get(date), "draft": r.docstatus == 0, **({"total": r.get(total)} if total else {})} for r in rows[:HABIT]]


def _around(doc):
	day = _date(doc)
	return ["between", [add_days(day, -NEAR), add_days(day, NEAR)]]


# ---- there already


def plain(number):
	"""INV-0012, inv 12 and INV/12 are the same paper."""
	return "".join(str(int(p)) if p.isdecimal() else p for p in re.findall(r"\d+|[^\W\d_]+", str(number or "").lower()))


def same_number(doc):
	field = NUMBERS.get(doc.doctype)
	mine = field and plain(doc.get(field))
	if not mine or _odd(doc):
		return None
	rows = _others(doc, {"supplier": doc.supplier, "is_return": 0, field: ["is", "set"]}, [field, "posting_date", "base_grand_total"], order_by="posting_date desc, creation desc")
	same = [r for r in rows if plain(r.get(field)) == mine]
	return {"number": doc.get(field), "docs": _shown(doc, same, "posting_date", "base_grand_total"), "count": len(same)} if same else None


def _goods(rows):
	return sorted((r.item_code or r.item_name or "", flt(r.qty, 3), flt(r.rate, 2)) for r in rows)


def _sides(rows):
	return sorted((r.account, r.party or "", flt(r.debit, 2), flt(r.credit, 2)) for r in rows)


def twin(doc):
	"""The same thing written twice within a few days."""
	if _odd(doc):
		return None
	if doc.doctype in (*SELL, *BUY):
		party, date, total, number = _party_field(doc), DATES.get(doc.doctype, "transaction_date"), "grand_total", NUMBERS.get(doc.doctype)
		filters = {party: doc.get(party), "currency": doc.currency}
		alike = lambda r: _goods(frappe.get_all(f"{doc.doctype} Item", filters={"parent": r.name, "parenttype": doc.doctype}, fields=["item_code", "item_name", "qty", "rate"], limit=0)) == _goods(doc.items)
	elif doc.doctype == "Payment Entry":
		party, date, total, number = "party", "posting_date", "paid_amount", "reference_no"
		filters, alike = {"payment_type": doc.payment_type, "party_type": doc.party_type, "party": doc.party, "paid_from": doc.paid_from, "paid_to": doc.paid_to}, lambda r: True
	elif doc.doctype == "Journal Entry":
		party, date, total, number = None, "posting_date", "total_debit", "cheque_no"
		filters = {"voucher_type": doc.voucher_type}
		alike = lambda r: _sides(frappe.get_all("Journal Entry Account", filters={"parent": r.name}, fields=["account", "party", "debit", "credit"], limit=0)) == _sides(doc.accounts)
	else:
		return None
	if (party and not doc.get(party)) or not flt(doc.get(total)) or not _date(doc):
		return None
	flags = {f: 0 for f in ("is_return", "is_debit_note") if doc.meta.has_field(f)}
	near = _others(doc, {**filters, **flags, date: _around(doc)}, [date, f"{total} as total", *([number] if number else [])], order_by=f"{date} desc, creation desc")
	near = [r for r in near if abs(flt(r.total) - flt(doc.get(total))) < 0.01]
	# Two papers with two numbers are two papers. One with the same number is told already.
	if number and doc.get(number):
		near = [r for r in near if not r.get(number) or (doc.doctype not in NUMBERS and plain(r.get(number)) == plain(doc.get(number)))]
	if len(near) >= HABIT:
		return None
	near = [r for r in near if alike(r)]
	return {"docs": _shown(doc, near, date), "count": len(near)} if near else None


def claimed_before(doc):
	if doc.doctype != "Expense Claim" or not doc.employee:
		return None
	mine = {(str(getdate(r.expense_date)), r.expense_type, flt(r.amount, 2)) for r in doc.expenses if r.expense_date}
	claims = {c.name: c for c in _others(doc, {"employee": doc.employee, "approval_status": ["!=", "Rejected"]}, ["posting_date"], order_by="posting_date desc")}
	if not mine or not claims:
		return None
	rows = frappe.get_all("Expense Claim Detail", filters={"parent": ["in", list(claims)], "expense_date": ["in", [m[0] for m in mine]]}, fields=["parent", "expense_date", "expense_type", "amount"], limit=0)
	same = [claims[n] for n in dict.fromkeys(r.parent for r in rows if (str(getdate(r.expense_date)), r.expense_type, flt(r.amount, 2)) in mine)]
	return {"docs": _shown(doc, same, "posting_date"), "count": len(same)} if same else None


def twice_inside(doc):
	"""One line that was entered twice. Lines that come from two lines of an order are two lines."""
	if doc.doctype not in (*SELL, *BUY, "Delivery Note", "Purchase Receipt") or _odd(doc):
		return None
	leave = {"name", "idx", "creation", "modified", "owner", "modified_by", "parent", "parentfield", "parenttype", "doctype", "docstatus"}
	fields = [f.fieldname for f in frappe.get_meta(f"{doc.doctype} Item").fields if f.fieldname not in leave and f.fieldtype in ("Link", "Data", "Float", "Date", "Small Text", "Text", "Check", "Dynamic Link") and not f.fieldname.startswith(("actual_", "projected_", "company_total", "price_list", "margin_"))]
	seen, out = {}, []
	for r in doc.items:
		if not r.item_code:
			continue
		key = (flt(r.rate, 4), *(str(r.get(f) or "") for f in fields))
		if key in seen:
			out.append({"item": r.item_name or r.item_code, "lines": [seen[key], r.idx], "row": r.name})
		else:
			seen[key] = r.idx
	return {"rows": out[:HABIT], "count": len(out)} if out else None


# ---- money


def prices(doc):
	"""Below what the item was last bought for, or far from what was last charged. Costs only for who may read them."""
	way = "sell" if doc.doctype in SELL else "buy" if doc.doctype in BUY else None
	if not way or _odd(doc):
		return None
	rows = [r for r in doc.items if r.item_code and flt(r.rate) and not cint(r.get("is_free_item"))]
	items = list(dict.fromkeys(r.item_code for r in rows))[:ITEMS]
	if not items:
		return None
	own = {SIDES[way]["invoice"], SIDES[way]["order"]}
	party = doc.get(_party_field(doc)) if way == "sell" and not (doc.doctype == "Quotation" and doc.quotation_to != "Customer") else None
	last = last_prices(way, items, party, doc.company) if any(can(d) for d in own) else {}
	if party and (rest := [i for i in items if i not in last]):
		last.update(last_prices(way, rest, None, doc.company))
	cost = last_prices("buy", items, None, doc.company) if way == "sell" and _sees_rates("Purchase Invoice Item", "Purchase Invoice") else {}
	out, seen = [], set()
	for r in rows:
		factor = flt(r.conversion_factor) or 1
		now, base = flt(r.rate) / factor, flt(r.base_rate) / factor
		paid, was = cost.get(r.item_code), last.get(r.item_code)
		if paid and base < paid["price"] * 0.995:
			found = {"below": True, **_beside(r, paid, base, now, doc, factor)}
		elif was and doc._mh_gap > 0:
			before, here = (was["own"], now) if was["currency"] == doc.currency else (was["price"], base)
			change = (here - before) / before * 100 if before else 0
			if abs(change) < doc._mh_gap:
				continue
			found = {"change": round(change), **_beside(r, was, base, now, doc, factor)}
		else:
			continue
		if (r.item_code, r.rate) not in seen:
			seen.add((r.item_code, r.rate))
			out.append(found)
	out.sort(key=lambda f: (not f.get("below"), -abs(f.get("change") or 0)))
	return {"rows": out[:HABIT], "count": len(out)} if out else None


def _beside(row, was, base, now, doc, factor):
	"""Both prices in the unit of the line, and in one currency."""
	same = was["currency"] == doc.currency
	return {
		"item": row.item_name or row.item_code, "line": row.idx, "row": row.name,
		"now": (now if same else base) * factor, "was": (was["own"] if same else was["price"]) * factor,
		"currency": doc.currency if same else frappe.get_cached_value("Company", doc.company, "default_currency"),
		"date": was["date"], "doctype": was["doctype"], "name": was["name"],
	}


def no_price(doc):
	if doc.doctype not in (*SELL, *BUY) or _odd(doc):
		return None
	rows = [r for r in doc.items if not flt(r.rate) and not cint(r.get("is_free_item"))]
	return {"rows": [{"item": r.item_name or r.item_code, "line": r.idx, "row": r.name} for r in rows[:HABIT]], "count": len(rows)} if rows else None


def tax(doc):
	"""No tax, although the last invoice of this party had it, or all the last ones of the company where the party is new."""
	if doc.doctype not in ("Sales Invoice", "Purchase Invoice") or _odd(doc) or flt(doc.total_taxes_and_charges) or not flt(doc.grand_total):
		return None
	party = _party_field(doc)
	usual = {"docstatus": 1, "is_return": 0, "is_opening": "No"}
	last = _others(doc, {**usual, party: doc.get(party)}, ["total_taxes_and_charges"], order_by="posting_date desc, creation desc", limit=1)
	if last:
		return {"party": True} if flt(last[0].total_taxes_and_charges) else None
	last = _others(doc, usual, ["total_taxes_and_charges"], order_by="posting_date desc, creation desc", limit=10)
	return {"party": False} if len(last) >= 5 and all(flt(r.total_taxes_and_charges) for r in last) else None


def owes(doc):
	if doc.doctype not in ("Sales Order", "Delivery Note", "Sales Invoice") or _odd(doc) or cint(doc.get("is_pos")):
		return None
	rows = read_list("Sales Invoice", {"company": doc.company, "customer": doc.customer, "docstatus": 1, "outstanding_amount": [">", 0], "due_date": ["<", nowdate()]},
	                 ["outstanding_amount", "conversion_rate", "party_account_currency", "due_date"], order_by="due_date asc")
	if not rows:
		return None
	own = frappe.get_cached_value("Company", doc.company, "default_currency")
	total = sum(flt(r.outstanding_amount) * (1 if r.party_account_currency == own else flt(r.conversion_rate) or 1) for r in rows)
	return {"total": total, "currency": own, "count": len(rows), "days": date_diff(nowdate(), rows[0].due_date), "party": doc.customer, "who": doc.get("customer_name") or doc.customer}


def unlinked(doc):
	"""Money that is on no invoice, while there are open ones."""
	invoice = {"Customer": "Sales Invoice", "Supplier": "Purchase Invoice"}.get(doc.get("party_type")) if doc.doctype == "Payment Entry" else None
	if not invoice or not flt(doc.unallocated_amount):
		return None
	field = doc.party_type.lower()
	open_ones = read_list(invoice, {"company": doc.company, field: doc.party, "docstatus": 1, "outstanding_amount": [">", 0]}, [])
	currency = doc.paid_from_account_currency if doc.payment_type == "Receive" else doc.paid_to_account_currency
	return {"total": flt(doc.unallocated_amount), "currency": currency, "count": len(open_ones)} if open_ones else None


# ---- the rest


def shelf(doc):
	if _odd(doc):
		return None
	if doc.doctype == "Delivery Note" or (doc.doctype == "Sales Invoice" and cint(doc.update_stock)):
		rows = [(r, r.warehouse, flt(r.stock_qty)) for r in doc.items]
	elif doc.doctype == "Stock Entry":
		rows = [(r, r.s_warehouse, flt(r.transfer_qty)) for r in doc.items]
	else:
		return None
	places, wanted, first = on_shelf([(r.item_code, w) for r, w, q in rows], always=True), {}, {}
	for r, warehouse, qty in rows:
		key = (r.item_code, warehouse)
		wanted[key] = wanted.get(key, 0) + qty
		first.setdefault(key, r)
	short = [k for k in wanted if k in places and wanted[k] > places[k] + 0.0001]
	below = cint(frappe.db.get_single_value("Stock Settings", "allow_negative_stock"))
	out = [{"item": first[k].item_name or k[0], "line": first[k].idx, "row": first[k].name, "there": places[k], "wanted": wanted[k], "warehouse": frappe.get_cached_value("Warehouse", k[1], "warehouse_name")} for k in short[:HABIT]]
	return {"rows": out, "count": len(short), "allowed": bool(below)} if short else None


def date(doc):
	day = _date(doc)
	if not day or doc.get("is_opening") == "Yes":
		return None
	away = date_diff(nowdate(), day)
	return {"date": day, "days": away} if away < 0 or away > OLD else None


def number_missing(doc):
	"""Only where the last invoice of this supplier had one, so it is not asked of those who never use it."""
	if doc.doctype != "Purchase Invoice" or doc.bill_no or _odd(doc):
		return None
	last = _others(doc, {"supplier": doc.supplier, "docstatus": 1, "is_return": 0}, ["bill_no"], order_by="posting_date desc, creation desc", limit=1)
	return {"last": last[0].bill_no} if last and last[0].bill_no else None


def remark(doc):
	return {"field": "user_remark"} if doc.doctype == "Journal Entry" and not (doc.user_remark or doc.cheque_no) and not _odd(doc) else None


def receipt(doc):
	if doc.doctype != "Expense Claim":
		return None
	return None if frappe.db.exists("File", {"attached_to_doctype": doc.doctype, "attached_to_name": doc.name}) else {"field": "expenses"}
