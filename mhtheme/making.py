"""Production as the workshop asks about it: can we start, what is missing, what is being done now, and
which orders of customers nobody is making yet.

A work order is one line of four steps. The buttons open ERPNext's own drafts. Only the workshop page
records something right away: the start, the pause and the end of a job, through the job card itself.
"""

from collections import defaultdict

import frappe
from frappe import _
from frappe.utils import cint, flt, getdate, now_datetime, nowdate, strip_html, time_diff_in_seconds

from mhtheme.lines import (
	MOST, act_make, act_open, approval_of, by_key, can, check_approval, check_user, company_of_user, confirm, make_line, make_step, permitted_reports, read_list, read_rows,
	step_done, step_later, step_now, step_skip,
)

STEPS = ["plan", "materials", "work", "output"]
FINISHED = ("Completed", "Closed", "Cancelled")
# Below this, a quantity is a rounding error.
LEAST = 0.0001
# Jobs on the workshop page. More than that is found by name.
CARDS = 200

FIELDS = [
	"production_item", "item_name", "bom_no", "status", "docstatus", "company", "qty", "stock_uom", "material_transferred_for_manufacturing", "produced_qty",
	"process_loss_qty", "skip_transfer", "transfer_material_against", "track_semi_finished_goods", "sales_order", "project", "source_warehouse", "wip_warehouse",
	"fg_warehouse", "planned_start_date", "planned_end_date", "expected_delivery_date", "creation", "modified",
]

REPORTS = [
	"Work Order Summary", "Production Planning Report", "BOM Stock Analysis", "Work Order Stock Report", "Job Card Summary", "Downtime Analysis",
	"BOM Operations Time", "Work Order Consumed Materials", "BOM Variance Report", "Process Loss Report", "Production Analytics", "Quality Inspection Summary", "BOM Explorer",
]


def available():
	"""Whether this user has any part in production. Others may read work orders without working on them."""
	return can("Work Order") and (can("Work Order", "create") or can("Job Card", "write"))


# ---- the work orders


