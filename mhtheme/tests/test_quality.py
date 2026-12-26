import frappe

from mhtheme import quality
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase

WORKER = "mh-reporter@example.com"


class TestQuality(TradeCase):
	"""Goods that must be inspected before they leave, and a problem that an employee reports."""

	def setUp(self):
		super().setUp()
		self._make("Quality Inspection Parameter", {"parameter": "Mh Width"}, "parameter")
		plan = self._make("Quality Inspection Template", {"quality_inspection_template_name": "Mh Check", "item_quality_inspection_parameter": [
			{"specification": "Mh Width", "numeric": 1, "min_value": 70, "max_value": 75}]}, "quality_inspection_template_name")
		frappe.db.set_value("Item", self.item, {"inspection_required_before_delivery": 1, "quality_inspection_template": plan})
		frappe.clear_document_cache("Item", self.item)
		self._stock(20)

	def _note(self):
		from erpnext.selling.doctype.sales_order.sales_order import make_delivery_note

		return make_delivery_note(self._order().name).insert()

	def _wait(self, name):
		return next((r for r in quality.board()["waiting"] if r["doc"] == name), None)

	def _inspect(self, row, width):
		doc = frappe.get_doc(quality.inspect_draft(row["doctype"], row["doc"], row["row"]))
		self.assertEqual([r.specification for r in doc.readings], ["Mh Width"])
		doc.readings[0].reading_1 = str(width)
		return doc.insert()

	def test_goods_wait_until_the_inspection_is_confirmed(self):
		note = self._note()
		row = self._wait(note.name)
		self.assertEqual((row["way"], row["draft"], row["qty"]), ("Outgoing", None, 10))
		doc = self._inspect(row, 72)
		self.assertEqual(self._wait(note.name)["draft"], doc.name)
		doc.submit()
		self.assertIsNone(self._wait(note.name))
		self.assertEqual(doc.status, "Accepted")

	def test_what_failed_says_why(self):
		before = quality.board()["all"]
		doc = self._inspect(self._wait(self._note().name), 90)
		doc.submit()
		board = quality.board()
		self.assertEqual(next(f for f in board["failed"] if f["name"] == doc.name)["why"], ["Mh Width"])
		self.assertEqual(board["all"], before + 1)
		self.assertGreaterEqual(next(i for i in board["items"] if i["item"] == self.item)["bad"], 1)

	def test_an_employee_sees_the_own_problems_only(self):
		if not frappe.db.exists("User", WORKER):
			frappe.get_doc({"doctype": "User", "email": WORKER, "first_name": "Reporter", "send_welcome_email": 0, "roles": [{"role": "Employee"}]}).insert()
		if not frappe.db.exists("Employee", {"user_id": WORKER}):
			frappe.get_doc({"doctype": "Employee", "first_name": "Reporter", "company": self.company, "user_id": WORKER, "gender": "Female", "date_of_birth": "1990-01-01", "date_of_joining": "2024-01-01", "status": "Active"}).insert()
			frappe.get_doc("User", WORKER).add_roles("Employee")
		procedure = self._make("Quality Procedure", {"quality_procedure_name": "Mh Packing"}, "quality_procedure_name")
		values = {"doctype": "Non Conformance", "procedure": procedure, "status": "Open"}
		ours = frappe.get_doc({**values, "subject": "Ours"}).insert().name
		with self.set_user(WORKER):
			mine = frappe.get_doc({**values, "subject": "Mine"}).insert().name
			board = quality.board()
			names = [p["name"] for p in board["problems"]]
			self.assertIn(mine, names)
			self.assertNotIn(ours, names)
			self.assertEqual((board["waiting"], board["inspects"]), ([], False))
		self.assertTrue({mine, ours} <= {p["name"] for p in quality.board()["problems"]})

	def test_nobody_sees_without_permission(self):
		note = self._note()
		row = self._wait(note.name)
		with self.set_user(NEW_USER):
			self.assertRaises(frappe.PermissionError, quality.board)
			self.assertRaises(frappe.PermissionError, quality.inspect_draft, "Delivery Note", note.name, row["row"])
