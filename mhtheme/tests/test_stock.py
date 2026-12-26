import frappe
from frappe.utils import add_days, nowdate

from mhtheme import stock
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase


class TestStock(TradeCase):
	"""Goods that come in, move, go out and are counted, on the company that the selling tests use."""

	def setUp(self):
		super().setUp()
		places = frappe.get_all("Warehouse", {"company": self.company, "is_group": 0, "warehouse_type": ["is", "not set"]}, pluck="name", order_by="lft")
		self.other = next(w for w in places if w != self.warehouse)

	def _request(self, kind="Material Transfer", qty=4, due=-2):
		doc = frappe.get_doc({
			"doctype": "Material Request", "company": self.company, "material_request_type": kind,
			"transaction_date": add_days(nowdate(), min(due, 0)), "schedule_date": add_days(nowdate(), due),
			"items": [{"item_code": self.item, "qty": qty, "schedule_date": add_days(nowdate(), due), "warehouse": self.other,
			           "from_warehouse": self.warehouse if kind == "Material Transfer" else None}],
		}).insert()
		doc.submit()
		return doc

	def _lane(self, lane, name):
		return next((line for line in stock.board()["lanes"][lane] if line["name"] == name), None)

	def _row(self, **args):
		return next((r for r in stock.shelf(text=self.item, **args)["rows"] if r["item"] == self.item), None)

	def test_an_order_waits_at_the_door_until_it_left(self):
		from erpnext.selling.doctype.sales_order.sales_order import make_delivery_note

		order = self._order()
		line = self._lane("going", order.name)
		self.assertEqual(line["steps"]["delivery"]["stock"], "none")
		# The seller is told to ask for goods. The one at the door can still deliver.
		self.assertEqual(line["steps"]["delivery"]["action"]["kind"], "deliver")
		self._stock(10)
		make_delivery_note(order.name).insert().submit()
		self.assertIsNone(self._lane("going", order.name))

	def test_a_request_moves_goods_and_its_draft_is_not_shown_twice(self):
		from erpnext.stock.doctype.material_request.material_request import make_stock_entry

		self._stock(10)
		request = self._request()
		line = self._lane("moving", request.name)
		self.assertEqual((line["late"], line["kind"], line["steps"]["move"]["action"]["kind"]), (2, "transfer", "move"))
		self.assertTrue(line["source"] and line["target"])

		draft = make_stock_entry(request.name).insert()
		line = self._lane("moving", request.name)
		self.assertEqual(line["steps"]["move"]["action"], {"kind": "finish", "doctype": "Stock Entry", "name": draft.name})
		self.assertIsNone(self._lane("moving", draft.name))

		draft.submit()
		self.assertIsNone(self._lane("moving", request.name))
		row = self._row()
		self.assertEqual((row["at"][self.warehouse], row["at"][self.other], row["total"]), (6, 4, 10))

	def test_goods_on_the_way_wait_for_their_arrival(self):
		from erpnext.stock.doctype.stock_entry.stock_entry import make_stock_in_entry

		self._stock(5)
		way = self._make("Warehouse", {"warehouse_name": "Test Transit", "company": self.company, "warehouse_type": "Transit"}, "warehouse_name")
		draft = frappe.get_doc(stock.move_draft(self.item, self.warehouse))
		draft.add_to_transit = 1
		draft.items[0].update({"qty": 5, "t_warehouse": way})
		draft.insert().submit()
		line = self._lane("moving", draft.name)
		self.assertEqual((line["kind"], line["steps"]["move"]["action"]["kind"]), ("transit", "arrive"))
		arrival = make_stock_in_entry(draft.name)
		arrival.items[0].t_warehouse = self.other
		arrival.insert()
		self.assertEqual(self._lane("moving", draft.name)["steps"]["move"]["action"]["kind"], "finish")
		arrival.submit()
		self.assertIsNone(self._lane("moving", draft.name))

	def test_a_count_corrects_only_what_differs(self):
		self._stock(10)
		seen = stock.count(self.warehouse)
		self.assertEqual(next(r["qty"] for r in seen["rows"] if r["item"] == self.item), 10)
		self.assertIsNone(stock.count_draft(self.warehouse, {self.item: 10}))
		self.assertRaises(frappe.ValidationError, stock.count_draft, self.warehouse, {self.item: -1})

		doc = frappe.get_doc(stock.count_draft(self.warehouse, {self.item: 7}))
		self.assertEqual((doc.items[0].current_qty, doc.items[0].qty), (10, 7))
		doc.insert().submit()
		self.assertEqual(self._row()["total"], 7)
		place = next(p for p in stock.to_count()["places"] if p["name"] == self.warehouse)
		self.assertEqual(str(place["last"]), nowdate())

	def test_an_item_found_where_none_is_recorded_gets_its_cost_from_elsewhere(self):
		self._stock(10)
		doc = frappe.get_doc(stock.count_draft(self.other, {self.item: 2}))
		self.assertEqual((doc.items[0].valuation_rate, doc.items[0].current_qty), (10, 0))
		doc.insert().submit()
		self.assertEqual(self._row()["total"], 12)

	def test_items_that_run_out_come_first(self):
		self._stock(3)
		self.assertIsNone(self._row()["short"])
		item = frappe.get_doc("Item", self.item)
		item.append("reorder_levels", {"warehouse": self.warehouse, "warehouse_reorder_level": 5, "warehouse_reorder_qty": 20, "material_request_type": "Purchase"})
		item.save()
		short = self._row(low=1)["short"]
		self.assertEqual((short["why"], short["level"], short["ask"]), ("level", 5, 20))
		self.assertIn(self.item, [r["item"] for r in stock.shelf(low=1)["rows"]])
		draft = frappe.get_doc(stock.ask_draft(self.item, self.warehouse, short["ask"])).insert()
		self.assertEqual((draft.items[0].qty, draft.items[0].warehouse), (20, self.warehouse))

		# Promised beyond what is there and coming.
		self._order(qty=8)
		short = self._row()["short"]
		self.assertEqual((short["why"], short["missing"]), ("promised", 5))

	def test_an_item_is_found_by_its_barcode(self):
		item = frappe.get_doc("Item", self.item)
		code = frappe.generate_hash(length=10)
		item.append("barcodes", {"barcode": code})
		item.save()
		self.assertEqual([r["item"] for r in stock.find_items(code)], [self.item])

	def test_someone_outside_the_warehouse_gets_nothing(self):
		frappe.set_user(NEW_USER)
		self.assertFalse(stock.available())
		for call in (stock.board, stock.shelf, stock.to_count, stock.reports, lambda: stock.count(self.warehouse),
		             lambda: stock.count_draft(self.warehouse, {self.item: 1}), lambda: stock.move_draft(self.item, self.warehouse)):
			self.assertRaises(frappe.PermissionError, call)

	def test_a_storekeeper_moves_but_does_not_count(self):
		self._stock(5)
		user = "storekeeper@example.com"
		if not frappe.db.exists("User", user):
			frappe.get_doc({"doctype": "User", "email": user, "first_name": "Store", "send_welcome_email": 0, "roles": [{"role": "Stock User"}]}).insert(ignore_permissions=True)
		frappe.set_user(user)
		frappe.defaults.set_user_default("company", self.company)
		self.assertFalse(stock.to_count()["may"])
		self.assertRaises(frappe.PermissionError, stock.count_draft, self.warehouse, {self.item: 1})
		self.assertEqual(stock.move_draft(self.item, self.warehouse)["items"][0]["s_warehouse"], self.warehouse)