class Reader:
	"""Everything the lines need, read once. Materials are given out in the order the work starts, so two
	orders are not both told that the last ten screws are theirs."""

	def __init__(self, orders):
		self.orders = orders
		names = [o.name for o in orders]
		self.items = by_key(read_rows("Work Order Item", "Work Order", names,
		                              ["item_code", "item_name", "required_qty", "transferred_qty", "consumed_qty", "returned_qty", "source_warehouse", "stock_uom"]), "parent")
		self.operations = by_key(read_rows("Work Order Operation", "Work Order", names, ["operation", "status", "completed_qty", "process_loss_qty", "workstation"]), "parent")
		self.drafts = {}
		for d in read_list("Stock Entry", {"work_order": ["in", names], "docstatus": 0}, ["work_order", "purpose"], limit=0) if names else []:
			self.drafts[(d.work_order, d.purpose)] = d.name
		self.sales = {s.name: s.customer_name for s in read_list("Sales Order", {"name": ["in", [o.sales_order for o in orders if o.sales_order] or [""]]}, ["customer_name"], limit=0)}
		self.cards = {c.work_order for c in read_list("Job Card", {"work_order": ["in", names], "docstatus": ["<", 2]}, ["work_order"], limit=0)} if names else set()
		self.may = {d: can(d, "create") for d in ("Stock Entry", "Material Request")}
		self.lacks = self._share_out()

	def _share_out(self):
		"""For each order, the materials it still needs and does not get. None when nobody may tell this user."""
		if not can("Bin"):
			return None
		stock = _stock({r.item_code for rows in self.items.values() for r in rows}, {o.company for o in self.orders})
		out = {}
		for o in sorted(self.orders, key=lambda o: (o.docstatus == 0, str(o.planned_start_date or ""), str(o.creation))):
			away = {o.wip_warehouse, o.fg_warehouse}
			out[o.name] = []
			for r in self.items.get(o.name, []):
				need = _left(o, r)
				places = stock.get((o.company, r.item_code))
				# An item that is not kept in stock has no place, and cannot be missing.
				if need <= LEAST or places is None:
					continue
				took = 0
				for place in [r.source_warehouse] if r.source_warehouse else [p for p in places if p not in away]:
					take = min(max(places.get(place, 0), 0), need - took)
					places[place] = places.get(place, 0) - take
					took += take
				if need - took > LEAST:
					out[o.name].append({"item": r.item_code, "name": r.item_name or r.item_code, "uom": r.stock_uom, "need": need, "missing": need - took, "warehouse": r.source_warehouse or o.source_warehouse})
		return out

	def shelf(self, order):
		"""Whether the materials are there, and how many of them are not. Nothing when there is nothing to say."""
		if self.lacks is None:
			return {}
		waiting = [r for r in self.items.get(order.name, []) if _left(order, r) > LEAST]
		lacks = self.lacks[order.name]
		if not waiting:
			return {}
		return {"stock": "some", "lacks": len(lacks)} if lacks else {"stock": "all"}

	def line(self, o):
		due = o.expected_delivery_date or (getdate(o.planned_end_date) if o.planned_end_date else None)
		rows = self.items.get(o.name, [])
		steps = self.steps(o, due)
		line = make_line("make", STEPS, "Work Order", o.name, o.item_name or o.production_item, rows, steps, 0, None, o.planned_start_date and getdate(o.planned_start_date))
		customer = self.sales.get(o.sales_order)
		line.update({
			"items": [strip_html(customer)] if customer else [],
			"count": 1 if customer else 0,
			"qty": flt(o.qty),
			"uom": o.stock_uom,
			"project": o.project,
		})
		return line

	def steps(self, o, due):
		today = nowdate()
		if o.docstatus == 0:
			may = frappe.has_permission("Work Order", "write")
			first = step_now("draft", act_open("Work Order", o.name) if may else None, due, today, ("Work Order", [o.name]))
			first.update(self.shelf(o))
			return {"plan": first, "materials": step_later(), "work": step_later(), "output": step_later()}

		steps = {"plan": step_done(date=getdate(o.planned_start_date) if o.planned_start_date else None, docs=("Work Order", [o.name]))}
		if o.status in FINISHED:
			ended = getdate(o.modified) if o.status != "Completed" else None
			return {**steps, "materials": step_done(), "work": step_done() if self.operations.get(o.name) else step_skip(), "output": step_done(date=ended)}
		if o.status == "Stopped":
			held = make_step("now", "hold", ("Work Order", [o.name]), action=act_open("Work Order", o.name, "look_order"), due=due, late=0)
			return {**steps, "materials": held, "work": step_later(), "output": step_later()}

		made, lost = flt(o.produced_qty), flt(o.process_loss_qty)
		moved = self._moved(o)
		steps["materials"] = self._materials(o, moved, due, today)
		operations = self.operations.get(o.name, [])
		worked = min((flt(r.completed_qty) + flt(r.process_loss_qty) for r in operations), default=moved)
		steps["work"] = self._work(o, operations, moved, due, today)
		ready = min(moved, worked) - made - lost
		draft = self.drafts.get((o.name, "Manufacture"))
		part = {"part": {"done": made, "of": flt(o.qty)}} if made else {}
		if draft:
			steps["output"] = {**step_now("draft", act_open("Stock Entry", draft, "finish"), due, today, ("Stock Entry", [draft])), **part}
		elif ready > LEAST and not o.track_semi_finished_goods:
			action = {**act_make("finish_made", "", o.name), "purpose": "Manufacture", "qty": ready} if self.may["Stock Entry"] else None
			steps["output"] = {**step_now(None, action, due, today), **part}
			if o.skip_transfer:
				steps["output"].update(self.shelf(o))
		else:
			steps["output"] = {**step_later(), **part}
		return steps

	def _moved(self, o):
		"""How many finished units the materials in the workshop are enough for."""
		if o.track_semi_finished_goods or o.skip_transfer or o.transfer_material_against == "Job Card":
			return flt(o.qty)
		rows = [r for r in self.items.get(o.name, []) if flt(r.required_qty) > 0]
		if rows and all(flt(r.transferred_qty) - flt(r.returned_qty) >= flt(r.required_qty) - LEAST for r in rows):
			return flt(o.qty)
		return min(flt(o.material_transferred_for_manufacturing), flt(o.qty))

	def _materials(self, o, moved, due, today):
		if o.skip_transfer:
			return step_skip()
		if o.track_semi_finished_goods or o.transfer_material_against == "Job Card":
			return make_step("skip", "with_jobs")
		if moved >= flt(o.qty) - LEAST:
			return step_done(docs=("Work Order", [o.name]))
		draft = self.drafts.get((o.name, "Material Transfer for Manufacture"))
		if draft:
			return step_now("draft", act_open("Stock Entry", draft, "finish"), due, today, ("Stock Entry", [draft]))
		action = {**act_make("start_making", "", o.name), "purpose": "Material Transfer for Manufacture", "qty": flt(o.qty) - moved} if self.may["Stock Entry"] else None
		step = {**step_now(None, action, due, today), **self.shelf(o)}
		if moved:
			step["part"] = {"done": moved, "of": flt(o.qty)}
		return step

	def _work(self, o, operations, moved, due, today):
		if not operations:
			return step_skip()
		done = [r for r in operations if flt(r.completed_qty) + flt(r.process_loss_qty) >= flt(o.qty) - LEAST]
		if len(done) == len(operations):
			return step_done()
		if moved <= LEAST:
			return step_later()
		at = next(r for r in operations if r not in done)
		action = act_open("Work Order", o.name, "jobs") if o.name in self.cards else None
		return {**step_now(None, action, due, today), "part": {"done": len(done), "of": len(operations)}, "at": at.operation}


