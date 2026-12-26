import frappe
from frappe.utils import add_days, nowdate

from mhtheme import buying
from mhtheme.tests.test_mhtheme import NEW_USER, TestCase


class TestBuying(TestCase):
	"""One purchase, from the request to the payment, on a company of its own."""

	def setUp(self):
		if not frappe.db.exists("DocType", "Purchase Order"):
			self.skipTest("ERPNext is not installed")
		frappe.flags.mute_emails = True
		self.company = self._make("Company", {"company_name": "Mhtheme Test Co", "abbr": "MTC", "default_currency": "SAR", "country": "Saudi Arabia"}, "company_name")
		self.supplier = self._make("Supplier", {"supplier_name": "Mhtheme Test Supplier", "supplier_group": frappe.db.get_value("Supplier Group", {"is_group": 0})}, "supplier_name")
		self.other = self._make("Supplier", {"supplier_name": "Mhtheme Other Supplier", "supplier_group": frappe.db.get_value("Supplier Group", {"is_group": 0})}, "supplier_name")
		self.item = self._make("Item", {"item_code": "MHTHEME-TEST", "item_name": "Test item", "item_group": frappe.db.get_value("Item Group", {"is_group": 0}), "stock_uom": "Nos", "is_stock_item": 1}, "item_code")
		self.warehouse = frappe.db.get_value("Warehouse", {"company": self.company, "is_group": 0, "warehouse_type": ["is", "not set"]})
		frappe.defaults.set_user_default("company", self.company)

	def tearDown(self):
		frappe.set_user("Administrator")

	def _make(self, doctype, values, key):
		name = frappe.db.get_value(doctype, {key: values[key]})
		return name or frappe.get_doc({"doctype": doctype, **values}).insert().name

	def _request(self, qty=10):
		doc = frappe.get_doc({
			"doctype": "Material Request", "company": self.company, "material_request_type": "Purchase",
			"transaction_date": nowdate(), "schedule_date": add_days(nowdate(), 5),
			"items": [{"item_code": self.item, "qty": qty, "schedule_date": add_days(nowdate(), 5), "warehouse": self.warehouse}],
		}).insert()
		doc.submit()
		return doc

	def _order(self, qty=10, rate=20, due=5):
		date = min(nowdate(), add_days(nowdate(), due))
		doc = frappe.get_doc({
			"doctype": "Purchase Order", "company": self.company, "supplier": self.supplier,
			"transaction_date": date, "schedule_date": add_days(nowdate(), due),
			"items": [{"item_code": self.item, "qty": qty, "rate": rate, "schedule_date": add_days(nowdate(), due), "warehouse": self.warehouse}],
		}).insert()
		doc.submit()
		return doc

	def _quotation(self, request, supplier, rate):
		from erpnext.stock.doctype.material_request.material_request import make_supplier_quotation

		quote = make_supplier_quotation(request.name)
		quote.supplier = supplier
		quote.items[0].rate = rate
		quote.insert()
		quote.submit()
		return quote

	def _line(self, name):
		return next((line for line in buying.board()["lines"] if line["name"] == name), None)

	def _states(self, line):
		return [line["steps"][s]["state"] for s in buying.STEPS]

	def test_a_purchase_moves_step_by_step_until_it_is_paid(self):
		from erpnext.accounts.doctype.payment_entry.payment_entry import get_payment_entry
		from erpnext.buying.doctype.purchase_order.purchase_order import make_purchase_receipt
		from erpnext.stock.doctype.purchase_receipt.purchase_receipt import make_purchase_invoice

		order = self._order()
		self.assertEqual(self._states(self._line(order.name)), ["skip", "skip", "done", "now", "later", "later"])

		receipt = make_purchase_receipt(order.name)
		receipt.items[0].qty = 4
		receipt.insert()
		step = self._line(order.name)["steps"]["receipt"]
		self.assertEqual((step["action"]["kind"], step["action"]["name"]), ("finish", receipt.name))
		receipt.submit()
		line = self._line(order.name)
		self.assertEqual(self._states(line), ["skip", "skip", "done", "now", "now", "later"])
		self.assertEqual(line["steps"]["receipt"]["part"], {"done": 4, "of": 10})
		self.assertEqual(line["steps"]["bill"]["action"]["source"], receipt.name)

		bill = make_purchase_invoice(receipt.name)
		bill.bill_no = "77"
		bill.insert()
		bill.submit()
		line = self._line(order.name)
		self.assertEqual(self._states(line), ["skip", "skip", "done", "now", "done", "now"])
		self.assertEqual(line["steps"]["pay"]["owed"]["amount"], bill.outstanding_amount)

		rest = make_purchase_receipt(order.name)
		rest.insert()
		rest.submit()
		last = make_purchase_invoice(rest.name)
		last.insert()
		last.submit()
		for invoice in (bill, last):
			payment = get_payment_entry("Purchase Invoice", invoice.name)
			payment.paid_from = frappe.db.get_value("Account", {"company": self.company, "account_type": "Cash", "is_group": 0})
			payment.reference_no, payment.reference_date = "1", nowdate()
			payment.insert()
			payment.submit()
		self.assertIsNone(self._line(order.name))

	def test_late_goods_come_first(self):
		late, coming = self._order(due=-3), self._order(due=3)
		self.assertEqual(self._line(late.name)["late"], 3)
		self.assertEqual(self._line(coming.name)["late"], 0)
		names = [line["name"] for line in buying.board()["lines"]]
		self.assertLess(names.index(late.name), names.index(coming.name))

	def test_the_chosen_prices_become_draft_orders_once(self):
		request = self._request()
		cheap, dear = self._quotation(request, self.supplier, 18), self._quotation(request, self.other, 22)
		self.assertEqual(self._line(request.name)["steps"]["quote"]["count"], 2)
		data = buying.compare("material_request", request.name)
		offers = data["rows"][0]["offers"]
		self.assertEqual((offers[cheap.name]["price"], offers[dear.name]["price"]), (18, 22))

		made = buying.order_choice({cheap.name: [offers[cheap.name]["row"]]})
		order = frappe.get_doc("Purchase Order", made[0])
		self.assertEqual((order.docstatus, order.supplier, order.items[0].qty, order.items[0].rate), (0, self.supplier, 10, 18))
		# The draft holds all of it, so nobody is asked to order the same goods again.
		self.assertIsNone(self._line(request.name))
		self.assertEqual(buying.compare("material_request", request.name)["rows"], [])
		self.assertEqual([line["name"] for line in buying.purchase("Material Request", request.name)], made)

	def test_a_receipt_says_what_was_ordered_and_what_came(self):
		from erpnext.buying.doctype.purchase_order.purchase_order import make_purchase_receipt

		order = self._order()
		receipt = make_purchase_receipt(order.name)
		receipt.items[0].qty = 4
		receipt.insert()
		receipt.submit()
		row = order.items[0].name
		fact = buying.facts("Purchase Receipt", [{"purchase_order_item": row}])[row]
		self.assertEqual((fact["ordered"], fact["received"]), (10, 4))

	def test_nobody_sees_or_orders_without_permission(self):
		request, order = self._request(), self._order()
		frappe.set_user(NEW_USER)
		self.assertFalse(buying.available())
		self.assertRaises(frappe.PermissionError, buying.board)
		self.assertRaises(frappe.PermissionError, buying.purchase, "Purchase Order", order.name)
		self.assertRaises(frappe.PermissionError, buying.compare, "material_request", request.name)
		self.assertRaises(frappe.PermissionError, buying.order_choice, {"x": ["y"]})
		self.assertRaises(frappe.PermissionError, buying.facts, "Purchase Order", [{"item_code": self.item}])
		self.assertRaises(frappe.PermissionError, buying.purchase, "User", "Administrator")

	def test_an_empty_company_is_not_an_error(self):
		frappe.defaults.set_user_default("company", self._make(
			"Company", {"company_name": "Mhtheme Empty Co", "abbr": "MEC", "default_currency": "SAR", "country": "Saudi Arabia"}, "company_name"))
		self.assertEqual(buying.board()["lines"], [])
