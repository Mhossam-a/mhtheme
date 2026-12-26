"""Projects as people ask about them: will it end on time, what is late, what is mine today, and where did
the hours go. Finishing a task and writing hours save right away, through ERPNext's own documents.
"""

from collections import defaultdict
from datetime import datetime, time, timedelta

import frappe
from frappe import _
from frappe.utils import cint, flt, get_datetime, get_fullname, getdate, nowdate, strip_html

from mhtheme.lines import by_key, can, check_user, company_of_user, permitted_reports, read_list, read_rows

ENDED = ("Completed", "Cancelled", "Template")
PROJECTS = 60
TASKS = 400
MINE = 40
LEAST = 0.001
# Hours are written per day, and ERPNext wants a time. The day is filled from here on.
DAY_STARTS = 9

REPORTS = [
	"Project Summary", "Delayed Tasks Summary", "Daily Timesheet Summary", "Timesheet Billing Summary", "Project wise Stock Tracking", "Project Profitability",
	"Employee Hours Utilization Based On Timesheet",
]
TASK_FIELDS = ["subject", "status", "project", "priority", "exp_start_date", "exp_end_date", "progress", "parent_task", "is_group", "expected_time", "actual_time", "_assign", "is_milestone", "creation"]


def available():
	"""Those who see projects, and employees, who see the tasks given to them and write their hours."""
	return sees_projects() or (can("Timesheet", "create") and bool(_employee()))


def sees_projects():
	return _reads("Project") and _reads("Task")


def _reads(doctype):
	"""Read by role. Who is only given one task may read that one, and Frappe then also says yes to the whole."""
	return bool(frappe.permissions.get_role_permissions(frappe.get_meta(doctype)).get("read"))


def _own():
	company = company_of_user()
	return {"company": company} if company else {}


def _date(value):
	return getdate(value) if value else None


def _people(value):
	return [u for u in frappe.parse_json(value or "[]") or []]


def _task(t, names=None):
	end = _date(t.exp_end_date)
	ended = t.status in ENDED
	people = _people(t.get("_assign"))
	return {
		"name": t.name, "what": strip_html(t.subject or t.name), "project": t.project, "project_name": (names or {}).get(t.project), "from": _date(t.exp_start_date), "to": end,
		"done": t.status == "Completed", "cancelled": t.status == "Cancelled", "status": t.status, "progress": 100 if t.status == "Completed" else flt(t.progress),
		"late": max((getdate() - end).days, 0) if end and not ended else 0, "who": [strip_html(get_fullname(u)) for u in people], "mine": frappe.session.user in people,
		"group": cint(t.is_group), "parent": t.parent_task, "milestone": cint(t.is_milestone), "planned": flt(t.expected_time), "spent": flt(t.actual_time), "urgent": t.priority in ("High", "Urgent"),
	}


# ---- all projects


@frappe.whitelist()
def board():
	"""The open projects with their tasks counted, what waits for this user, and what nobody has."""
	check_user(available)
	projects = read_list("Project", {**_own(), "status": ["in", ["Open", "On hold"]]},
	                     ["project_name", "status", "customer", "percent_complete", "expected_start_date", "expected_end_date", "actual_time", "priority", "percent_complete_method"],
	                     order_by="expected_end_date asc, creation asc", limit=PROJECTS)
	names = {p.name: strip_html(p.project_name or p.name) for p in projects}
	tasks = read_list("Task", {"project": ["in", list(names) or [""]], "status": ["!=", "Template"]}, TASK_FIELDS, limit=0)
	of = by_key(tasks, "project")
	customers = _customers({p.customer for p in projects if p.customer})
	rows = [_project(p, of.get(p.name, []), names, customers) for p in projects]
	# What has no end date cannot be late, and is read last.
	rows.sort(key=lambda r: (r["held"], r["to"] is None, str(r["to"] or ""), r["what"]))
	mine = _mine(names)
	loose = [_task(t, names) for t in tasks if t.status not in ENDED and not t.is_group]
	manages = can("Project", "write")
	return {
		"projects": rows,
		"capped": len(projects) >= PROJECTS,
		"mine": mine,
		"late": sorted((t for t in loose if t["late"] and not t["mine"]), key=lambda t: -t["late"])[:MINE] if manages else [],
		"nobody": sorted((t for t in loose if not t["who"] and not t["late"]), key=lambda t: str(t["to"] or "9999"))[:MINE] if manages else [],
		"today": nowdate(),
		"sees": sees_projects(),
		"may": {**{d: can(d, "create") for d in ("Project", "Task", "Timesheet")}, "finish": can("Task", "write")},
	}


