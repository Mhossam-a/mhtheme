import frappe
from frappe.utils import add_days, nowdate

from mhtheme import check
from mhtheme.lines import confirm
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase


class TestCheck(TradeCase):
	"""It says what looks unusual, and it changes nothing."""

	def setUp(self):
		super().setUp()
		group = frappe.db.get_value("Supplier Group", {"is_group": 0})
		self.supplier = self._make("Supplier", {"supplier_name": f"Mh Supplier {frappe.generate_hash(length=6)}", "supplier_group": group}, "supplier_name")

	def _bill(self, number=None, rate=100, submit=True, company=None, **more):
		company = company or self.company
		doc = frappe.get_doc({
			"doctype": "Purchase Invoice", "company": company, "supplier": self.supplier, "bill_no": number, "set_posting_time": 1, "posting_date": nowdate(), "due_date": nowdate(),
			"items": [{"item_code": self.item, "qty": 1, "rate": rate, "warehouse": frappe.db.get_value("Warehouse", {"company": company, "is_group": 0, "warehouse_type": ["is", "not set"]})}], **more,
		}).insert()
		if submit:
			doc.submit()
		return doc

	def _kinds(self, doc, gap=20):
		return {n["kind"]: n for n in check.notes_of(frappe.get_doc(doc.doctype, doc.name), gap)}

	def _draft(self, **row):
		return frappe.get_doc({
			"doctype": "Sales Invoice", "company": self.company, "customer": self.customer, "due_date": nowdate(),
			"items": [{"item_code": self.item, "qty": 1, "rate": 50, "warehouse": self.warehouse, **row}],
		}).insert()

	def test_one_paper_has_one_number(self):
		self.assertEqual(check.plain("INV-0012"), check.plain("inv 12"))
		self.assertEqual(check.plain("٠٠"), check.plain("0"))
		self.assertNotEqual(check.plain("INV-12"), check.plain("INV-120"))
		self.assertNotEqual(check.plain("A-1"), check.plain("B-1"))
		first = self._bill("INV-0012")
		found = self._kinds(self._bill("inv/12", submit=False))["same_number"]
		self.assertEqual([d["name"] for d in found["docs"]], [first.name])
		self.assertNotIn("same_number", self._kinds(self._bill("INV-0013", submit=False)))

	def test_another_company_is_never_named(self):
		other = self._make("Company", {"company_name": "Mhtheme Other Co", "abbr": "MOC", "default_currency": "SAR", "country": "Saudi Arabia"}, "company_name")
		self._bill("X-1", rate=100, company=other)
		notes = self._kinds(self._bill("X-1", rate=900, submit=False))
		self.assertFalse({"same_number", "twin", "prices", "number_missing"} & set(notes))

	def test_the_same_twice_but_not_a_habit(self):
		self._invoice()
		again = self._draft()
		self.assertEqual(self._kinds(again)["twin"]["count"], 1)
		self.assertNotIn("twin", self._kinds(self._draft(qty=2)))
		self._invoice()
		self._invoice()
		self.assertNotIn("twin", self._kinds(again))

	def test_prices(self):
		self._invoice()
		found = self._kinds(self._draft(rate=70))["prices"]["rows"][0]
		self.assertEqual((found["change"], found["was"], found["now"]), (40, 50, 70))
		self.assertNotIn("prices", self._kinds(self._draft(rate=55)))
		self.assertNotIn("prices", self._kinds(self._draft(rate=70), gap=50))
		self._bill(rate=60)
		self.assertTrue(self._kinds(self._draft(rate=50), gap=0)["prices"]["rows"][0]["below"])

	def test_costs_are_only_for_who_may_read_them(self):
		self._bill(rate=60)
		draft = self._draft(rate=50)
		user = frappe.get_doc("User", NEW_USER)
		user.add_roles("Sales User")
		frappe.set_user(NEW_USER)
		self.assertFalse(frappe.has_permission("Purchase Invoice", "read"))
		self.assertNotIn("prices", self._kinds(draft))

	def test_only_who_may_read_the_document(self):
		draft = self._draft()
		frappe.get_doc("User", NEW_USER).remove_roles("Sales User")
		frappe.set_user(NEW_USER)
		self.assertRaises(frappe.PermissionError, check.look, draft.doctype, draft.name)

	def test_lines_and_dates(self):
		row = {"item_code": self.item, "qty": 1, "rate": 50, "warehouse": self.warehouse}
		new = self._make("Item", {"item_code": f"{self.item}-NEW", "item_group": frappe.db.get_value("Item Group", {"is_group": 0}), "stock_uom": "Nos", "is_stock_item": 1}, "item_code")
		doc = frappe.get_doc({"doctype": "Sales Invoice", "company": self.company, "customer": self.customer, "set_posting_time": 1, "posting_date": add_days(nowdate(), -60), "due_date": nowdate(), "update_stock": 1, "items": [row, dict(row), {**row, "item_code": new, "rate": 0}]}).insert()
		notes = self._kinds(doc)
		self.assertEqual(notes["twice_inside"]["rows"][0]["lines"], [1, 2])
		self.assertEqual(notes["no_price"]["rows"][0]["line"], 3)
		self.assertEqual(notes["date"]["days"], 60)
		self.assertEqual(notes["shelf"]["rows"][0]["wanted"], 2)

	def test_a_customer_who_is_late(self):
		self._invoice(due=-10)
		found = self._kinds(self._draft())["owes"]
		self.assertEqual((found["count"], found["days"], found["total"]), (1, 10, 50))

	def test_nothing_changes_and_nothing_is_stopped(self):
		self._bill("Z-9")
		draft = self._bill("Z-9", submit=False)
		before = frappe.get_doc(draft.doctype, draft.name).as_json()
		self.assertTrue(check.look(draft.doctype, draft.name)["notes"])
		self.assertEqual(frappe.get_doc(draft.doctype, draft.name).as_json(), before)
		confirm(draft)
		self.assertEqual(draft.docstatus, 1)

	def test_a_hint_that_fails_says_nothing(self):
		from unittest.mock import patch

		draft = self._draft()
		broken = lambda doc: 1 / 0
		with patch("mhtheme.check.prices", broken), patch("mhtheme.check.frappe.log_error"):
			broken.__name__ = "prices"
			self.assertNotIn("prices", self._kinds(draft))

	def test_a_site_can_turn_it_off(self):
		self._bill("Q-1")
		draft = self._bill("Q-1", submit=False)
		settings = frappe.get_doc("Mhtheme Settings")
		for on, told in ((0, False), (1, True)):
			settings.check_before_submit = on
			settings.save()
			self.assertEqual(bool(check.look(draft.doctype, draft.name)["notes"]), told)
