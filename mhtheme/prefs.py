import json

import frappe
from frappe import _
from frappe.utils import cint

from mhtheme.theme import get_prefs


@frappe.whitelist(methods=["POST"])
def save(density=None, all_fields=None, off=None, tabs=None, motion=None):
	"""Saves only what is passed, for the user who is signed in."""
	prefs = get_prefs()
	if density is not None:
		if density not in ("", "comfortable", "compact"):
			frappe.throw(_("Unknown spacing: {0}", context="Mhtheme").format(frappe.bold(frappe.utils.escape_html(density))))
		prefs["density"] = density
	# Empty is what the site chose.
	for name, value in (("tabs", tabs), ("motion", motion)):
		if value is not None:
			prefs[name] = value if value in ("on", "off") else ""
	if off is not None:
		prefs["off"] = cint(off)
	if all_fields is not None:
		prefs["all_fields"] = [str(d)[:140] for d in frappe.parse_json(all_fields)][:100]
	frappe.defaults.set_user_default("mhtheme_prefs", json.dumps(prefs, ensure_ascii=False))
	return prefs


def forget_everyone():
	"""Uninstalling leaves nothing behind, not even the choices each user made."""
	frappe.db.delete("DefaultValue", {"defkey": "mhtheme_prefs"})
