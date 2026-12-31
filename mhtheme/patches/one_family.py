import frappe

from mhtheme import modules


def execute():
	"""The new field is empty on a site that already has the settings. One that chose its own colours keeps them."""
	settings = frappe.get_doc("Mhtheme Settings")
	look = modules.EACH if modules.each_its_own(settings) else modules.FAMILY
	frappe.db.set_single_value("Mhtheme Settings", "module_look", look)
