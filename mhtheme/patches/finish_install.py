import frappe


def execute():
	"""Versions 0.15 to 0.20 stopped halfway while they were installed on a site for the first time. The app was
	there with no settings, which reads as a theme that is off. Such a site gets the settings a new one starts with."""
	saved = frappe.db.get_singles_dict("Mhtheme Settings")
	if "enabled" in saved:
		return
	new = frappe.new_doc("Mhtheme Settings")
	new.start_page = "Today"
	for field in frappe.get_meta("Mhtheme Settings").get_valid_columns():
		if new.get(field) is not None and field not in saved and frappe.get_meta("Mhtheme Settings").has_field(field):
			frappe.db.set_single_value("Mhtheme Settings", field, new.get(field))
