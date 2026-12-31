import frappe
from frappe import _
from frappe.model.document import Document

from mhtheme import modules, palette
from mhtheme.theme import CACHE_KEY


class MhthemeSettings(Document):
	def before_validate(self):
		# Not a default of the field: Frappe reads the default "Today" as today's date, and then refuses it.
		self.start_page = self.start_page or "Today"
		self.module_look = self.module_look or (modules.EACH if modules.each_its_own(self) else modules.FAMILY)

	def validate(self):
		if self.custom_brand_color and not palette.is_hex(self.custom_brand_color):
			frappe.throw(_("Write the brand color as six digits, for example #1C3FFF.", context="Mhtheme"))

		modules.check(self)

	def onload(self):
		self.set_onload("colors", modules.COLORS)
		self.set_onload("kept", modules.KEPT)

	def on_update(self):
		frappe.cache.delete_value(CACHE_KEY)
		frappe.clear_cache()
		# Someone who loads a page before the save is finished would put the old colours back in the cache.
		frappe.db.after_commit.add(lambda: frappe.cache.delete_value(CACHE_KEY))
