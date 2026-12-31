import glob

import frappe
from frappe.tests import UnitTestCase


class TestFonts(UnitTestCase):
	def test_windows_may_smooth_every_font_at_every_size(self):
		from fontTools.ttLib import TTFont

		files = glob.glob(frappe.get_app_path("mhtheme", "public", "fonts", "*", "*.woff2"))
		self.assertTrue(files)
		for file in files:
			ranges = TTFont(file)["gasp"].gaspRange
			self.assertTrue(all(flags & 8 for flags in ranges.values()), file)
