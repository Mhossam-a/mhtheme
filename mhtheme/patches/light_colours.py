import frappe


def execute():
	"""The black buttons are gone with the other dark fills. Who had chosen them gets the calm grey."""
	if frappe.db.get_single_value("Mhtheme Settings", "scheme") == "Ink":
		frappe.db.set_single_value("Mhtheme Settings", "scheme", "Slate")
