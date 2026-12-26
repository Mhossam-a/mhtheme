import json

import frappe

from mhtheme import document_path, flow, order_page, palette, prefs, theme

try:
	from frappe.tests import IntegrationTestCase as TestCase
except ImportError:
	from frappe.tests.utils import FrappeTestCase as TestCase

NEW_USER = "mhtheme-test@example.com"


class TestMhtheme(TestCase):
	def setUp(self):
		if not frappe.db.exists("User", NEW_USER):
			user = frappe.new_doc("User")
			user.update({"email": NEW_USER, "first_name": "Test", "send_welcome_email": 0})
			user.append("roles", {"role": "Desk User"})
			user.insert(ignore_permissions=True)

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_every_brand_color_stays_readable(self):
		for brand in ("#FFD400", "#FFFFFF", "#000000", "#0000FF", "#E91E63", "#00FF88"):
			for mode, colors in palette.build(custom_brand=brand).items():
				with self.subTest(brand=brand, mode=mode):
					self.assertGreaterEqual(palette.contrast(colors["--mh-brand"], colors["--mh-on-brand"]), 4.5)
					self.assertGreaterEqual(palette.contrast(colors["--mh-ink-dim"], colors["--mh-canvas"]), 4.5)
					self.assertGreaterEqual(palette.contrast(colors["--mh-signal"], colors["--mh-shell"]), 3)
					self.assertGreaterEqual(palette.contrast(colors["--mh-shell-ink-dim"], colors["--mh-shell"]), 4.5)

	def test_login_text_cannot_leave_its_quotes(self):
		settings = frappe.get_doc("Mhtheme Settings")
		settings.enabled = 1
		settings.login_title = '"; } body { display: none } /*'
		settings.save()
		title = theme.build_stylesheet().split("--mh-login-title:")[1].split(";--mh-login-text")[0]
		self.assertEqual(title.count('"'), 2)
		self.assertNotIn("{", title)

	def test_turning_the_theme_off_clears_the_stylesheet(self):
		settings = frappe.get_doc("Mhtheme Settings")
		settings.enabled = 0
		settings.save()
		self.assertNotIn("--mh-brand", theme.build_stylesheet())

	def test_bad_brand_color_is_refused(self):
		settings = frappe.get_doc("Mhtheme Settings")
		settings.custom_brand_color = "red;}"
		self.assertRaises(frappe.ValidationError, settings.save)

	def test_preferences_belong_to_one_user(self):
		frappe.set_user(NEW_USER)
		prefs.save(density="compact", pins=json.dumps([{"label": "A", "route": ["List", "ToDo"], "junk": 1}]))
		self.assertEqual(theme.get_prefs()["pins"], [{"label": "A", "route": ["List", "ToDo"]}])
		frappe.set_user("Administrator")
		self.assertNotEqual(theme.get_prefs()["density"], "compact")

	def test_path_shows_nothing_without_permission(self):
		if not frappe.db.exists("DocType", "Sales Order"):
			self.skipTest("ERPNext is not installed")
		order = frappe.get_all("Sales Order", pluck="name", limit=1)
		if not order:
			self.skipTest("No sales orders on this site")
		self.assertTrue(document_path.get("Sales Order", order[0]))
		frappe.set_user(NEW_USER)
		self.assertIsNone(document_path.get("Sales Order", order[0]))

	def test_home_shows_only_what_the_user_may_read(self):
		frappe.set_user(NEW_USER)
		self.assertNotIn("sell", [a["key"] for a in flow.areas()])
		self.assertRaises(frappe.PermissionError, flow.threads, "sell")
		self.assertRaises(frappe.PermissionError, flow.station, "sell", "invoice")
		self.assertEqual(flow.search("SAL-ORD"), [])
		self.assertEqual(flow.mine()["tasks"], [])

	def test_home_refuses_unknown_names(self):
		self.assertRaises(frappe.PermissionError, flow.threads, "User")
		self.assertRaises(frappe.PermissionError, flow.station, "sell", "User")

	def test_every_document_is_in_one_thread(self):
		for area in flow.areas():
			if not area["stations"]:
				continue
			data = flow.threads(area["key"])
			for i, station in enumerate(data["stations"]):
				with self.subTest(area=area["key"], station=station["key"]):
					threads = [t for t in data["threads"] if t["station"] == i]
					self.assertEqual(sum(t.get("rest") or 1 for t in threads), station["count"])
					self.assertAlmostEqual(sum(t["value"] for t in threads), station["value"], 2)
					rows = flow.station(area["key"], station["key"])["rows"]
					self.assertAlmostEqual(sum(r["value"] for r in rows), station["value"], 2)
			open_threads = [t for t in data["threads"] if t["station"] < len(data["stations"]) - 1]
			self.assertAlmostEqual(sum(t["value"] for t in open_threads), data["open"], 2)
			self.assertAlmostEqual(sum(t["value"] for t in open_threads if t["days"] > 0), data["late"], 2)

	def test_an_order_counts_only_what_is_left_of_it(self):
		if not frappe.db.exists("DocType", "Sales Order"):
			self.skipTest("ERPNext is not installed")
		for row in flow.station("sell", "order")["rows"]:
			order = frappe.get_doc("Sales Order", row["name"])
			left = order.base_grand_total * (1 - order.per_delivered / 100)
			self.assertAlmostEqual(row["value"], left, 2)

	def test_the_rest_of_a_busy_station_is_joined(self):
		rows = [
			{"id": str(i), "station": i % 3, "value": 100 + i, "days": i % 2, "doctype": "X", "name": str(i)}
			for i in range(90)
		]
		out = flow._choose(rows, 3)
		self.assertLessEqual(len(out), flow.NAMED + 6)
		self.assertEqual(sum(t.get("rest") or 1 for t in out), 90)
		self.assertEqual(sum(t["value"] for t in out), sum(r["value"] for r in rows))

	def _order(self):
		if not frappe.db.exists("DocType", "Sales Order"):
			self.skipTest("ERPNext is not installed")
		name = frappe.get_all("Sales Order", {"docstatus": 1}, pluck="name", limit=1)
		if not name:
			self.skipTest("No sales orders on this site")
		return frappe.get_doc("Sales Order", name[0])

	def test_a_customer_link_opens_one_order_only(self):
		order = self._order()
		key = order_page.link(order.name)["url"].split("key=")[1]
		frappe.set_user("Guest")
		self.assertTrue(order_page.allowed(order, key))
		self.assertFalse(order_page.allowed(order, "wrong"))
		self.assertFalse(order_page.allowed(order, None))
		other = frappe.copy_doc(order)
		other.name = "another order"
		self.assertFalse(order_page.allowed(other, key))

	def test_a_customer_link_expires(self):
		order = self._order()
		key = order_page.link(order.name)["url"].split("key=")[1]
		frappe.db.set_value("Document Share Key", {"key": key}, "expires_on", "2020-01-01")
		self.assertFalse(order_page.allowed(order, key))

	def test_a_customer_link_needs_permission(self):
		order = self._order()
		frappe.set_user(NEW_USER)
		self.assertRaises(frappe.PermissionError, order_page.link, order.name)

	def test_theme_colors_need_the_df_class(self):
		settings = frappe.get_doc("Mhtheme Settings")
		settings.enabled = 1
		settings.save()
		self.assertNotIn(":root", theme.build_stylesheet())
