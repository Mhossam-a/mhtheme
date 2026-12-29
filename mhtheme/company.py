"""When a draft goes to another company, ERPNext leaves the accounts, the warehouses and the cost centers of
the first company on it. It refuses them later, once somebody submits. This finds them, and what the new
company has in their place. It only reads: the form changes the draft, and ERPNext's own checks stay as they are."""

import frappe

from mhtheme.lines import can, company_of_user

# What belongs to one company, and the name by which another company has the same thing. Where there is no name,
# nothing in another company is the same thing: a project, or an account at a bank.
OWNED = {
	"Account": "account_name", "Cost Center": "cost_center_name", "Warehouse": "warehouse_name", "Department": "department_name",
	"Sales Taxes and Charges Template": "title", "Purchase Taxes and Charges Template": "title", "Item Tax Template": "title",
	"Project": None, "Bank Account": None, "POS Profile": None, "Shipping Rule": None,
}  # fmt: skip
# Two accounts with one name are only the same thing when they also do the same work.
ALIKE = {"Account": ["root_type", "account_type"], "Warehouse": ["is_group"]}


def owned():
	"""With the dimensions that the site added, where they belong to a company."""
	own = frappe.get_all("Accounting Dimension", {"disabled": 0}, pluck="document_type") if frappe.db.table_exists("Accounting Dimension") else []
	return [d for d in dict.fromkeys([*OWNED, *own]) if frappe.db.exists("DocType", d) and frappe.get_meta(d).has_field("company")]


@frappe.whitelist()
def now():
	"""The company this user works in. Another window, or an app that switches it, may have changed it."""
	return company_of_user()


@frappe.whitelist()
def strangers(company: str, values: str | dict):
	"""`values` are the names on the draft, by doctype. Back come those of another company, each with what the
	new company has instead, or nothing."""
	if frappe.get_cached_value("User", frappe.session.user, "user_type") != "System User" or not frappe.has_permission("Company", "read", company):
		raise frappe.PermissionError
	known, out = owned(), {}
	for doctype, names in frappe.parse_json(values).items():
		if doctype not in known:
			continue
		names = [str(n) for n in names][:2000]
		for old in frappe.get_all(doctype, filters={"name": ["in", names or [""]]}, fields=["name", "company"], limit=0):
			if old.company and old.company != company:
				out.setdefault(doctype, {})[old.name] = _same_role(doctype, old, company) or _same_name(doctype, old, company)
	return {"found": out, "cost_center": frappe.get_cached_value("Company", company, "cost_center")} if out else {}


def _same_role(doctype, old, company):
	"""Each company says which account is its usual one for sales, for cash and so on, and ERPNext takes it from there."""
	fields = [f.fieldname for f in frappe.get_meta("Company").get("fields", {"fieldtype": "Link", "options": doctype})]
	theirs, ours = frappe.get_cached_doc("Company", old.company), frappe.get_cached_doc("Company", company)
	found = {ours.get(f) for f in fields if theirs.get(f) == old.name and ours.get(f)}
	return found.pop() if len(found) == 1 else None


def _same_name(doctype, old, company):
	field = OWNED.get(doctype)
	if not field or not can(doctype, "select"):
		return None
	meta = frappe.get_meta(doctype)
	alike = [f for f in ALIKE.get(doctype, []) if meta.has_field(f)]
	was = frappe.db.get_value(doctype, old.name, [field, *alike], as_dict=True)
	filters = {"company": company, field: was[field], **{f: was[f] or ["in", ["", None]] for f in alike if f != "is_group"}}
	if meta.has_field("disabled"):
		filters["disabled"] = 0
	if meta.has_field("is_group"):
		filters["is_group"] = was.is_group if "is_group" in alike else 0
	if doctype == "Account":
		filters["account_currency"] = _currency(old, company)
	found = frappe.get_list(doctype, filters=filters, pluck="name", limit=2)
	return found[0] if len(found) == 1 else None


def _currency(old, company):
	"""An account in the money of its own company becomes one in the money of the new company. A dollar account stays a dollar account."""
	currency = frappe.db.get_value("Account", old.name, "account_currency")
	theirs, ours = (frappe.get_cached_value("Company", c, "default_currency") for c in (old.company, company))
	return ours if currency == theirs else currency