def _left(o, r):
	"""How much of a material the order still has to take."""
	used = flt(r.consumed_qty) if o.skip_transfer else flt(r.transferred_qty) - flt(r.returned_qty)
	return max(flt(r.required_qty) - used, 0)


def _stock(items, companies):
	"""What each company has of these items, in each warehouse. Items that are not kept in stock are left out."""
	kept = frappe.get_all("Item", filters={"name": ["in", list(items) or [""]], "is_stock_item": 1}, pluck="name", limit=0)
	out = {(c, i): {} for c in companies for i in kept}
	of = {w.name: w.company for w in frappe.get_all("Warehouse", filters={"company": ["in", list(companies) or [""]], "is_group": 0}, fields=["name", "company"], limit=0)}
	for b in frappe.get_all("Bin", filters={"item_code": ["in", kept or [""]], "warehouse": ["in", list(of) or [""]]}, fields=["item_code", "warehouse", "actual_qty"], limit=0):
		out[(of[b.warehouse], b.item_code)][b.warehouse] = flt(b.actual_qty)
	return out


def _open_orders(own):
	return read_list("Work Order", {**own, "docstatus": ["<", 2], "status": ["not in", FINISHED]}, FIELDS, order_by="planned_start_date asc, creation asc")


@frappe.whitelist()
def board():
	"""Every work order that is not finished, what is missing for them, and what customers wait for."""
	check_user(available)
	company = company_of_user()
	own = {"company": company} if company else {}
	orders = _open_orders(own)
	reader = Reader(orders)
	lines = [reader.line(o) for o in orders]
	lines.sort(key=lambda r: (-r["late"], str(r["due"] or "9999"), str(r["date"] or "")))
	return {
		"lines": lines,
		"capped": len(orders) >= MOST,
		"most": MOST,
		"missing": _missing(reader, company),
		"wanted": _wanted(orders, company),
		"boms": bool(read_list("BOM", {**own, "docstatus": 1, "is_active": 1}, limit=1)),
		"may": {d: can(d, "create") for d in ("Work Order", "BOM", "Material Request")},
	}


@frappe.whitelist()
def lines(doctype: str, name: str):
	"""The steps of one document, for the top of its form."""
	check_user(available)
	if doctype == "Job Card":
		frappe.has_permission("Job Card", "read", doc=name, throw=True)
		name = frappe.db.get_value("Job Card", name, "work_order")
	elif doctype != "Work Order":
		return []
	order = read_list("Work Order", {"name": name}, FIELDS, limit=1)
	if not order:
		return []
	# The materials are shared with the other open orders, so this one is read among them.
	others = [o for o in _open_orders({"company": order[0].company}) if o.name != name]
	return [Reader([order[0], *others]).line(order[0])]


