import frappe
from frappe.utils import add_days, now_datetime, nowdate

from mhtheme import assets
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase

FIXER = "mh-fixer@example.com"


class TestAssets(TradeCase):
	"""One thing that is bought, handed over, broken and serviced."""

	def setUp(self):
		super().setUp()
		self.here, self.there = (self._make("Location", {"location_name": f"Mh {n}"}, "location_name") for n in ("Office", "Branch"))
		account = frappe.db.get_value("Account", {"company": self.company, "account_type": "Fixed Asset", "is_group": 0}) or frappe.get_doc(
			{"doctype": "Account", "account_name": "Mh Fixed", "account_type": "Fixed Asset", "company": self.company,
			 "parent_account": frappe.db.get_value("Account", {"company": self.company, "root_type": "Asset", "is_group": 1, "parent_account": ["is", "set"]})}).insert().name
		kind = "Mh Machines"
		if not frappe.db.exists("Asset Category", kind):
			frappe.get_doc({"doctype": "Asset Category", "asset_category_name": kind, "accounts": [{"company_name": self.company, "fixed_asset_account": account}]}).insert()
		if not frappe.db.exists("Item", "MH-MACHINE"):
			frappe.get_doc({"doctype": "Item", "item_code": "MH-MACHINE", "item_group": frappe.db.get_value("Item Group", {"is_group": 0}), "stock_uom": "Nos", "is_stock_item": 0, "is_fixed_asset": 1, "asset_category": kind}).insert()
		self.employee = frappe.get_doc({"doctype": "Employee", "first_name": "Keeper", "company": self.company, "gender": "Female", "date_of_birth": "1990-01-01", "date_of_joining": add_days(nowdate(), -300), "status": "Active"}).insert().name
		self.asset = frappe.get_doc({
			"doctype": "Asset", "item_code": "MH-MACHINE", "asset_name": "Mh Saw", "company": self.company, "location": self.here, "asset_type": "Existing Asset", "is_existing_asset": 1,
			"purchase_date": add_days(nowdate(), -30), "available_for_use_date": add_days(nowdate(), -30), "net_purchase_amount": 500, "gross_purchase_amount": 500, "asset_owner": "Company",
		}).insert()

	def _row(self):
		return next(a for a in assets.board()["assets"] if a["name"] == self.asset.name)

	def _move(self, place, employee=None):
		doc = frappe.get_doc(assets.move_draft(self.asset.name, place, employee))
		doc.insert().submit()
		return doc.purpose

	def test_it_is_moved_and_handed_over(self):
		self.assertEqual(self._row()["state"], "draft")
		self.assertIn(self.asset.name, [d["name"] for d in assets.board()["drafts"]])
		self.asset.submit()
		self.assertEqual((self._row()["place"], self._row()["value"]), (self.here, 500))
		self._move(self.there)
		self.assertEqual((self._row()["place"], self._row()["who"]), (self.there, None))
		self._move(self.there, self.employee)
		self.assertEqual((self._row()["place"], self._row()["who"]), (self.there, "Keeper"))
		self._move(self.here)
		self.assertEqual((self._row()["place"], self._row()["who"]), (self.here, None))
		self.assertRaises(frappe.ValidationError, assets.move_draft, self.asset.name, self.here)

	def test_broken_until_the_repair_is_confirmed(self):
		self.asset.submit()
		repair = frappe.get_doc({"doctype": "Asset Repair", "asset": self.asset.name, "company": self.company, "failure_date": add_days(now_datetime(), -3), "repair_status": "Pending", "description": "No power"}).insert()
		self.assertEqual(self._row()["state"], "broken")
		self.assertEqual(next(r for r in assets.board()["repairs"] if r["name"] == repair.name)["days"], 3)
		repair.update({"repair_status": "Completed", "completion_date": now_datetime()})
		repair.save()
		repair.submit()
		self.assertEqual(self._row()["state"], "")

	def test_a_technician_services_what_is_due(self):
		self.asset.submit()
		frappe.db.set_value("Asset", self.asset.name, "maintenance_required", 1)
		if not frappe.db.exists("User", FIXER):
			frappe.get_doc({"doctype": "User", "email": FIXER, "first_name": "Fixer", "send_welcome_email": 0, "roles": [{"role": "Manufacturing User"}]}).insert()
		team = self._make("Asset Maintenance Team", {"maintenance_team_name": "Mh Team", "company": self.company, "maintenance_team_members": [{"team_member": FIXER, "maintenance_role": "Manufacturing User"}]}, "maintenance_team_name")
		frappe.get_doc({"doctype": "Asset Maintenance", "asset_name": self.asset.name, "company": self.company, "maintenance_team": team, "asset_maintenance_tasks": [
			{"maintenance_task": "Oil", "maintenance_type": "Preventive Maintenance", "maintenance_status": "Planned", "start_date": add_days(nowdate(), -40), "periodicity": "Monthly", "next_due_date": add_days(nowdate(), -5), "assign_to": FIXER}]}).insert()
		log = frappe.db.get_value("Asset Maintenance Log", {"asset_name": self.asset.name, "docstatus": 0})
		frappe.db.set_value("Asset Maintenance Log", log, "due_date", add_days(nowdate(), -5))
		frappe.defaults.set_user_default("company", self.company, FIXER)
		with self.set_user(FIXER):
			board = assets.board()
			self.assertEqual((board["assets"], board["sees"]), ([], False))
			self.assertEqual(next(s for s in board["services"] if s["name"] == log)["what"], "Mh Saw")
			self.assertGreater(str(assets.serviced(log, "<b>Done</b>")), nowdate())
			self.assertNotIn(log, [s["name"] for s in assets.board()["services"]])

	def test_nobody_sees_without_permission(self):
		with self.set_user(NEW_USER):
			self.assertRaises(frappe.PermissionError, assets.board)
			self.assertRaises(frappe.PermissionError, assets.move_draft, self.asset.name, self.there)
