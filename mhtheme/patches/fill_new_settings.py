import frappe


def execute():
	"""A site that already has the settings gets the values that new ones start with."""
	for field, value in {"start_page": "Today", "default_view": "Essential fields", "default_density": "Comfortable"}.items():
		if not frappe.db.get_single_value("Mhtheme Settings", field):
			frappe.db.set_single_value("Mhtheme Settings", field, value)
