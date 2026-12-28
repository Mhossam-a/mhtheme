"""Customers who wait for an answer. ERPNext keeps an issue open after we replied, so whose turn it is
comes from the last message, not from the status.
"""

import frappe
from frappe.utils import add_days, cint, get_datetime, get_fullname, getdate, now_datetime, nowdate, strip_html

from mhtheme.lines import can, check_approval, check_user, company_of_user, permitted_reports, read_list, read_rows, reads

OPEN = ("Open", "Replied", "On Hold")
STATUSES = ("Open", "On Hold", "Resolved", "Closed")
VISITS = 14

REPORTS = ["Issue Summary", "Issue Analytics", "First Response Time for Issues", "Support Hour Distribution"]


def available():
	return (reads("Issue") and can("Issue", "write")) or (reads("Warranty Claim") and can("Warranty Claim", "write"))


def _own():
	company = company_of_user()
	return {"company": ["in", [company, ""]]} if company else {}


def _people(value):
	return [str(p) for p in frappe.parse_json(value or "[]") or []]


def _messages(names):
	"""The messages of each issue, first to last."""
	rows = frappe.get_all("Communication", filters={"reference_doctype": "Issue", "reference_name": ["in", names or [""]], "communication_type": "Communication"},
	                      fields=["name", "reference_name", "sent_or_received", "communication_date", "creation"], order_by="communication_date asc, creation asc", limit=0)
	out = {}
	for r in rows:
		out.setdefault(r.reference_name, []).append(r)
	return out


