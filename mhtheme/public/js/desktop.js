// ERPNext's desktop shows one picture for each app, and its rail is not on that page, so every section is two pages
// away. Here each app has its sections under its name, as icons that open them. Who arranged the icons of the desktop
// ("Desktop Icons" in Desktop Settings) keeps what they made of it, with the pictures of the theme.
import { all_apps, open_app } from "./apps";
import { esc } from "./core";
import { desktop_picture, module_picture, picture } from "./icons";

export function setup_desktop() {
	$(document).on("desktop_screen", (e, { desktop } = {}) => {
		if (!desktop?.wrapper || desktop.edit_mode || is_arranged(desktop)) return;
		// ERPNext's own icons stay when the sections can't be read.
		try {
			draw(desktop.wrapper);
		} catch (error) {
			console.error(error);
		}
	});
	draw_icons();
}

// `data` is the layout that this person saved. Without one the grid only repeats the apps.
const is_arranged = (desktop) => frappe.boot.desktop_page === "Desktop Icons" && Object.keys(desktop.data || {}).length > 0;

// The icons that people arrange are images, so the drawing goes in as one, in the colour of its module.
function draw_icons() {
	const { get_desktop_icon } = frappe.utils;
	if (!get_desktop_icon) return;
	frappe.utils.get_desktop_icon = function (label, ...rest) {
		const mine = desktop_picture(label);
		return mine ? image(mine) : get_desktop_icon.call(this, label, ...rest);
	};
}

function image({ name, part }) {
	const probe = $(`<i class="mh-probe" ${part ? `data-mh-part="${part}"` : ""} hidden></i>`).appendTo(document.body);
	const { backgroundColor, color } = getComputedStyle(probe[0]);
	probe.remove();
	const shape = $(picture(name)).html().replaceAll('class="a"', 'opacity=".5"');
	return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 54 54"><path fill="${backgroundColor}" d="M0 0h54v54H0z"/><g fill="${color}" transform="translate(13 13) scale(1.1667)">${shape}</g></svg>`)}`;
}

const tile = (key, icon, label, part = "") => `<button type="button" class="mh-tile" ${key} ${part}><i>${icon}</i><span dir="auto">${esc(label)}</span></button>`;

function draw($wrapper) {
	const apps = all_apps();
	const whole = apps.filter((a) => a.parts.length);
	if (!whole.length) return;
	// An app with one page of its own is an icon among the others of its kind.
	const single = apps.filter((a) => !a.parts.length);
	const $desk = $(`<div class="mh-desk">${whole.map((a) => `<section>
		<button type="button" class="mh-app" data-app="${apps.indexOf(a)}"><span class="mh-app-logo">${a.logo}</span><b dir="auto">${esc(a.title)}</b></button>
		<div>${a.parts.map((p, i) => tile(`data-app="${apps.indexOf(a)}" data-part="${i}"`, p.icon, p.label, module_picture(p.module) ? `data-mh-part="${frappe.scrub(p.module)}"` : "")).join("")}</div></section>`).join("")}
		${single.length ? `<section class="mh-single"><div>${single.map((a) => tile(`data-app="${apps.indexOf(a)}"`, `<span class="mh-app-logo">${a.logo}</span>`, a.title)).join("")}</div></section>` : ""}</div>`);
	$desk.on("click", "[data-app]", (e) => {
		const { app, part } = e.currentTarget.dataset;
		return part === undefined ? open_app(apps[app].app) : apps[app].parts[part].open();
	});
	// ERPNext's grid stays under it, for who starts to arrange the icons.
	$wrapper.children(".icons-container").addClass("mh-under").before($desk);
}