def _missing(reader, company):
	"""Materials to get, for all orders together, less what is already on its way."""
	if reader.lacks is None:
		return []
	drafts = {o.name for o in reader.orders if o.docstatus == 0}
	out = {}
	for order in reader.orders:
		for x in reader.lacks[order.name]:
			row = out.setdefault(x["item"], {"item": x["item"], "name": strip_html(x["name"]), "uom": x["uom"], "missing": 0, "warehouse": x["warehouse"], "orders": [], "sure": False})
			row["missing"] += x["missing"]
			row["orders"].append(order.name)
			row["sure"] = row["sure"] or order.name not in drafts
	if not out:
		return []
	warehouses = frappe.get_all("Warehouse", filters={"company": company, "is_group": 0} if company else {"is_group": 0}, pluck="name", limit=0)
	coming = defaultdict(float)
	for b in frappe.get_all("Bin", filters={"item_code": ["in", list(out)], "warehouse": ["in", warehouses or [""]]}, fields=["item_code", "ordered_qty", "indented_qty", "planned_qty"], limit=0):
		coming[b.item_code] += flt(b.ordered_qty) + flt(b.indented_qty) + flt(b.planned_qty)
	made = _boms(list(out), company)
	for row in out.values():
		row["coming"] = coming[row["item"]]
		row["ask"] = max(row["missing"] - row["coming"], 0)
		row["made"] = row["item"] in made
	return sorted(out.values(), key=lambda r: (r["ask"] <= LEAST, not r["sure"], -len(r["orders"]), r["name"]))


def _boms(items, company):
	"""The default bill of materials of the items that are made here."""
	rows = read_list("BOM", {"item": ["in", items or [""]], "docstatus": 1, "is_active": 1, "is_default": 1, **({"company": company} if company else {})}, ["item"], limit=0)
	return {r.item: r.name for r in rows}


def _wanted(orders, company):
	"""Items that customers ordered and we make: ordered, less what is on the shelf and what is being made."""
	if not can("Sales Order") or not can("BOM") or not can("Bin"):
		return []
	filters = {"docstatus": 1, "status": ["not in", ["Closed", "On Hold", "Completed"]], "per_delivered": ["<", 99.99], **({"company": company} if company else {})}
	sales = {s.name: s for s in read_list("Sales Order", filters, ["customer_name", "delivery_date"], order_by="delivery_date asc")}
	rows = read_rows("Sales Order Item", "Sales Order", list(sales), ["item_code", "item_name", "stock_qty", "delivered_qty", "conversion_factor", "delivery_date", "stock_uom"])
	boms = _boms(list({r.item_code for r in rows}), company)
	out = {}
	for r in rows:
		left = flt(r.stock_qty) - flt(r.delivered_qty) * (flt(r.conversion_factor) or 1)
		if r.item_code not in boms or left <= LEAST:
			continue
		row = out.setdefault(r.item_code, {"item": r.item_code, "name": strip_html(r.item_name or r.item_code), "uom": r.stock_uom, "ordered": 0, "sales": [], "due": None})
		row["ordered"] += left
		row["sales"] = list(dict.fromkeys([*row["sales"], r.parent]))
		row["due"] = min(filter(None, (row["due"], r.delivery_date)), default=None)
	stock = _stock(set(out), {company or c for c in {o.company for o in orders} or {company}}) if company else {}
	being = defaultdict(float)
	for o in orders:
		being[o.production_item] += max(flt(o.qty) - flt(o.produced_qty) - flt(o.process_loss_qty), 0)
	for item, row in out.items():
		row["have"] = sum(max(q, 0) for q in stock.get((company, item), {}).values())
		row["making"] = being[item]
		row["make"] = row["ordered"] - row["have"] - row["making"]
		row["who"] = strip_html(sales[row["sales"][0]].customer_name or "") if len(row["sales"]) == 1 else ""
	return sorted((r for r in out.values() if r["make"] > LEAST), key=lambda r: str(r["due"] or "9999"))


# ---- drafts


@frappe.whitelist()
def order_draft(item: str, qty: float = 0, sales_order: str | None = None):
	"""A work order for this item, with its own bill of materials. ERPNext fills in the rest."""
	from erpnext.manufacturing.doctype.work_order.work_order import get_default_warehouse, make_work_order

	check_user(available)
	frappe.has_permission("Work Order", "create", throw=True)
	company = company_of_user()
	bom = _boms([item], company).get(item)
	if not bom:
		frappe.throw(_("This item has no bill of materials yet.", context="Mhtheme"))
	doc = make_work_order(bom, item, flt(qty), company=company, use_multi_level_bom=0)
	for field, value in (get_default_warehouse(company) or {}).items():
		if value and doc.meta.has_field(field) and not doc.get(field):
			doc.set(field, value)
	if sales_order and frappe.has_permission("Sales Order", "read", doc=sales_order):
		doc.sales_order = sales_order
	return doc.as_dict()


