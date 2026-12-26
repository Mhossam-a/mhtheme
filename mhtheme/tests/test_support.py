import frappe
from frappe.utils import add_to_date, now_datetime

from mhtheme import support
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase


class TestSupport(TradeCase):
	"""An issue as a conversation: whose turn it is, and what was said."""

	def setUp(self):
		super().setUp()
		self.issue = frappe.get_doc({"doctype": "Issue", "subject": "Two chairs missing", "customer": self.customer, "raised_by": "buyer@example.com", "company": self.company}).insert().name

	def _said(self, text, way, hours):
		frappe.get_doc({"doctype": "Communication", "communication_type": "Communication", "communication_medium": "Email", "reference_doctype": "Issue", "reference_name": self.issue,
		                "sender": "buyer@example.com" if way == "Received" else "Administrator", "sent_or_received": way, "subject": "Re", "content": text, "communication_date": add_to_date(now_datetime(), hours=-hours)}).insert(ignore_permissions=True)
		frappe.db.set_value("Issue", self.issue, "status", "Open")

	def _row(self):
		return next((i for i in support.board()["issues"] if i["name"] == self.issue), None)

	def test_the_last_message_says_whose_turn_it_is(self):
		self.assertEqual(self._row()["turn"], "ours")
		self._said("Two are missing", "Received", 9)
		self._said("Any news?", "Received", 5)
		self.assertEqual((self._row()["turn"], self._row()["minutes"] // 60), ("ours", 9))
		self._said("They come today", "Sent", 2)
		self.assertEqual((self._row()["turn"], self._row()["minutes"] // 60), ("theirs", 2))
		self._said("Nothing came", "Received", 1)
		self.assertEqual((self._row()["turn"], self._row()["minutes"] // 60), ("ours", 1))

	def test_what_strangers_write_stays_text(self):
		self._said("<p>Hello</p><script>alert(1)</script><img src=x onerror=alert(1)><p>Second</p>", "Received", 1)
		talk = support.read(self.issue)["talk"]
		self.assertNotIn("<", talk[-1]["text"])
		self.assertTrue(talk[-1]["text"].startswith("Hello"))
		self.assertFalse(talk[-1]["ours"])

	def test_hold_take_and_solve(self):
		support.settle(self.issue, "On Hold")
		self.assertEqual(self._row()["turn"], "held")
		support.settle(self.issue, "Open")
		support.take(self.issue)
		support.take(self.issue)
		self.assertTrue(self._row()["mine"])
		support.settle(self.issue, "Resolved")
		self.assertIsNone(self._row())
		self.assertRaises(frappe.ValidationError, support.settle, self.issue, "Gone")

	def test_nobody_sees_without_permission(self):
		with self.set_user(NEW_USER):
			for call in (support.board, lambda: support.read(self.issue), lambda: support.settle(self.issue, "Closed"), lambda: support.take(self.issue)):
				self.assertRaises(frappe.PermissionError, call)

	def test_support_is_on_the_rail_until_someone_arranges_it(self):
		from mhtheme.theme import _show_support

		boot = lambda: frappe._dict(dock={"erpnext": [{"link_to": "Support", "hidden": 1}]})
		first = boot()
		_show_support(first)
		self.assertEqual(first.dock["erpnext"][0]["hidden"], 0)
		_show_support(frappe._dict())
