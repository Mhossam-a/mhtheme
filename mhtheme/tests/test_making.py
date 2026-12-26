import frappe
from frappe.utils import add_days, get_datetime, nowdate

from mhtheme import making
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase


class TestMaking(TradeCase):
	"""One work order, from the plan to the finished goods, and the jobs in the workshop."""

	def setUp(self):
		super().setUp()
		frappe.db.set_single_value("Manufacturing Settings", {"disable_capacity_planning": 1, "allow_overtime": 1})
		if frappe.get_meta("Manufacturing Settings").has_field("enable_operations_and_job_cards"):
			frappe.db.set_single_value("Manufacturing Settings", "enable_operations_and_job_cards", 1)
		places = frappe.get_all("Warehouse", {"company": self.company, "is_group": 0, "warehouse_type": ["is", "not set"]}, pluck="name", order_by="lft")
		self.shop, self.done = [w for w in places if w != self.warehouse][:2]
		self.product = self._make("Item", {"item_code": f"MADE-{self.item}", "item_name": "Test product", "item_group": frappe.db.get_value("Item", self.item, "item_group"), "stock_uom": "Nos", "is_stock_item": 1}, "item_code")

	def _bom(self, *operations):
		for name in operations:
			self._make("Workstation", {"workstation_name": f"Mh {name}", "hour_rate": 10}, "workstation_name")
			if not frappe.db.exists("Operation", f"Mh {name}"):
				frappe.get_doc({"doctype": "Operation", "name": f"Mh {name}", "workstation": f"Mh {name}"}).insert()
		frappe.get_doc({
			"doctype": "BOM", "item": self.product, "company": self.company, "quantity": 1, "currency": "SAR", "conversion_rate": 1, "with_operations": bool(operations),
			"transfer_material_against": "Work Order", "items": [{"item_code": self.item, "qty": 2, "source_warehouse": self.warehouse}],
			"operations": [{"operation": f"Mh {name}", "workstation": f"Mh {name}", "time_in_mins": 10} for name in operations],
		}).insert().submit()

	def _work(self, qty=5, start=0, due=5, submit=True):
		doc = frappe.get_doc(making.order_draft(self.product, qty))
		doc.update({"wip_warehouse": self.shop, "fg_warehouse": self.done, "source_warehouse": self.warehouse,
		            "planned_start_date": get_datetime(add_days(nowdate(), start)), "expected_delivery_date": add_days(nowdate(), due)})
		doc.insert()
		if submit:
			doc.submit()
		return doc

	def _line(self, name):
		return next((line for line in making.board()["lines"] if line["name"] == name), None)

	def _cards(self, order):
		return {c["operation"]: c for c in making.floor()["cards"] if c["order"] == order}

	def _move(self, order, purpose, qty):
		doc = frappe.get_doc(making.stock_draft(order, purpose, qty))
		doc.insert().submit()

	def test_from_the_plan_to_the_goods(self):
		self._bom()
		self._stock(10)
		order = self._work()
		step = self._line(order.name)["steps"]["materials"]
		self.assertEqual((step["stock"], step["action"]["kind"], step["action"]["qty"]), ("all", "start_making", 5))
		self._move(order.name, "Material Transfer for Manufacture", 5)
		line = self._line(order.name)
		self.assertEqual((line["current"], line["steps"]["work"]["state"], line["steps"]["output"]["action"]["qty"]), ("output", "skip", 5))
		self._move(order.name, "Manufacture", 3)
		step = self._line(order.name)["steps"]["output"]
		self.assertEqual((step["part"], step["action"]["qty"]), ({"done": 3, "of": 5}, 2))
		self._move(order.name, "Manufacture", 2)
		self.assertIsNone(self._line(order.name))
		self.assertEqual(making.lines("Work Order", order.name)[0]["steps"]["output"]["state"], "done")

	def test_materials_are_not_promised_twice(self):
		self._bom()
		self._stock(12)
		later, first = self._work(start=3), self._work(start=1)
		draft = self._work(start=0, submit=False)
		self.assertEqual(self._line(first.name)["steps"]["materials"]["stock"], "all")
		self.assertEqual(self._line(later.name)["steps"]["materials"]["lacks"], 1)
		# Ten for the first, two of the ten for the second, and none for the one that is only a plan.
		row = next(r for r in making.board()["missing"] if r["item"] == self.item)
		self.assertEqual((row["missing"], row["ask"], row["orders"]), (18, 18, [draft.name, first.name, later.name][:1] + [later.name]))
		request = making.missing_draft()
		self.assertEqual(next(r.qty for r in map(frappe._dict, request["items"]) if r.item_code == self.item), 8)

	def test_what_customers_wait_for(self):
		self._bom()
		goods, self.item = self.item, self.product
		sale = self._order(qty=6)
		self.item = goods
		row = next(r for r in making.board()["wanted"] if r["item"] == self.product)
		self.assertEqual((row["make"], row["sales"]), (6, [sale.name]))
		self._work(qty=4)
		self.assertEqual(next(r for r in making.board()["wanted"] if r["item"] == self.product)["make"], 2)

	def test_jobs_follow_each_other(self):
		self._bom("Cut", "Paint")
		self._stock(20)
		order = self._work()
		self.assertEqual(self._cards(order.name)["Mh Cut"]["for"], "materials")
		self._move(order.name, "Material Transfer for Manufacture", 5)
		cards = self._cards(order.name)
		self.assertEqual((cards["Mh Cut"]["state"], cards["Mh Paint"]["state"], cards["Mh Paint"]["before"]), ("ready", "waits", "Mh Cut"))
		cut = cards["Mh Cut"]["name"]
		making.job(cut, "start")
		self.assertEqual(self._cards(order.name)["Mh Cut"]["state"], "running")
		making.job(cut, "pause")
		self.assertEqual(self._cards(order.name)["Mh Cut"]["state"], "paused")
		self.assertRaises(frappe.ValidationError, making.job, cut, "end", good=9)
		making.job(cut, "end", good=4, lost=1)
		self.assertEqual(frappe.db.get_value("Job Card", cut, "docstatus"), 1)
		self.assertEqual(self._cards(order.name)["Mh Paint"]["state"], "ready")
		line = self._line(order.name)
		self.assertEqual((line["current"], line["steps"]["work"]["part"], line["steps"]["work"]["at"]), ("work", {"done": 1, "of": 2}, "Mh Paint"))

	def test_others_see_nothing(self):
		frappe.set_user(NEW_USER)
		self.assertFalse(making.available())
		self.assertRaises(frappe.PermissionError, making.board)
		self.assertRaises(frappe.PermissionError, making.floor)
