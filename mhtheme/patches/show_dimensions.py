import frappe


def execute():
	"""A new tick box is empty on a site that already has the settings, and this one starts ticked."""
	frappe.db.set_single_value("Mhtheme Settings", "show_dimensions", 1)
