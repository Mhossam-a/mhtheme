import frappe


def execute():
	"""New fields are empty on a site that already has the settings. The look starts on, as on a new site."""
	frappe.db.set_single_value("Mhtheme Settings", "check_before_submit", 1)
	frappe.db.set_single_value("Mhtheme Settings", "price_gap", 20)
	frappe.db.set_single_value("Mhtheme Settings", "font", "IBM Plex Sans Arabic")
