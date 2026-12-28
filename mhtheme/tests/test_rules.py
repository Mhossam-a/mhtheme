import re
from pathlib import Path
from unittest.mock import patch

import frappe
from frappe.utils import flt, nowdate

import mhtheme
from mhtheme import accounts, projects
from mhtheme.lines import check_approval, confirm
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase


class TestRules(TradeCase):
	"""The theme shows ERPNext and presses its buttons. What ERPNext or the company does not allow stays impossible."""

	def _approval(self, doctype, submits="1"):
		# Not saved: a new workflow adds a field to the table, and the database then keeps all that this test has written.
		workflow = frappe.get_doc({
			"doctype": "Workflow", "document_type": doctype, "workflow_state_field": "workflow_state",
			"states": [{"state": "Written", "doc_status": "0", "allow_edit": "Projects Manager"}, {"state": "Agreed", "doc_status": submits, "allow_edit": "System Manager"}],
		})
		return patch("mhtheme.lines.approval_of", lambda kind: workflow if kind == doctype else None)

	def test_no_button_goes_around_an_approval(self):
		days = projects.week()["days"]
		name = projects.save_week(days[0], [{"project": None, "task": None, "activity": self._make("Activity Type", {"activity_type": "Mh Work"}, "activity_type"), "bill": 0, "hours": {days[0]: 2}}])
		with self._approval("Timesheet"):
			self.assertRaises(frappe.ValidationError, projects.confirm_week, name)
		self.assertEqual(frappe.db.get_value("Timesheet", name, "docstatus"), 0)

	def test_only_whom_the_state_allows_may_change_it(self):
		task = frappe.get_doc({"doctype": "Task", "subject": "Mh approval"}).insert()
		with self._approval("Task", "0"):
			check_approval(task)
			frappe.set_user(NEW_USER)
			self.assertRaises(frappe.ValidationError, check_approval, task)

	def test_an_entry_has_two_equal_sides(self):
		spent = frappe.db.get_value("Account", {"company": self.company, "root_type": "Expense", "is_group": 0, "account_type": ["in", ["", None]]})
		cash = frappe.db.get_value("Account", {"company": self.company, "account_type": "Cash", "is_group": 0})
		entry = frappe.get_doc(accounts.expense_draft(spent, 75, cash, nowdate(), "Rent"))
		row = next(r for r in entry.accounts if flt(r.debit_in_account_currency))
		row.debit_in_account_currency = row.debit = 80
		entry.insert()
		self.assertRaises(frappe.ValidationError, confirm, entry)
		self.assertFalse(frappe.db.exists("GL Entry", {"voucher_no": entry.name}))

	def test_the_theme_has_no_way_around(self):
		"""Nothing in its code writes past the checks. Documents are confirmed in one place, which asks for the approval first."""
		around = re.compile(r"ignore_(permissions|validate|mandatory|links)|\.db_set\(|db\.set_value\(|\.docstatus\s*=[^=]|\.submit\(\)|db_insert|db_update")
		allowed = {("lines.py", "doc.submit()"), ("making.py", "doc.submit()")}
		root = Path(mhtheme.__file__).parent
		for path in root.glob("*.py"):
			for line in path.read_text().splitlines():
				if around.search(line):
					self.assertIn((path.name, line.strip()), allowed)