@frappe.whitelist()
def stock_draft(work_order: str, purpose: str, qty: float):
	"""The movement of materials to the workshop, or of what was made out of it."""
	from erpnext.manufacturing.doctype.work_order.work_order import make_stock_entry

	check_user(available)
	frappe.has_permission("Stock Entry", "create", throw=True)
	return make_stock_entry(work_order, purpose, flt(qty))


@frappe.whitelist()
def missing_draft():
	"""One request for everything that is missing and has to be bought."""
	check_user(available)
	frappe.has_permission("Material Request", "create", throw=True)
	company = company_of_user()
	orders = [o for o in _open_orders({"company": company} if company else {}) if o.docstatus == 1]
	rows = [r for r in _missing(Reader(orders), company) if r["ask"] > LEAST and not r["made"]]
	if not rows:
		return None
	doc = frappe.new_doc("Material Request")
	doc.update({"company": company, "material_request_type": "Purchase", "schedule_date": nowdate()})
	for r in rows:
		item = frappe.get_cached_doc("Item", r["item"])
		doc.append("items", {
			"item_code": item.name, "item_name": item.item_name, "description": item.description or item.item_name, "warehouse": r["warehouse"],
			"qty": r["ask"], "stock_qty": r["ask"], "uom": item.stock_uom, "stock_uom": item.stock_uom, "conversion_factor": 1, "schedule_date": nowdate(),
		})
	return doc.as_dict()


# ---- the workshop


@frappe.whitelist()
def floor():
	"""The jobs that are not finished, by the place they are done at, and what can be done with each."""
	check_user(available)
	company = company_of_user()
	fields = ["work_order", "operation", "workstation", "for_quantity", "total_completed_qty", "process_loss_qty", "production_item", "stock_uom", "sequence_id",
	          "is_paused", "status", "creation", "is_corrective_job_card", "expected_start_date"]
	extra = [f for f in ("skip_material_transfer", "is_subcontracted", "finished_good", "pending_qty") if frappe.get_meta("Job Card").has_field(f)]
	cards = read_list("Job Card", {"docstatus": 0, **({"company": company} if company else {})}, [*fields, *extra], order_by="expected_start_date asc, creation asc", limit=CARDS)
	names = [c.name for c in cards]
	orders = {o.name: o for o in frappe.get_all("Work Order", filters={"name": ["in", [c.work_order for c in cards] or [""]]}, fields=["name", *FIELDS], limit=0)}
	logs = by_key(read_rows("Job Card Time Log", "Job Card", names, ["from_time", "to_time", "time_in_mins", "employee"]), "parent")
	short = {r.parent for r in read_rows("Job Card Item", "Job Card", names, ["required_qty", "transferred_qty"]) if flt(r.transferred_qty) < flt(r.required_qty) - LEAST}
	parts = {r.parent for r in read_rows("Job Card Operation", "Job Card", names)} if frappe.db.exists("DocType", "Job Card Operation") else set()
	reader = Reader(list(orders.values()))
	who = _names({r.employee for rows in logs.values() for r in rows if r.employee})
	out = []
	for c in cards:
		order = orders.get(c.work_order)
		if not order or order.docstatus != 1 or order.status in (*FINISHED, "Stopped"):
			continue
		out.append({
			"name": c.name, "order": c.work_order, "operation": c.operation, "place": c.workstation, "what": strip_html(order.item_name or order.production_item), "uom": c.stock_uom or order.stock_uom,
			"qty": flt(c.for_quantity), "done": flt(c.total_completed_qty), "lost": flt(c.process_loss_qty), "due": order.expected_delivery_date or (order.planned_end_date and getdate(order.planned_end_date)),
			**_clock(logs.get(c.name, []), who), **_state(c, order, reader, logs.get(c.name, []), c.name in short),
			# A job in smaller parts, or done by a supplier, needs what only its form asks for.
			"simple": c.name not in parts and not c.get("is_subcontracted") and not c.get("finished_good"),
			"may": frappe.has_permission("Job Card", "write", doc=c.name),
		})
	places = {w.name: w.status for w in read_list("Workstation", {}, ["status"], limit=0)}
	return {"cards": out, "places": places, "me": _me(), "people": _people(company), "submit": can("Job Card", "submit")}


