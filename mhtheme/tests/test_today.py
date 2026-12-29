import frappe
from frappe.desk.form.assign_to import add as assign
from frappe.utils import add_days, getdate, nowdate

from mhtheme import stock, today
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase


class TestToday(TradeCase):
	"""What other people gave someone to do, and the goods that come back."""

	def _given(self, user):
		frappe.set_user(user)
		return today.given()

	def test_an_assignment_shows_to_the_one_who_has_it(self):
		order = self._order()
		frappe.get_doc("User", NEW_USER).add_roles("Sales User")
		assign({"doctype": "Sales Order", "name": order.name, "assign_to": [NEW_USER], "description": "Call them first"})
		row = next(t for t in self._given(NEW_USER)["tasks"] if t["doc"] == order.name)
		self.assertEqual((row["doctype"], row["text"]), ("Sales Order", "Call them first"))
		# ERPNext dates it today when nobody gives a date, and tomorrow that would look late.
		self.assertIsNone(row["due"])
		self.assertFalse([t for t in self._given("Administrator")["tasks"] if t["doc"] == order.name])

	def test_a_date_that_somebody_gave_is_a_deadline(self):
		todo = frappe.get_doc({"doctype": "ToDo", "description": "<b>Water</b> the plants", "allocated_to": NEW_USER, "date": add_days(nowdate(), 3)}).insert()
		row = next(t for t in self._given(NEW_USER)["tasks"] if t["name"] == todo.name)
		self.assertEqual((row["what"], row["due"], row["doctype"]), ("Water the plants", getdate(add_days(nowdate(), 3)), None))

	def test_a_document_that_may_not_be_read_stays_out(self):
		order = self._order()
		frappe.get_doc("User", NEW_USER).remove_roles("Sales User")
		frappe.get_doc({"doctype": "ToDo", "description": "Secret", "allocated_to": NEW_USER, "reference_type": "Sales Order", "reference_name": order.name}).insert()
		self.assertFalse([t for t in self._given(NEW_USER)["tasks"] if t["doc"] == order.name])

	def test_an_approval_shows_to_the_role_that_gives_it(self):
		order = self._order()
		frappe.get_doc({"doctype": "Workflow Action", "status": "Open", "reference_doctype": "Sales Order", "reference_name": order.name,
		                "workflow_state": "Pending", "permitted_roles": [{"role": "Sales Manager"}]}).insert(ignore_permissions=True)
		user = frappe.get_doc("User", NEW_USER)
		user.add_roles("Sales User")
		self.assertFalse([a for a in self._given(NEW_USER)["approvals"] if a["name"] == order.name])
		frappe.set_user("Administrator")
		user.add_roles("Sales Manager")
		self.assertTrue([a for a in self._given(NEW_USER)["approvals"] if a["name"] == order.name])
		frappe.set_user("Administrator")
		user.remove_roles("Sales User", "Sales Manager")

	def test_what_is_asked_shows_with_its_amount(self):
		order = self._order()
		todo = {"doctype": "ToDo", "description": "Look at it", "allocated_to": NEW_USER, "reference_type": "Sales Order", "reference_name": order.name}
		user = frappe.get_doc("User", NEW_USER)
		user.add_roles("Sales User")
		frappe.get_doc(todo).insert()
		row = next(t for t in self._given(NEW_USER)["tasks"] if t["doc"] == order.name)
		self.assertEqual((row["amount"], row["currency"]), (order.grand_total, order.currency))
		# Who may not read the document does not get its amount either.
		frappe.set_user("Administrator")
		user.remove_roles("Sales User")
		frappe.set_user(NEW_USER)
		self.assertFalse(today._facts([("Sales Order", order.name)]))

	def test_a_guest_reads_nothing(self):
		with self.assertRaises(frappe.PermissionError):
			self._given("Guest")

	def test_goods_that_come_back_wait_in_the_warehouse(self):
		from erpnext.selling.doctype.sales_order.sales_order import make_delivery_note
		from erpnext.stock.doctype.delivery_note.delivery_note import make_sales_return

		self._stock(10)
		note = make_delivery_note(self._order().name).insert()
		note.submit()
		back = make_sales_return(note.name).insert()
		line = next(x for x in stock.board()["lanes"]["moving"] if x["name"] == back.name)
		self.assertEqual((line["kind"], line["source"], line["steps"]["move"]["action"]["kind"]), ("return", None, "finish"))
		self.assertTrue(line["target"] and line["party_name"])
		back.submit()
		self.assertFalse([x for x in stock.board()["lanes"]["moving"] if x["name"] == back.name])