def _issue(r, messages, now):
	last = messages[-1] if messages else None
	ours = r.status == "Open" and not (last and last.sent_or_received == "Sent")
	# They wait since the first message we have not answered.
	since = r.creation
	if messages:
		since = last.communication_date or last.creation
		for m in reversed(messages):
			if m.sent_or_received != last.sent_or_received:
				break
			since = m.communication_date or m.creation
	due = r.response_by if not r.first_responded_on else r.sla_resolution_by
	assigned = _people(r.get("_assign"))
	return {
		"name": r.name, "what": strip_html(r.subject or r.name), "customer": strip_html(r.customer_name or r.customer or r.raised_by or ""), "kind": r.issue_type, "priority": r.priority,
		"turn": "held" if r.status == "On Hold" else "ours" if ours else "theirs", "minutes": max(cint((now - get_datetime(since)).total_seconds() // 60), 0),
		"due": due, "late": bool(due and get_datetime(due) < now and r.status == "Open"), "who": [strip_html(get_fullname(p) or p) for p in assigned], "mine": frappe.session.user in assigned,
	}


@frappe.whitelist()
def board():
	"""Who waits for us and since when, who we wait for, and the claims and visits that come after."""
	check_user(available)
	now, issues = now_datetime(), []
	own = _own()
	if reads("Issue"):
		rows = read_list("Issue", {**own, "status": ["in", OPEN]}, ["subject", "customer", "customer_name", "raised_by", "status", "priority", "issue_type", "creation", "response_by", "sla_resolution_by", "first_responded_on", "_assign"], order_by="creation asc")
		messages = _messages([r.name for r in rows])
		issues = [_issue(r, messages.get(r.name), now) for r in rows]
		urgent = {p: i for i, p in enumerate(("Urgent", "High"))}
		issues.sort(key=lambda i: (not i["late"], urgent.get(i["priority"], 9), -i["minutes"]))
	claims = read_list("Warranty Claim", {**own, "status": ["in", ["Open", "Work In Progress"]]}, ["customer_name", "customer", "complaint", "complaint_date", "item_name", "item_code", "warranty_amc_status", "status"], order_by="complaint_date asc") if reads("Warranty Claim") else []
	return {
		"issues": issues,
		"claims": [{"name": c.name, "what": strip_html(c.complaint or "")[:140], "customer": strip_html(c.customer_name or c.customer or ""), "item": strip_html(c.item_name or c.item_code or ""),
		            "days": max((getdate() - getdate(c.complaint_date)).days, 0) if c.complaint_date else 0, "covered": c.warranty_amc_status in ("Under Warranty", "Under AMC"), "state": c.warranty_amc_status, "started": c.status == "Work In Progress"} for c in claims],
		"visits": _visits(own),
		"may": {"Issue": can("Issue", "create"), "answer": can("Issue", "write"), "Warranty Claim": can("Warranty Claim", "create"), "email": can("Issue", "email")},
	}


def _visits(own):
	if not reads("Maintenance Schedule"):
		return []
	plans = {p.name: p for p in read_list("Maintenance Schedule", {**own, "docstatus": 1}, ["customer_name", "customer"])}
	rows = read_rows("Maintenance Schedule Detail", "Maintenance Schedule", list(plans), ["item_code", "item_name", "scheduled_date", "completion_status"])
	rows = [r for r in rows if r.scheduled_date and r.completion_status != "Fully Completed" and r.scheduled_date <= getdate(add_days(nowdate(), VISITS))]
	return [{"plan": r.parent, "customer": strip_html(plans[r.parent].customer_name or plans[r.parent].customer or ""), "item": strip_html(r.item_name or r.item_code or ""), "due": r.scheduled_date} for r in sorted(rows, key=lambda r: r.scheduled_date)]


def _name(row, doc):
	"""Who wrote. A customer without a contact has only an address, and their name says more."""
	name = strip_html(row.sender_full_name or row.sender or "")
	return strip_html(doc.customer_name or doc.customer or name) if "@" in name and row.sent_or_received != "Sent" else name


def _plain(html):
	"""What was written, without what the sender's mail program put around it. Strangers write these, so it stays text."""
	for tag in ("<br>", "<br/>", "<br />", "</p>", "</div>", "</li>", "</tr>"):
		html = (html or "").replace(tag, tag + "\n")
	lines = [line.strip() for line in strip_html(html or "").replace("\xa0", " ").splitlines()]
	return "\n".join(line for i, line in enumerate(lines) if line or (i and lines[i - 1])).strip()


@frappe.whitelist()
def read(name: str):
	"""One issue as a conversation."""
	check_user(available)
	doc = frappe.get_doc("Issue", name)
	doc.check_permission("read")
	rows = frappe.get_all("Communication", filters={"reference_doctype": "Issue", "reference_name": name, "communication_type": "Communication"},
	                      fields=["sender", "sender_full_name", "content", "sent_or_received", "communication_date", "has_attachment"], order_by="communication_date asc, creation asc", limit=100)
	talk = [{"who": _name(r, doc), "text": _plain(r.content), "ours": r.sent_or_received == "Sent", "at": r.communication_date, "files": cint(r.has_attachment)} for r in rows]
	first = _plain(doc.description)
	if first and not any(first in t["text"] or t["text"] in first for t in talk[:1] if t["text"]):
		talk.insert(0, {"who": strip_html(doc.customer_name or doc.customer or doc.raised_by or ""), "text": first, "ours": False, "at": doc.creation, "files": 0})
	others = read_list("Issue", {"customer": doc.customer, "name": ["!=", name]}, ["subject", "status", "creation"], order_by="creation desc", limit=4) if doc.customer else []
	row = _issue(doc, _messages([name]).get(name), now_datetime())
	return {
		**row, "talk": talk, "status": doc.status, "party": doc.customer, "to": doc.raised_by,
		"others": [{"name": o.name, "what": strip_html(o.subject or o.name), "open": o.status in OPEN, "at": o.creation} for o in others],
		"may": frappe.has_permission("Issue", "write", doc=name),
	}


@frappe.whitelist(methods=["POST"])
def settle(name: str, status: str):
	"""Resolve, hold or reopen, with ERPNext's own rules."""
	check_user(available)
	if status not in STATUSES:
		raise frappe.ValidationError
	doc = frappe.get_doc("Issue", name)
	doc.check_permission("write")
	check_approval(doc)
	doc.status = status
	doc.save()


@frappe.whitelist(methods=["POST"])
def take(name: str):
	"""Put the issue on my own list, so nobody else answers it too."""
	from frappe.desk.form.assign_to import add

	check_user(available)
	frappe.has_permission("Issue", "write", doc=name, throw=True)
	if frappe.session.user not in _people(frappe.db.get_value("Issue", name, "_assign")):
		add({"doctype": "Issue", "name": name, "assign_to": [frappe.session.user]})


@frappe.whitelist()
def reports():
	check_user(available)
	return permitted_reports(REPORTS)