def _customers(names):
	return {c.name: strip_html(c.customer_name or c.name) for c in frappe.get_all("Customer", filters={"name": ["in", list(names)]}, fields=["name", "customer_name"], limit=0)} if names else {}


def _project(p, tasks, names, customers):
	leaves = [t for t in tasks if not t.is_group and t.status != "Cancelled"]
	starts = [_date(t.exp_start_date) for t in tasks if t.exp_start_date]
	ends = [_date(t.exp_end_date) for t in tasks if t.exp_end_date]
	end = p.expected_end_date or max(ends, default=None)
	done = [t for t in leaves if t.status == "Completed"]
	progress = flt(p.percent_complete)
	if leaves and p.percent_complete_method == "Task Completion":
		# ERPNext counts the headings above the tasks as tasks too, so all the work can be done at 80%.
		progress = len(done) / len(leaves) * 100
	return {
		"name": p.name, "what": names[p.name], "customer": customers.get(p.customer), "held": cint(p.status == "On hold"), "progress": round(progress),
		"from": p.expected_start_date or min(starts, default=None), "to": end, "late": max((getdate() - getdate(end)).days, 0) if end and round(progress) < 100 else 0,
		"tasks": len(leaves), "done": len(done), "late_tasks": sum(1 for t in leaves if t.status not in ENDED and t.exp_end_date and _date(t.exp_end_date) < getdate()),
		"planned": sum(flt(t.expected_time) for t in leaves), "spent": flt(p.actual_time),
	}


def _mine(names):
	user = frappe.session.user.replace("%", "").replace("_", r"\_")
	filters = {"_assign": ["like", f'%"{user}"%'], "status": ["not in", ENDED], "is_group": 0}
	if _reads("Task"):
		rows = read_list("Task", filters, TASK_FIELDS, order_by="exp_end_date asc", limit=200)
	else:
		# Whoever is given a task may read that one, without a role for tasks.
		shared = frappe.share.get_shared("Task", frappe.session.user)
		rows = frappe.get_all("Task", filters={**filters, "name": ["in", shared or [""]]}, fields=["name", *TASK_FIELDS], order_by="exp_end_date asc", limit=200)
	missing = {t.project for t in rows if t.project and t.project not in names}
	if missing:
		names = {**names, **{p.name: strip_html(p.project_name or p.name) for p in frappe.get_all("Project", filters={"name": ["in", list(missing)]}, fields=["name", "project_name"], limit=0)}}
	out = [_task(t, names) for t in rows if frappe.session.user in _people(t.get("_assign"))]
	out = sorted(out, key=lambda t: (t["to"] is None, str(t["to"] or ""), not t["urgent"]))[:MINE]
	return [{**t, "may": frappe.has_permission("Task", "write", doc=t["name"])} for t in out]


# ---- one project


@frappe.whitelist()
def plan(project: str):
	"""One project: its tasks in the order of the work, and where its hours and its money are."""
	check_user(available)
	frappe.has_permission("Project", "read", doc=project, throw=True)
	doc = frappe.get_doc("Project", project)
	tasks = read_list("Task", {"project": project, "status": ["!=", "Template"]}, TASK_FIELDS, order_by="lft asc, creation asc", limit=TASKS)
	customers = _customers({doc.customer} if doc.customer else set())
	names = {project: strip_html(doc.project_name or doc.name)}
	out = _project(doc, tasks, names, customers)
	out["status"] = doc.status
	# Money is for those who may open the accounts or run the project.
	if can("Project", "write") and doc.has_permlevel_access_to("estimated_costing"):
		out["money"] = {"currency": frappe.get_cached_value("Company", doc.company, "default_currency"), "planned": flt(doc.estimated_costing),
		                "spent": flt(doc.total_costing_amount) + flt(doc.total_purchase_cost) + flt(doc.total_consumed_material_cost), "billed": flt(doc.total_billed_amount)}
	rows = {}
	waits = read_rows("Task Depends On", "Task", [t.name for t in tasks if not t.is_group], ["task"])
	of = {t.name: t for t in tasks}
	for w in waits:
		before = of.get(w.task)
		if before and before.status not in ENDED:
			rows.setdefault(w.parent, []).append(strip_html(before.subject or before.name))
	return {
		"project": out,
		"tasks": [{**_task(t), "after": rows.get(t.name, [])[:2], "may": frappe.has_permission("Task", "write", doc=t.name)} for t in tasks],
		"capped": len(tasks) >= TASKS,
		"today": nowdate(),
		"may": {"Task": can("Task", "create"), "Timesheet": can("Timesheet", "create"), "write": frappe.has_permission("Project", "write", doc=project)},
	}