def _state(card, order, reader, logs, short):
	"""running, paused, ended (still to be confirmed), ready, or what it waits for."""
	if card.is_paused:
		return {"state": "paused"}
	if any(r.from_time and not r.to_time for r in logs):
		return {"state": "running"}
	if flt(card.total_completed_qty) + flt(card.process_loss_qty) >= flt(card.for_quantity) - LEAST and logs:
		return {"state": "ended"}
	if order.track_semi_finished_goods or order.transfer_material_against == "Job Card":
		if short and not card.get("skip_material_transfer"):
			return {"state": "waits", "for": "materials"}
	elif reader._moved(order) <= LEAST:
		return {"state": "waits", "for": "materials"}
	operations = reader.operations.get(order.name, [])
	at = next((i for i, r in enumerate(operations) if r.operation == card.operation), 0)
	before = operations[at - 1] if at and cint(card.sequence_id) > 1 else None
	if before and flt(before.completed_qty) + flt(before.process_loss_qty) <= LEAST:
		return {"state": "waits", "for": "operation", "before": before.operation}
	return {"state": "ready"}


def _clock(logs, who):
	"""Seconds worked until now. The page counts on from there."""
	seconds = sum(time_diff_in_seconds(r.to_time or now_datetime(), r.from_time) for r in logs if r.from_time)
	people = list(dict.fromkeys(who.get(r.employee) for r in logs if r.employee))
	return {"seconds": max(cint(seconds), 0), "who": [p for p in people if p]}


def _names(employees):
	rows = frappe.get_all("Employee", filters={"name": ["in", list(employees)]}, fields=["name", "employee_name"], limit=0) if employees else []
	return {r.name: strip_html(r.employee_name or r.name) for r in rows}


def _me():
	own = frappe.db.get_value("Employee", {"user_id": frappe.session.user, "status": "Active"}, ["name", "employee_name"], as_dict=True)
	return own and {"name": own.name, "who": strip_html(own.employee_name or own.name)}


def _people(company):
	rows = read_list("Employee", {"status": "Active", **({"company": company} if company else {})}, ["employee_name"], order_by="employee_name asc", limit=200)
	return [{"name": r.name, "who": strip_html(r.employee_name or r.name)} for r in rows]


@frappe.whitelist(methods=["POST"])
def job(name: str, do: str, employee: str | None = None, good: float = 0, lost: float = 0):
	"""Start, pause, go on or end a job, the way its own form does it. ERPNext's checks decide."""
	check_user(available)
	doc = frappe.get_doc("Job Card", name)
	doc.check_permission("write")
	check_approval(doc)
	now = now_datetime()
	if do == "start":
		doc.start_timer(start_time=now, employees=[{"employee": employee}] if employee else [])
	elif do == "pause":
		doc.pause_job(end_time=now)
	elif do == "resume":
		doc.resume_job(start_time=now)
	elif do == "end":
		_end(doc, now, flt(good), flt(lost))
	elif do == "confirm":
		confirm(doc)
	else:
		raise frappe.ValidationError
	return {"docstatus": doc.docstatus}


def _end(doc, now, good, lost):
	left = flt(doc.for_quantity) - flt(doc.total_completed_qty) - flt(doc.process_loss_qty)
	if good < 0 or lost < 0 or good + lost <= 0 or good + lost > left + LEAST:
		frappe.throw(_("Check the quantities and try again.", context="Mhtheme"))
	rest = max(left - good - lost, 0)
	if doc.is_paused:
		# ERPNext ends a job that is running. A paused one has nothing running to end.
		doc.resume_job(start_time=now)
		doc.reload()
	# What was not made now stays on this card, so it is not confirmed yet.
	doc.complete_job_card(qty=good, for_quantity=left, pending_qty=rest, process_loss_qty=lost, end_time=now)
	doc.reload()
	if rest <= LEAST and doc.docstatus == 0 and not approval_of("Job Card") and frappe.has_permission("Job Card", "submit", doc=doc.name):
		doc.submit()


@frappe.whitelist()
def reports():
	check_user(available)
	return permitted_reports(REPORTS)
