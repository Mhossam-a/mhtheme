"""Builds every colour of the theme from one brand colour.

The maths is done in OKLCH, where equal steps look equal, so a brand colour a company types in
gets the same readable contrast as the ones that ship with the theme.
"""

import math
import re

# The colour of buttons and links, and the ground that goes with it. All of them are light: a dark fill is heavy on a page
# that is open all day. The signal marks where you are and what needs you, nothing else.
SCHEMES = {"Cobalt": "#2F6BEB", "Sky": "#0E7DAB", "Slate": "#5F7190", "Sand": "#96692F"}
GROUNDS = {"Cobalt": "#F5F5F3", "Sky": "#F2F6F8", "Slate": "#F4F5F7", "Sand": "#F8F5EF"}
DEFAULT_SCHEME = "Cobalt"
SIGNAL, ON_SIGNAL = "#FF4B33", "#14171F"
WHITE = "#FFFFFF"

LIGHT_RAMP = {
	50: 0.978, 100: 0.96, 200: 0.925, 300: 0.885, 400: 0.79, 500: 0.62,
	600: 0.525, 700: 0.425, 800: 0.33, 900: 0.235, 950: 0.19,
}  # fmt: skip
# Frappe reverses the greys in dark mode, and versions 15 and 16 do it differently.
DARK_RAMP_16 = {
	50: 0.97, 100: 0.89, 200: 0.77, 300: 0.7, 400: 0.6, 450: 0.46, 500: 0.4,
	600: 0.35, 700: 0.3, 800: 0.275, 900: 0.245, 950: 0.21,
}  # fmt: skip
DARK_RAMP_15 = {
	50: 0.97, 100: 0.93, 200: 0.87, 300: 0.77, 400: 0.69, 500: 0.56,
	600: 0.43, 700: 0.35, 800: 0.285, 900: 0.22, 950: 0.19,
}  # fmt: skip


def is_hex(value):
	return bool(re.fullmatch(r"#[0-9a-fA-F]{6}", value or ""))


def _to_linear(c):
	return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _to_srgb(c):
	return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def hex_to_oklch(value):
	r, g, b = (_to_linear(int(value[i : i + 2], 16) / 255) for i in (1, 3, 5))
	l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
	m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
	s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
	lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
	a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
	b2 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
	return lightness, math.hypot(a, b2), math.degrees(math.atan2(b2, a)) % 360


def oklch_to_hex(lightness, chroma, hue):
	"""Reduces the chroma until the colour exists in sRGB."""
	while True:
		a, b = chroma * math.cos(math.radians(hue)), chroma * math.sin(math.radians(hue))
		l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
		m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
		s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
		rgb = (
			4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
			-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
			-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
		)
		if chroma <= 0.001 or all(-0.0005 <= c <= 1.0005 for c in rgb):
			break
		chroma -= 0.002
	return "#" + "".join(f"{round(_to_srgb(min(max(c, 0), 1)) * 255):02X}" for c in rgb)


def contrast(one, two):
	def luminance(value):
		r, g, b = (_to_linear(int(value[i : i + 2], 16) / 255) for i in (1, 3, 5))
		return 0.2126 * r + 0.7152 * g + 0.0722 * b

	high, low = sorted((luminance(one), luminance(two)), reverse=True)
	return (high + 0.05) / (low + 0.05)


def _until_readable(lightness, chroma, hue, against, target, step):
	color = oklch_to_hex(lightness, chroma, hue)
	while contrast(color, against) < target and 0.05 < lightness < 0.98:
		lightness += step
		color = oklch_to_hex(lightness, chroma, hue)
	return color, lightness


def readable(color):
	"""The colour itself, or a darker one of the same hue when white words on it would be hard to read."""
	return color if contrast(color, WHITE) >= 5.2 else _until_readable(*hex_to_oklch(color), WHITE, 5.2, -0.01)[0]


