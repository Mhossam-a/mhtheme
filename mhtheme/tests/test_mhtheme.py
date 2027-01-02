import json

import frappe

from mhtheme import buying, login_art, modules, order_page, palette, prefs, theme
from mhtheme.patches import finish_install, turn_on_tabs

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
					self.assertGreaterEqual(palette.contrast(colors["--mh-ink-dim"], colors["--mh-frame"]), 4.5)
					self.assertGreaterEqual(palette.contrast(colors["--mh-signal"], colors["--mh-shell"]), 3)
					self.assertGreaterEqual(palette.contrast(colors["--mh-shell-ink-dim"], colors["--mh-shell"]), 4.5)

	def test_every_color_to_choose_is_light_and_readable(self):
		settings = frappe.get_doc("Mhtheme Settings")
		settings.update({"enabled": 1, "scheme": palette.DEFAULT_SCHEME, "custom_brand_color": ""}).save()
		css = theme.build_stylesheet()
		for scheme in palette.SCHEMES:
			light, dark = palette.build(scheme).values()
			with self.subTest(scheme=scheme):
				self.assertGreaterEqual(palette.contrast(light["--mh-brand"], light["--mh-on-brand"]), 4.5)
				self.assertLess(palette.contrast(light["--mh-brand"], "#FFFFFF"), 6)
				for colors in (light, dark):
					self.assertGreaterEqual(palette.contrast(colors["--mh-brand-ink"], colors["--mh-select"]), 4.5)
					self.assertGreaterEqual(palette.contrast(colors["--mh-ink-dim"], colors["--mh-frame"]), 4.5)
				# The one that the site has needs no rule of its own.
				self.assertEqual(f'html.mh[data-mh-scheme="{scheme}"]' in css, scheme != palette.DEFAULT_SCHEME)

	def test_a_person_chooses_only_what_there_is(self):
		self.assertEqual(prefs.save(scheme="Sand", font="Cairo")["scheme"], "Sand")
		self.assertEqual(theme.get_prefs()["font"], "Cairo")
		self.assertEqual(prefs.save(scheme='"]{}', font="Comic")["scheme"], "")
		self.assertEqual(theme.get_prefs()["font"], "")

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

	def test_a_module_takes_the_color_of_the_site(self):
		settings = frappe.get_doc("Mhtheme Settings")
		settings.module_look = modules.EACH
		settings.module_colors = json.dumps({"selling": "#0B6B8A", "people": "#FFE27A", "stock": modules.COLORS["stock"]})
		settings.save()
		css = theme.build_stylesheet()
		self.assertIn('html.mh[data-mh-module="selling"],', css)
		self.assertIn("--mh-hue:#0B6B8A", css)
		# White words are read on it, so a light colour becomes a darker one. The same colour as ours is not a choice.
		self.assertNotIn("#FFE27A", css)
		self.assertGreaterEqual(palette.contrast(modules.colors(settings)["people"], "#FFFFFF"), 4.5)
		self.assertNotIn("stock", modules.read(settings.module_colors))

	def test_pictures_are_one_family_unless_the_site_asks_for_more(self):
		settings = frappe._dict(module_look=modules.FAMILY, module_colors='{"selling": "#0B6B8A"}')
		self.assertEqual(modules.stylesheet(settings), "")
		brand = palette.build()["light"]["--mh-brand"]
		for color in modules.login_colors(settings, brand).values():
			self.assertGreaterEqual(palette.contrast(color, "#FFFFFF"), 3)
		# A site from before the choice, with colours of its own, keeps them.
		self.assertTrue(modules.each_its_own(frappe._dict(module_colors='{"selling": "#0B6B8A"}')))
		self.assertFalse(modules.each_its_own(frappe._dict(module_colors="")))

	def test_the_settings_can_be_made_from_nothing(self):
		"""Frappe does this while it installs the app."""
		settings = frappe.new_doc("Mhtheme Settings")
		settings.flags.ignore_mandatory = settings.flags.ignore_validate = True
		settings.save()
		self.assertEqual(settings.start_page, "Today")
		self.assertTrue(settings.enabled and settings.show_tabs and settings.show_dimensions)

	def test_an_install_that_stopped_halfway_is_finished(self):
		frappe.db.delete("Singles", {"doctype": "Mhtheme Settings"})
		frappe.clear_document_cache("Mhtheme Settings", "Mhtheme Settings")
		finish_install.execute()
		self.assertTrue(theme.get_settings().enabled)
		# Whoever turned the theme off keeps it off.
		frappe.db.set_single_value("Mhtheme Settings", "enabled", 0)
		finish_install.execute()
		self.assertEqual(frappe.db.get_singles_dict("Mhtheme Settings").enabled, "0")

	def test_the_accounts_are_split_by_the_dimensions_of_the_site(self):
		names = modules.dimensions()
		self.assertEqual(names[:2], ["cost_center", "project"])
		off = frappe.get_all("Accounting Dimension", {"disabled": 1}, pluck="fieldname")
		self.assertFalse(set(off) & set(names))

	def test_the_sign_in_page_shows_every_module_in_its_color(self):
		colors = modules.colors(frappe.get_doc("Mhtheme Settings"))
		art = login_art.picture(colors)
		for _x, _y, _w, _h, module, name in login_art.TILES:
			self.assertIn(colors[module].replace("#", "%23"), art)
			self.assertIn(name, login_art.drawings())
		# It stands inside url("...") in the stylesheet.
		self.assertEqual(art.count('"'), 2)

	def test_a_module_color_cannot_leave_the_stylesheet(self):
		for bad in ({"selling": "red;}"}, {"nothing": "#112233"}):
			settings = frappe.get_doc("Mhtheme Settings")
			settings.module_colors = json.dumps(bad)
			self.assertRaises(frappe.ValidationError, settings.save)

	def test_remarks_always_show_until_the_site_says_otherwise(self):
		settings = frappe.get_doc("Mhtheme Settings")
		settings.kept_fields = ""
		for doctype, fields in modules.kept_fields(settings).items():
			if frappe.db.exists("DocType", doctype):
				for field in fields:
					self.assertTrue(frappe.get_meta(doctype).has_field(field), f"{doctype}: {field}")
		settings.kept_fields = json.dumps({"Sales Invoice": ["po_no", "po_no", "no_such_field"], "No Such Document": ["x"]})
		settings.save()
		self.assertEqual(modules.kept_fields(settings), {"Sales Invoice": ["po_no"]})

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

	def test_a_status_reads_the_same_on_every_document(self):
		terms = theme._better_terms(self._boot())
		for word in ("Draft", "Submitted", "Cancelled", "Completed"):
			said = {v for k, v in terms.items() if k == word or k.startswith(f"{word}:") and k != f"{word}:Mhtheme"}
			self.assertEqual(said, {terms[word]}, word)
		self.assertIn("Draft:Stock Entry", terms)

	def test_who_turned_the_theme_off_keeps_the_names_of_erpnext(self):
		frappe.set_user(NEW_USER)
		prefs.save(off=1)
		boot = self._boot()
		theme.extend_bootinfo(boot)
		self.assertNotIn("terms", boot.mhtheme)

	def test_tabs_and_motion_follow_the_site_until_a_person_chooses(self):
		frappe.db.set_single_value("Mhtheme Settings", {"show_tabs": 0, "use_motion": 1})
		frappe.clear_document_cache("Mhtheme Settings")
		boot = self._boot()
		theme.extend_bootinfo(boot)
		self.assertEqual((boot.mhtheme["tabs"], boot.mhtheme["motion"]), (0, 1))
		self.assertEqual((boot.mhtheme["prefs"]["tabs"], boot.mhtheme["prefs"]["motion"]), ("", ""))
		self.assertEqual(prefs.save(tabs="on")["tabs"], "on")
		self.assertEqual(prefs.save(motion="off")["tabs"], "on")
		self.assertEqual(prefs.save(tabs="<b>")["tabs"], "")

	def test_a_site_that_updates_starts_with_tabs(self):
		frappe.db.set_single_value("Mhtheme Settings", {"show_tabs": 0, "use_motion": 0})
		turn_on_tabs.execute()
		self.assertTrue(frappe.db.get_single_value("Mhtheme Settings", "show_tabs"))
		self.assertTrue(frappe.db.get_single_value("Mhtheme Settings", "use_motion"))