@frappe.whitelist(methods=["POST"])
def finish(task: str, done: int = 1):
	"""Tick a task off, or open it again. ERPNext refuses while a task it waits for is open."""
	check_user(available)
	doc = frappe.get_doc("Task", task)
	doc.check_permission("write")
	doc.status = "Completed" if cint(done) else "Open"
	doc.save()
	return doc.status


@frappe.whitelist(methods=["POST"])
def add_task(project: str, subject: str, parent: str | None = None):
	"""A task with only a name. Dates and people come when they are known."""
	check_user(available)
	frappe.has_permission("Project", "read", doc=project, throw=True)
	subject = (subject or "").strip()
	if not subject:
		raise frappe.ValidationError
	return frappe.get_doc({"doctype": "Task", "project": project, "subject": subject[:140], "parent_task": parent or None}).insert().name


# ---- hours


def _employee():
	return frappe.db.get_value("Employee", {"user_id": frappe.session.user, "status": "Active"}, ["name", "company"], as_dict=True)


def _sheets(first, last):
	"""This user's timesheets that touch the week."""
	own = _employee()
	who = {"employee": own.name} if own else {"user": frappe.session.user}
	return read_list("Timesheet", {**who, "docstatus": ["<", 2], "start_date": ["<=", last], "end_date": [">=", first]}, ["docstatus", "start_date", "end_date", "sales_invoice", "parent_project"], order_by="creation asc", limit=100)


LOG = ["activity_type", "from_time", "to_time", "hours", "project", "task", "is_billable", "sales_invoice", "description"]


def _key(r):
	return "|".join([r.get("project") or "", r.get("task") or "", r.get("activity_type") or "", str(cint(r.get("is_billable")))])


def _draft_of(sheets, first, last):
	"""The draft that this page writes in: one that holds only this week."""
	return next((s for s in sheets if s.docstatus == 0 and getdate(s.start_date) >= first and getdate(s.end_date) <= last), None)


def _week(start):
	first = getdate(start) if start else getdate()
	first_day = frappe.db.get_single_value("System Settings", "first_day_of_the_week") or "Sunday"
	names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
	first -= timedelta(days=(first.weekday() - names.index(first_day)) % 7)
	return first, first + timedelta(days=6)


@frappe.whitelist()
def week(start: str | None = None):
	"""One week of this user's hours, one row for each kind of work. Rows of the week before come along empty."""
	check_user(available)
	first, last = _week(start)
	sheets = _sheets(first, last)
	draft = _draft_of(sheets, first, last)
	rows = {}
	logs = read_rows("Timesheet Detail", "Timesheet", [s.name for s in sheets], LOG)
	for r in logs:
		day = _date(r.from_time)
		if not day or not first <= day <= last:
			continue
		row = rows.setdefault(_key(r), {"key": _key(r), "project": r.project, "task": r.task, "activity": r.activity_type, "bill": cint(r.is_billable), "hours": {}, "fixed": {}})
		into = "hours" if draft and r.parent == draft.name else "fixed"
		row[into][str(day)] = flt(row[into].get(str(day))) + flt(r.hours)
	before = _sheets(first - timedelta(days=7), first - timedelta(days=1))
	for r in read_rows("Timesheet Detail", "Timesheet", [s.name for s in before], LOG):
		rows.setdefault(_key(r), {"key": _key(r), "project": r.project, "task": r.task, "activity": r.activity_type, "bill": cint(r.is_billable), "hours": {}, "fixed": {}, "before": 1})
	rows = _still_open(rows.values())
	return {
		"from": str(first), "days": [str(first + timedelta(days=n)) for n in range(7)], "today": nowdate(), "rows": rows, "draft": draft and draft.name,
		"confirmed": [s.name for s in sheets if s.docstatus == 1],
		"activities": [a.name for a in read_list("Activity Type", {"disabled": 0}, order_by="name asc", limit=0)],
		"mine": [{"task": t["name"], "what": t["what"], "project": t["project"], "project_name": t["project_name"]} for t in _mine({})],
		"projects": _choices(),
		"may": {"write": can("Timesheet", "create"), "confirm": can("Timesheet", "submit")},
	}


def _choices():
	"""The open projects to write hours on. Employees may choose one without reading it."""
	if not can("Project") and not can("Project", "select"):
		return []
	rows = frappe.get_list("Project", filters={**_own(), "status": "Open"}, fields=["name", "project_name", "customer"], order_by="project_name asc", limit=200)
	return [{"name": p.name, "what": strip_html(p.project_name or p.name), "customer": p.customer} for p in rows]