def build(scheme=DEFAULT_SCHEME, custom_brand=None, major=16):
	"""Returns {"light": {...}, "dark": {...}} of CSS variables."""
	base = custom_brand if is_hex(custom_brand) else SCHEMES.get(scheme) or SCHEMES[DEFAULT_SCHEME]
	lightness, chroma, hue = hex_to_oklch(base)
	tint = min(chroma, 0.07) / 0.07
	brand, lb = _until_readable(min(lightness, 0.6), chroma, hue, WHITE, 4.6, -0.01)
	select = oklch_to_hex(0.94, min(chroma, 0.032), hue)
	brand_ink = _until_readable(lb, chroma, hue, select, 4.8, -0.01)[0]
	# A black button turns into a light one in dark mode. A coloured one keeps its colour.
	start = 0.72 if chroma > 0.04 else 0.92
	brand_dark, ld = _until_readable(start, min(chroma, 0.13), hue, "#1B1D22", 6.5, 0.01)
	hover = 0.05 if lb > 0.3 else -0.1

	def grey(value, paper=False):
		"""Nearly without colour: warm on the light theme, where the ground is, and cool on the dark one."""
		return oklch_to_hex(value, 0.004, 100) if paper else oklch_to_hex(value, 0.006, 270)

	signal = {"--mh-signal": SIGNAL, "--mh-on-signal": ON_SIGNAL}
	light = {
		**signal,
		"--mh-shell": WHITE,
		"--mh-shell-raised": grey(0.965),
		"--mh-shell-line": grey(0.93),
		"--mh-shell-ink": grey(0.21),
		"--mh-shell-ink-dim": grey(0.48),
		"--mh-brand": brand,
		"--mh-brand-hover": oklch_to_hex(lb - hover, chroma, hue),
		"--mh-brand-press": oklch_to_hex(lb - 1.6 * hover, chroma, hue),
		"--mh-on-brand": WHITE,
		"--mh-brand-ink": brand_ink,
		"--mh-brand-soft": oklch_to_hex(0.965, min(chroma, 0.014), hue),
		"--mh-brand-line": oklch_to_hex(0.84, min(chroma, 0.055), hue),
		# The frame holds the menu, the tabs and the ground under cards. What people read stands on white.
		# It is a warm grey, close to paper, so white sheets stand out on it without lines around them.
		"--mh-frame": GROUNDS[DEFAULT_SCHEME] if is_hex(custom_brand) else GROUNDS.get(scheme) or GROUNDS[DEFAULT_SCHEME],
		# What is chosen: a tab, a state of a list, the step that is next.
		"--mh-select": select,
		# A box is for writing in. What is closed has none.
		# Pictures and finished work are one quiet blue, so the only strong colours are the step to take and what is late.
		"--mh-navy": oklch_to_hex(0.53, min(chroma, 0.11), hue),
		"--mh-tile": oklch_to_hex(0.935, min(chroma, 0.026), hue),
		"--mh-done": oklch_to_hex(0.55, min(chroma, 0.055), hue),
		"--mh-done-line": oklch_to_hex(0.8, min(chroma, 0.04), hue),
		"--mh-field": "#F4F4F1",
		"--mh-field-line": "#DDDDD8",
		"--mh-canvas": WHITE,
		"--mh-sheet": WHITE,
		"--mh-panel": "#FAFAF8",
		"--mh-ink": "#141518",
		"--mh-ink-mid": grey(0.36),
		"--mh-ink-dim": grey(0.44),
		"--mh-ink-label": grey(0.32),
		"--mh-line-strong": "#A3A39D",
		"--mh-line": "#E3E3DE",
		"--mh-line-soft": "#ECECE8",
		"--mh-shadow": "0 0 #0000",
		"--mh-shadow-lift": f"0 2px 6px #14171F14, 0 18px 40px -12px #14171F38",
		**{f"--gray-{k}": grey(v, paper=True) for k, v in LIGHT_RAMP.items()},
	}
	ramp = DARK_RAMP_16 if major >= 16 else DARK_RAMP_15
	page = ramp[950] if major >= 16 else ramp[900]
	dark = {
		**signal,
		"--mh-shell": grey(page),
		"--mh-shell-raised": grey(page + 0.07),
		"--mh-shell-line": grey(page + 0.1),
		"--mh-shell-ink": grey(0.93),
		"--mh-shell-ink-dim": grey(0.76),
		"--mh-brand": brand_dark,
		"--mh-brand-hover": oklch_to_hex(min(ld + 0.05, 0.95), min(chroma, 0.13), hue),
		"--mh-brand-press": oklch_to_hex(ld - 0.06, min(chroma, 0.13), hue),
		"--mh-on-brand": oklch_to_hex(0.2, 0.03, hue),
		"--mh-brand-ink": brand_dark,
		"--mh-brand-soft": oklch_to_hex(0.32, min(chroma, 0.04), hue),
		"--mh-brand-line": oklch_to_hex(0.45, min(chroma, 0.055), hue),
		"--mh-frame": grey(page - 0.035),
		"--mh-select": oklch_to_hex(0.34, min(chroma, 0.055), hue),
		"--mh-navy": oklch_to_hex(0.84, min(chroma, 0.05), hue),
		"--mh-tile": oklch_to_hex(0.33, min(chroma, 0.045), hue),
		"--mh-done": oklch_to_hex(0.7, min(chroma, 0.05), hue),
		"--mh-done-line": oklch_to_hex(0.48, min(chroma, 0.04), hue),
		"--mh-field": grey(page - 0.02),
		"--mh-field-line": grey(0.36),
		"--mh-canvas": grey(page + 0.02),
		"--mh-sheet": grey(page + 0.02),
		"--mh-panel": grey(page + 0.035),
		"--mh-ink": grey(0.93),
		"--mh-ink-mid": grey(0.84),
		"--mh-ink-dim": grey(0.74),
		"--mh-ink-label": grey(0.82),
		"--mh-line-strong": grey(0.52),
		"--mh-line": grey(0.38),
		"--mh-line-soft": grey(0.31),
		"--mh-shadow": "0 0 #0000",
		"--mh-shadow-lift": "0 2px 6px #00000040, 0 18px 40px -12px #00000080",
		**{f"--gray-{k}": grey(v) for k, v in ramp.items()},
	}
	return {"light": light, "dark": dark}
