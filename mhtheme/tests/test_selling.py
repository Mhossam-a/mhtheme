from unittest.mock import patch

import frappe
from frappe.utils import add_days, nowdate

from mhtheme import prices, selling
from mhtheme.tests.test_mhtheme import NEW_USER, TestCase


class TradeCase(TestCase):
	"""A company of its own, with a customer and goods."""

	def setUp(self):
		if not frappe.db.exists("DocType", "Sales Order"):
			self.skipTest("ERPNext is not installed")
		frappe.flags.mute_emails = True
		frappe.db.set_single_value("Stock Settings", "allow_negative_stock", 0)
		self.company = self._make("Company", {"company_name": "Mhtheme Test Co", "abbr": "MTC", "default_currency": "SAR", "country": "Saudi Arabia"}, "company_name")
		# Each test has its own customer and goods, so what one sells is not in the way of the next.
		own = frappe.generate_hash(length=6)
		self.customer = self._make("Customer", {
			"customer_name": f"Mhtheme Test Customer {own}", "customer_type": "Company",
			"customer_group": frappe.db.get_value("Customer Group", {"is_group": 0}), "territory": frappe.db.get_value("Territory", {"is_group": 0}),
		}, "customer_name")
		self.item = self._make("Item", {"item_code": f"MHTHEME-{own}", "item_name": "Test goods", "item_group": frappe.db.get_value("Item Group", {"is_group": 0}), "stock_uom": "Nos", "is_stock_item": 1}, "item_code")
		self.warehouse = frappe.db.get_value("Warehouse", {"company": self.company, "is_group": 0, "warehouse_type": ["is", "not set"]})
		frappe.defaults.set_user_default("company", self.company)

		if not frappe.db.exists("User", NEW_USER):
			frappe.get_doc({"doctype": "User", "email": NEW_USER, "first_name": "Test", "send_welcome_email": 0, "roles": [{"role": "Desk User"}]}).insert(ignore_permissions=True)

	def tearDown(self):
		frappe.set_user("Administrator")

	def _make(self, doctype, values, key):
		name = frappe.db.get_value(doctype, {key: values[key]})
		return name or frappe.get_doc({"doctype": doctype, **values}).insert().name

	def _stock(self, qty):
		frappe.get_doc({
			"doctype": "Stock Entry", "company": self.company, "stock_entry_type": "Material Receipt", "purpose": "Material Receipt",
			"set_posting_time": 1, "posting_date": add_days(nowdate(), -30),
			"items": [{"item_code": self.item, "qty": qty, "t_warehouse": self.warehouse, "basic_rate": 10}],
		}).insert().submit()

	def _quotation(self, valid_till=None):
		doc = frappe.get_doc({
			"doctype": "Quotation", "company": self.company, "quotation_to": "Customer", "party_name": self.customer,
			"transaction_date": nowdate(), "valid_till": valid_till, "items": [{"item_code": self.item, "qty": 10, "rate": 20, "warehouse": self.warehouse}],
		}).insert()
		doc.submit()
		return doc

	def _order(self, qty=10, rate=20, due=5):
		doc = frappe.get_doc({
			"doctype": "Sales Order", "company": self.company, "customer": self.customer,
			"transaction_date": min(nowdate(), add_days(nowdate(), due)), "delivery_date": add_days(nowdate(), due),
			"items": [{"item_code": self.item, "qty": qty, "rate": rate, "delivery_date": add_days(nowdate(), due), "warehouse": self.warehouse}],
		}).insert()
		doc.submit()
		return doc

	def _invoice(self, due=0, **more):
		doc = frappe.get_doc({
			"doctype": "Sales Invoice", "company": self.company, "customer": self.customer, "set_posting_time": 1,
			"posting_date": add_days(nowdate(), min(due, 0)), "due_date": add_days(nowdate(), due),
			"items": [{"item_code": self.item, "qty": 1, "rate": 50, "warehouse": self.warehouse}], **more,
		}).insert()
		doc.submit()
		return doc


