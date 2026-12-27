import json

import frappe

from mhtheme import buying, order_page, palette, prefs, theme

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
		prefs.save(density="compact", all_fields=json.dumps(["Purchase Order"]))
		self.assertEqual(theme.get_prefs()["all_fields"], ["Purchase Order"])
		frappe.set_user("Administrator")
		self.assertNotEqual(theme.get_prefs()["density"], "compact")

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

	def _boot(self, lang="ar", label="Item"):
		before, frappe.local.lang = frappe.local.lang, lang
		self.addCleanup(setattr, frappe.local, "lang", before)
		return frappe._dict(
			dock={"erpnext": [{"link_to": "Selling", "title": frappe._("Selling")}]},
			module_sidebars={"Stock": {"label": frappe._("Stock"), "items": [{"label": frappe._(label), "link_to": "Item"}]}},
		)

	def test_better_names_are_for_languages_that_have_them(self):
		self.assertEqual(theme.get_terms("en"), {})
		self.assertEqual(theme.get_terms("../ar"), {})
		terms = theme.get_terms("ar")
		self.assertEqual(terms["Payment Entry"], "سند قبض أو صرف")
		self.assertTrue(all(k and v for k, v in terms.items()))

	def test_better_names_reach_the_sidebar(self):
		boot = self._boot()
		theme._better_terms(boot)
		self.assertEqual(boot.module_sidebars["Stock"]["items"][0]["label"], "الأصناف")

	def test_a_translation_of_the_site_stays(self):
		self.addCleanup(frappe.clear_cache)
		frappe.get_doc({"doctype": "Translation", "language": "ar", "source_text": "Warehouse", "translated_text": "المستودع"}).insert()
		boot = self._boot(label="Warehouse")
		terms = theme._better_terms(boot)
		self.assertNotIn("Warehouse", terms)
		self.assertIn("Payment Entry", terms)
		self.assertEqual(boot.module_sidebars["Stock"]["items"][0]["label"], "المستودع")

	def test_who_turned_the_theme_off_keeps_the_names_of_erpnext(self):
		frappe.set_user(NEW_USER)
		prefs.save(off=1)
		boot = self._boot()
		theme.extend_bootinfo(boot)
		self.assertNotIn("terms", boot.mhtheme)
