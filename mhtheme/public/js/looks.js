// The colours and the fonts to choose from, each shown as it is. For one person (appearance.js) and for the site (settings.js).
import { apply_look, boot, esc, prefs, save_prefs } from "./core";
import { __ } from "./text";

const SCHEME = { Cobalt: () => __("Blue"), Sky: () => __("Sky blue"), Slate: () => __("Grey"), Sand: () => __("Sand") };
const looks = boot.looks || { schemes: [], fonts: [] };

export const site_look = () => ({ scheme: looks.scheme, font: looks.font });

// What the site has is not a choice: whoever picks it follows the site when that changes.
export function pick_look(name, value) {
	prefs[name] = value === looks[name] ? "" : value;
	apply_look();
	return save_prefs({ [name]: prefs[name] });
}

function cards(name, title, options, now, pick) {
	return $(`<fieldset class="mh-pick is-${name}"><legend>${title}</legend><div>${options
		.map(({ value, label, show, style }) => `<button type="button" data-value="${esc(value)}" aria-pressed="${value === now}" style="${esc(style)}">${show}<span>${esc(label)}</span></button>`)
		.join("")}</div></fieldset>`).on("click", "button", (e) => pick(e.currentTarget.dataset.value));
}

export const scheme_cards = (now, pick) =>
	cards("scheme", __("Color"), looks.schemes.map((s) => ({ value: s.name, label: (SCHEME[s.name] || (() => s.name))(), show: "<i></i>", style: `--one: ${s.brand}; --ground: ${s.ground}` })), now, pick);

export const font_cards = (now, pick) =>
	cards("font", __("Font"), looks.fonts.map((f) => ({ value: f.name, label: f.name, show: `<b>${__("Sales invoice 1,250")}</b>`, style: `--face: "${f.family}"` })), now, pick);
