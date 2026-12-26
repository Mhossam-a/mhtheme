import json

import frappe
from frappe import _
from frappe.utils import cint

from mhtheme.theme import get_prefs

MAX_PINS = 12


@frappe.whitelist(methods=["POST"])
def save(density=None, essentials=None, pins=None, off=None):
	"""Saves only what is passed, for the user who is signed in."""
	prefs = get_prefs()
	if density is not None:
		if density not in ("", "comfortable", "compact"):
			frappe.throw(_("Unknown spacing: {0}", context="Mhtheme").format(frappe.bold(frappe.utils.escape_html(density))))
		prefs["density"] = density
	if off is not None:
		prefs["off"] = cint(off)
	if essentials is not None:
		prefs["essentials"] = [str(d)[:140] for d in frappe.parse_json(essentials)][:100]
	if pins is not None:
		pins = [_clean_pin(p) for p in frappe.parse_json(pins)]
		if len(pins) > MAX_PINS:
			frappe.throw(_("You can pin up to {0} pages. Unpin one first.", context="Mhtheme").format(MAX_PINS))
		prefs["pins"] = pins
	frappe.defaults.set_user_default("mhtheme_prefs", json.dumps(prefs, ensure_ascii=False))
	return prefs


def _clean_pin(pin):
	return {
		"label": str(pin.get("label") or "")[:140],
		"route": [str(part)[:300] for part in (pin.get("route") or [])][:6],
	}


def forget_everyone():
	"""Uninstalling leaves nothing behind, not even the choices each user made."""
	frappe.db.delete("DefaultValue", {"defkey": "mhtheme_prefs"})
