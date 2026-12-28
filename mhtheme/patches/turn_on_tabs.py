import frappe


def execute():
	"""A new tick box is empty on a site that already has the settings, and both of these start ticked."""
	for field in ("show_tabs", "use_motion"):
		frappe.db.set_single_value("Mhtheme Settings", field, 1)