class TestSelling(TradeCase):
	"""One sale, from the quotation to the money."""

	def _line(self, name):
		return next((line for line in selling.board()["lines"] if line["name"] == name), None)

	def _states(self, line):
		return [line["steps"][s]["state"] for s in selling.STEPS]

	def test_a_sale_moves_step_by_step_until_it_is_paid(self):
		from erpnext.accounts.doctype.payment_entry.payment_entry import get_payment_entry
		from erpnext.selling.doctype.quotation.quotation import make_sales_order
		from erpnext.selling.doctype.sales_order.sales_order import make_delivery_note
		from erpnext.stock.doctype.delivery_note.delivery_note import make_sales_invoice

		self._stock(10)
		quote = self._quotation(add_days(nowdate(), 7))
		line = self._line(quote.name)
		self.assertEqual(self._states(line), ["done", "now", "later", "later", "later"])
		self.assertEqual(line["steps"]["order"]["action"]["source"], quote.name)

		order = make_sales_order(quote.name)
		order.delivery_date = add_days(nowdate(), 3)
		order.insert()
		# The draft order is the sale now, so nobody is asked to make a second one.
		self.assertIsNone(self._line(quote.name))
		self.assertEqual(self._states(self._line(order.name)), ["done", "now", "later", "later", "later"])
		order.submit()

		note = make_delivery_note(order.name)
		note.items[0].qty = 4
		note.insert()
		step = self._line(order.name)["steps"]["delivery"]
		self.assertEqual((step["action"]["kind"], step["action"]["name"]), ("finish", note.name))
		note.submit()
		line = self._line(order.name)
		self.assertEqual(self._states(line), ["done", "done", "now", "now", "later"])
		self.assertEqual(line["steps"]["delivery"]["part"], {"done": 4, "of": 10})
		self.assertEqual(line["steps"]["invoice"]["action"]["source"], note.name)

		invoice = make_sales_invoice(note.name)
		invoice.insert()
		invoice.submit()
		line = self._line(order.name)
		self.assertEqual(self._states(line), ["done", "done", "now", "done", "now"])
		self.assertEqual(line["steps"]["pay"]["owed"]["amount"], invoice.outstanding_amount)
		for doctype, name in (("Quotation", quote.name), ("Sales Order", order.name), ("Delivery Note", note.name), ("Sales Invoice", invoice.name)):
			self.assertEqual([row["name"] for row in selling.sale(doctype, name)], [order.name])

		rest = make_delivery_note(order.name)
		rest.insert()
		rest.submit()
		last = make_sales_invoice(rest.name)
		last.insert()
		last.submit()
		for doc in (invoice, last):
			payment = get_payment_entry("Sales Invoice", doc.name)
			payment.paid_to = frappe.db.get_value("Account", {"company": self.company, "account_type": "Cash", "is_group": 0})
			payment.reference_no, payment.reference_date = "1", nowdate()
			payment.insert()
			payment.submit()
		self.assertIsNone(self._line(order.name))
		self.assertEqual(self._states(selling.sale("Sales Order", order.name)[0]), ["done"] * 5)

	def test_goods_that_are_missing_are_requested_first(self):
		from erpnext.selling.doctype.sales_order.sales_order import make_material_request

		order = self._order()
		step = self._line(order.name)["steps"]["delivery"]
		self.assertEqual((step["stock"], step["action"]["kind"], step["move"]["kind"]), ("none", "stock", "deliver"))
		request = make_material_request(order.name)
		request.schedule_date = add_days(nowdate(), 3)
		request.insert()
		step = self._line(order.name)["steps"]["delivery"]
		self.assertEqual((step["stock"], step["action"]["kind"]), ("asked", "deliver"))
		self._stock(4)
		request.delete()
		self.assertEqual(self._line(order.name)["steps"]["delivery"]["stock"], "some")
		self._stock(6)
		self.assertEqual(self._line(order.name)["steps"]["delivery"]["stock"], "all")

	def test_an_expired_quotation_is_not_open_work(self):
		quote = self._quotation(add_days(nowdate(), 1))
		self.assertTrue(self._line(quote.name))
		frappe.db.set_value("Quotation", quote.name, "valid_till", add_days(nowdate(), -1))
		self.assertIsNone(self._line(quote.name))

	def test_an_invoice_without_an_order_waits_for_its_payment(self):
		self._stock(1)
		invoice = self._invoice(due=-6, update_stock=1)
		line = self._line(invoice.name)
		self.assertEqual(self._states(line), ["skip", "skip", "done", "done", "now"])
		self.assertEqual(line["late"], 6)
		owing = next(row for row in selling.board()["owing"] if row["customer"] == self.customer)
		self.assertEqual((owing["amount"], owing["late"]), (50, 6))
		known = selling.customer(self.customer, self.company)
		self.assertEqual((known["owes"], known["late"]), (50, 6))

	def test_an_item_shows_its_stock_and_the_last_price(self):
		self._stock(7)
		self._order(rate=18)
		fact = selling.facts("Quotation", [{"item_code": self.item, "warehouse": self.warehouse}], self.customer)[0]
		self.assertEqual((fact["stock"], fact["price"]), (7, 18))

	def _fact(self, doctype="Sales Invoice", **more):
		return selling.facts(doctype, [{"item_code": self.item, "warehouse": self.warehouse}], self.customer, more.get("company", self.company))[0]

	def test_a_sale_without_an_order_tells_the_last_price_too(self):
		self._stock(3)
		invoice = self._invoice(update_stock=1)
		rate = invoice.items[0].base_rate / invoice.items[0].conversion_factor
		fact = self._fact()
		self.assertEqual((fact["price"], fact["name"]), (rate, invoice.name))
		found = prices.past("sell", self.item, self.customer, self.company)
		self.assertEqual([r["name"] for r in found["rows"]], [invoice.name])
		self.assertFalse(found["others"])
		self.assertEqual(found["total"], sum(s["qty"] for s in found["shelves"]))

	def test_an_order_and_its_invoice_are_one_price(self):
		from erpnext.selling.doctype.sales_order.sales_order import make_sales_invoice

		invoice = make_sales_invoice(self._order(rate=18).name)
		invoice.insert()
		invoice.submit()
		self.assertEqual([r["name"] for r in prices.past("sell", self.item, self.customer, self.company)["rows"]], [invoice.name])

	def test_a_new_customer_sees_what_others_paid_and_never_another_company(self):
		self._order(rate=18)
		new = self._make("Customer", {"customer_name": "Mhtheme New Customer"}, "customer_name")
		found = prices.past("sell", self.item, new, self.company)
		self.assertTrue(found["others"])
		self.assertEqual(found["rows"][0]["price"], 18)
		self.assertEqual(prices.past("sell", self.item, self.customer, "No Such Company")["rows"], [])

	def test_a_rate_that_is_closed_for_the_user_is_not_told(self):
		self._order(rate=18)
		with patch("frappe.model.meta.Meta.get_permlevel_access", return_value=[]):
			self.assertFalse(prices._sees_rates("Sales Order Item", "Sales Order"))
		with patch("mhtheme.prices._sees_rates", return_value=False):
			self.assertNotIn("price", self._fact("Sales Order"))
			self.assertEqual(prices.past("sell", self.item, self.customer, self.company)["rows"], [])

	def test_nobody_sees_without_permission(self):
		order = self._order()
		frappe.set_user(NEW_USER)
		self.assertFalse(selling.available())
		self.assertRaises(frappe.PermissionError, selling.board)
		self.assertRaises(frappe.PermissionError, selling.sale, "Sales Order", order.name)
		self.assertRaises(frappe.PermissionError, selling.sale, "User", "Administrator")
		self.assertRaises(frappe.PermissionError, selling.facts, "Sales Order", [{"item_code": self.item}], self.customer)
		self.assertRaises(frappe.PermissionError, selling.customer, self.customer)
		for way in ("sell", "buy", "x"):
			self.assertRaises(frappe.PermissionError, prices.past, way, self.item, self.customer, self.company)

	def test_who_may_not_read_invoices_is_not_told_that_nobody_owes(self):
		self._order()
		user = frappe.get_doc("User", NEW_USER)
		user.add_roles("Sales User")
		frappe.set_user(NEW_USER)
		frappe.defaults.set_user_default("company", self.company)
		if frappe.has_permission("Sales Invoice"):
			self.skipTest("Sales User may read invoices on this site")
		self.assertIsNone(selling.board()["owing"])
		self.assertFalse(selling.customer(self.customer, self.company)["seen"])

	def test_an_empty_company_is_not_an_error(self):
		frappe.defaults.set_user_default("company", self._make(
			"Company", {"company_name": "Mhtheme Empty Co", "abbr": "MEC", "default_currency": "SAR", "country": "Saudi Arabia"}, "company_name"))
		board = selling.board()
		self.assertEqual((board["lines"], board["owing"]), ([], []))
