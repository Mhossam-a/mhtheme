import frappe


def execute():
	"""Buttons had the colour of their module, so nobody saw the scheme "Ink" that every site started with. Now the
	scheme is what colours them, and the one that sites start with is Cobalt."""
	if frappe.db.get_single_value("Mhtheme Settings", "scheme") == "Ink":
		frappe.db.set_single_value("Mhtheme Settings", "scheme", "Cobalt")
