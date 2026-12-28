"""The picture beside the sign-in form: the modules of the desk, each in its own colour and with its own drawing.

It is built from the colours the site chose and from the drawings of the menu, so the page people see before
they sign in is made of what they meet behind it.
"""

import re
from pathlib import Path
from urllib.parse import quote

import frappe

UNIT = 120
WIDE, HIGH = 6, 6
# column, row, width, height, module, drawing
TILES = [
	(0, 0, 3, 2, "selling", "sell"),
	(3, 0, 3, 1, "stock", "stock"),
	(3, 1, 2, 2, "buying", "po"),
	(5, 1, 1, 1, "people", "hr"),
	(0, 2, 2, 2, "manufacturing", "mfg"),
	(2, 2, 1, 1, "quality", "quality"),
	(5, 2, 1, 2, "projects", "proj"),
	(2, 3, 3, 3, "accounts", "acc"),
	(0, 4, 2, 2, "assets", "asset"),
	(5, 4, 1, 2, "support", "support"),
]


def drawings():
	source = Path(frappe.get_app_path("mhtheme", "public", "js", "icons.js")).read_text(encoding="utf-8")
	return dict(re.findall(r"^\t(\w+): '(<path.+)',$", source, re.M))


def picture(colors):
	"""A CSS value. The tiles come in one after the other, once, and not for someone who asked for less motion."""
	shapes = drawings()
	parts = []
	for n, (x, y, w, h, module, name) in enumerate(TILES):
		size = 0.54 * UNIT * min(w, h)
		left, top = (x + w / 2) * UNIT - size / 2, (y + h / 2) * UNIT - size / 2
		parts.append(
			f'<g style="animation-delay:{n * 45}ms"><path fill="{colors[module]}" d="M{x * UNIT} {y * UNIT}h{w * UNIT}v{h * UNIT}h-{w * UNIT}z"/>'
			f'<g fill="#fff" transform="translate({left:g} {top:g}) scale({size / 24:g})">{shapes.get(name, "")}</g></g>'
		)
	style = (
		".a{opacity:.36}"
		"@media (prefers-reduced-motion:no-preference){svg>g{animation:i .5s cubic-bezier(.2,.7,.3,1) backwards}@keyframes i{from{opacity:0;transform:translateY(14px)}}}"
	)
	svg = (
		f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDE * UNIT} {HIGH * UNIT}" preserveAspectRatio="xMidYMid slice" shape-rendering="geometricPrecision">'
		f"<style>{style}</style>{''.join(parts)}</svg>"
	)
	return f'url("data:image/svg+xml,{quote(svg, safe=" =:/;,.()<>-")}")'
