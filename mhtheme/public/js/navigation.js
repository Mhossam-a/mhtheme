import { boot, prefs, save_prefs, esc, icon, remember } from "./core";
import { __ } from "./text";

export function setup_navigation() {
	mount();
	render_pins();
	$(document).on("page-change", on_page_change);
	$(document).on("form-refresh", (e, frm) => {
		if (!frm.is_new()) remember(frm.doctype, frm.docname, frm.get_title?.() || frm.docname);
		refresh_star();
	});
	on_page_change();
}

// Runs before the desk reads the address. Moving after that races the home screen, which can win.
export function open_home_first() {
	const root = window.location.pathname.match(/^\/(app|desk)\/?$/);
	if (boot.open_home && root && !window.location.hash && !window.location.search) {
		window.history.replaceState(null, "", `/${root[1]}/mh-home`);
	}
}

// Version 16 has a sidebar that stays on every page. Version 15 has a bar at the top instead.
function mount() {
	const home = `<a class="mh-nav-home" href="/${boot.version >= 16 ? "desk" : "app"}/mh-home">
		${icon("home")}<span>${__("Home")}</span></a>`;
	if (boot.version >= 16) {
		$(".standard-items-band").first().prepend(`<div class="mh-nav">${home}<div class="mh-pins"></div></div>`);
	} else {
		$(".navbar .navbar-collapse").first().before(`<div class="mh-nav">${home}<div class="mh-pins"></div></div>`);
	}
}

function current_place() {
	const route = frappe.get_route() || [];
	const [view, doctype, name] = route;
	if (view === "Form" && name && !String(name).startsWith("new-")) {
		const title = window.cur_frm?.docname === name ? cur_frm.get_title?.() : null;
		return { label: strip_html(title || name), route: route.slice(0, 3) };
	}
	if (view === "List" && doctype) return { label: __(doctype), route: route.slice(0, 3) };
	if (view === "query-report" && doctype) return { label: __(doctype), route: route.slice(0, 2) };
	if (view === "Workspaces" && doctype) return { label: __(route[route.length - 1]), route };
	return null;
}

const same = (a, b) => a.join("/") === b.join("/");

function on_page_change() {
	$(".mh-nav-home").toggleClass("active", frappe.get_route()?.[0] === "mh-home");
	// The title is drawn after the event.
	setTimeout(refresh_star, 60);
}

function refresh_star() {
	const place = current_place();
	const $head = $(frappe.container?.page).find(".page-head .title-area").first();
	let $star = $head.children(".mh-star");
	if (!place) return $star.remove();
	if (!$star.length) {
		$star = $(`<button type="button" class="mh-star btn-reset">${icon("pin")}</button>`)
			.on("click", toggle_pin)
			.appendTo($head);
	}
	const pinned = prefs.pins.some((p) => same(p.route, place.route));
	const label = pinned ? __("Unpin this page") : __("Pin this page");
	$star.attr({ "aria-pressed": pinned, "aria-label": label, title: label });
	$(".mh-pin").each((i, el) => el.classList.toggle("active", same($(el).data("route"), place.route)));
}

function toggle_pin() {
	const place = current_place();
	if (!place) return;
	const before = prefs.pins;
	const pins = before.some((p) => same(p.route, place.route))
		? before.filter((p) => !same(p.route, place.route))
		: [...before, place];
	save_prefs({ pins }).catch(() => {
		prefs.pins = before;
		render_pins();
	});
	render_pins();
}

function render_pins() {
	const $pins = $(".mh-pins").empty();
	for (const pin of prefs.pins) {
		$(`<a class="mh-pin" href="${esc(frappe.router.make_url(pin.route))}" title="${esc(pin.label)}">
			${icon("pin")}<span>${esc(pin.label)}</span></a>`)
			.data("route", pin.route)
			.on("click", (e) => {
				if (e.ctrlKey || e.metaKey) return;
				e.preventDefault();
				frappe.set_route(pin.route);
			})
			.appendTo($pins);
	}
	refresh_star();
}
