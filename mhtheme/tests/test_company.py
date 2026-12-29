import json

import frappe

from mhtheme import company
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase


class TestCompany(TradeCase):
	"""A draft that goes to another company takes nothing of the first one along."""

	def setUp(self):
		super().setUp()
		self.other = self._make("Company", {"company_name": "Mhtheme Other Co", "abbr": "MOC", "default_currency": "USD", "country": "Saudi Arabia"}, "company_name")

	def ask(self, **values):
		return company.strangers(self.other, json.dumps({frappe.unscrub(k): v for k, v in values.items()}))

	def of(self, name, field):
		return frappe.db.get_value("Company", name, field)

	def test_the_usual_account_of_the_other_company_takes_its_place(self):
		old = self.of(self.company, "default_income_account")
		found = self.ask(account=[old], cost_center=[self.of(self.company, "cost_center")])
		self.assertEqual(found["found"]["Account"], {old: self.of(self.other, "default_income_account")})
		self.assertEqual(found["found"]["Cost Center"], {self.of(self.company, "cost_center"): self.of(self.other, "cost_center")})

	def test_what_is_replaced_always_belongs_to_the_new_company(self):
		for doctype in ("Account", "Cost Center", "Warehouse"):
			names = frappe.get_all(doctype, {"company": self.company, "is_group": 0}, pluck="name", limit=0)
			found = company.strangers(self.other, json.dumps({doctype: names}))["found"][doctype]
			self.assertEqual(set(found), set(names))
			for new in filter(None, found.values()):
				self.assertEqual(frappe.db.get_value(doctype, new, "company"), self.other)

	def test_a_place_with_the_same_name_and_nothing_where_there_is_none(self):
		same = frappe.db.get_value("Warehouse", {"company": self.company, "warehouse_name": "Stores"})
		own = frappe.get_doc({"doctype": "Warehouse", "company": self.company, "warehouse_name": f"Only here {frappe.generate_hash(length=5)}"}).insert().name
		found = self.ask(warehouse=[same, own])["found"]["Warehouse"]
		self.assertEqual(found, {same: frappe.db.get_value("Warehouse", {"company": self.other, "warehouse_name": "Stores"}), own: None})

	def test_a_project_has_no_twin(self):
		project = frappe.get_doc({"doctype": "Project", "project_name": f"Test {frappe.generate_hash(length=6)}", "company": self.company}).insert().name
		self.assertEqual(self.ask(project=[project])["found"]["Project"], {project: None})

	def test_its_own_values_and_other_doctypes_are_left_alone(self):
		self.assertEqual(self.ask(cost_center=[self.of(self.other, "cost_center")]), {})
		self.assertEqual(company.strangers(self.other, json.dumps({"User": ["Administrator"], "Sales Invoice": ["x"]})), {})

	def test_a_user_who_may_not_see_the_company_gets_no_answer(self):
		frappe.set_user(NEW_USER)
		with self.assertRaises(frappe.PermissionError):
			self.ask(account=["x"])

	def test_last_prices_are_those_of_the_company_on_the_document(self):
		from mhtheme import buying, selling

		row = json.dumps([{"item_code": self.item}])
		self.assertEqual(buying.facts("Purchase Order", row, company=self.other), {})
		self.assertNotIn("price", selling.facts("Sales Order", row, party=self.customer, company=self.other)[0])