def _still_open(rows):
	"""Names for the rows, without those that only come from last week and whose work has ended."""
	rows = list(rows)
	tasks = {t.name: t for t in frappe.get_all("Task", filters={"name": ["in", [r["task"] for r in rows if r["task"]] or [""]]}, fields=["name", "subject", "status"], limit=0)}
	projects = {p.name: p for p in frappe.get_all("Project", filters={"name": ["in", [r["project"] for r in rows if r["project"]] or [""]]}, fields=["name", "project_name", "status"], limit=0)}
	out = []
	for r in rows:
		task, project = tasks.get(r["task"]), projects.get(r["project"])
		if r.get("before") and ((task and task.status in ENDED) or (project and project.status != "Open")):
			continue
		out.append({**r, "task_name": task and strip_html(task.subject), "project_name": project and strip_html(project.project_name or project.name)})
	return sorted(out, key=lambda r: (r.get("before", 0), r["project_name"] or "", r["task_name"] or ""))


@frappe.whitelist(methods=["POST"])
def save_week(start: str, rows: str | list):
	"""Write the hours of the week in one draft timesheet. What was confirmed before is not touched."""
	check_user(available)
	first, last = _week(start)
	wanted = {}
	for r in frappe.parse_json(rows):
		r = frappe._dict(r)
		for day, hours in (r.hours or {}).items():
			if not first <= getdate(day) <= last or not 0 <= flt(hours) <= 24:
				frappe.throw(_("Check the hours and try again.", context="Mhtheme"))
			if flt(hours) > LEAST:
				wanted[(_key({"project": r.project, "task": r.task, "activity_type": r.activity, "is_billable": r.bill}), str(getdate(day)))] = (r, flt(hours, 2))
	sheets = _sheets(first, last)
	draft = _draft_of(sheets, first, last)
	if not draft and not wanted:
		return None
	own = _employee()
	if draft:
		doc = frappe.get_doc("Timesheet", draft.name)
		doc.check_permission("write")
	else:
		frappe.has_permission("Timesheet", "create", throw=True)
		doc = frappe.new_doc("Timesheet")
		doc.update({"company": own.company if own else company_of_user(), "employee": own.name if own else None})
	# A cell that did not change keeps its rows as they are, with the times and notes they have.
	have = defaultdict(list)
	for r in doc.time_logs:
		have[(_key(r), str(_date(r.from_time)))].append(r)
	keep = [r for cell, logs in have.items() for r in logs if cell in wanted and abs(sum(flt(x.hours) for x in logs) - wanted[cell][1]) < 0.01]
	kept = {(_key(r), str(_date(r.from_time))) for r in keep}
	doc.set("time_logs", [r for r in doc.time_logs if r in keep])
	busy = _busy([s.name for s in sheets if s.name != doc.name], keep)
	for (key, day), (r, hours) in wanted.items():
		if (key, day) in kept:
			continue
		at = _free(busy[day], day, hours)
		doc.append("time_logs", {"project": r.project or None, "task": r.task or None, "activity_type": r.activity or None, "is_billable": cint(r.bill), "from_time": at,
		                         "to_time": at + timedelta(hours=hours), "hours": hours, "billing_hours": hours if cint(r.bill) else 0,
		                         "description": next((x.description for x in have.get((key, day), []) if x.description), None)})
	if not doc.time_logs:
		# ERPNext keeps no timesheet without hours, and most employees may not delete one.
		if not frappe.has_permission("Timesheet", "delete", doc=doc):
			frappe.throw(_("A saved week needs at least one entry. Ask whoever is in charge to delete the timesheet.", context="Mhtheme"))
		doc.delete()
		return None
	doc.save()
	return doc.name


def _busy(sheets, rows):
	"""The times of each day that are taken, first to last."""
	out = defaultdict(list)
	for r in [*read_rows("Timesheet Detail", "Timesheet", sheets, LOG), *rows]:
		if r.from_time and r.to_time:
			out[str(_date(r.from_time))].append((get_datetime(r.from_time), get_datetime(r.to_time)))
	return out


def _free(taken, day, hours):
	"""The first time of the day with room for these hours, from the morning on, and before it when the day is full."""
	length, day = timedelta(hours=hours), getdate(day)
	midnight = datetime.combine(day, time())
	for begin in (midnight + timedelta(hours=DAY_STARTS), midnight):
		at = begin
		for a, b in sorted(taken):
			if a - at >= length:
				break
			at = max(at, b)
		if at + length <= midnight + timedelta(days=1):
			taken.append((at, at + length))
			return at
	frappe.throw(_("{0} has no room for that many hours.", context="Mhtheme").format(frappe.format(day, "Date")))


@frappe.whitelist(methods=["POST"])
def confirm_week(name: str):
	"""Submit the draft of the week."""
	check_user(available)
	doc = frappe.get_doc("Timesheet", name)
	doc.check_permission("submit")
	doc.submit()
	return doc.name


@frappe.whitelist()
def reports():
	check_user(available)
	return permitted_reports(REPORTS)
