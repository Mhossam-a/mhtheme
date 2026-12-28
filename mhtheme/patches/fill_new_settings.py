import frappe


def execute():
	"""A site that already has the settings gets the values that new ones start with."""
	for field in ("start_page", "default_view", "default_density"):
		if not frappe.db.get_single_value("Mhtheme Settings", field):
			frappe.db.set_single_value("Mhtheme Settings", field, frappe.get_meta("Mhtheme Settings").get_field(field).default)
