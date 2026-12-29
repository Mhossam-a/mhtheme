// Every app of this site and what is in it, one press away from any page. ERPNext shows them on a page of their
// own, and its rail only has the sections of the app that is open.
import { esc } from "./core";
import { module_picture, picture } from "./icons";
import { __ } from "./text";

// An app that puts itself in the rail of another one, as the additions to Frappe HR do, is found there.
export function all_apps() {
	const { sidebar } = frappe.app;
	const on_screen = frappe.utils.get_apps_screen_apps();
	return on_screen.map((app) => ({ app, title: window.__(app.app_title || app.app_name), logo: frappe.utils.app_logo(app).icon, parts: parts_of(app, sidebar) }));
}

function parts_of(app, sidebar) {
	const entries = sidebar.collect_dock_entries(app).map((entry) => ({
		label: entry.label,
		icon: draw_icon(entry.module, entry.icon, entry.label),
		module: entry.module,
		open: () => (entry.link_type === "URL" ? go(entry.url) : sidebar.open_dock_entry(entry)),
	}));
	const seen = new Set(entries.map((e) => e.module));
	// What the app has beside its rail.
	const others = sidebar.navigable_app_modules(app).filter((m) => !seen.has(m)).map((m) => {
		const { label } = frappe.boot.module_sidebars[m];
		return { label: window.__(label || m), icon: draw_icon(m, frappe.get_module_icon(m), label || m), module: m, open: () => sidebar.open_module(m) };
	});
	return [...entries, ...others].filter((p) => p.label);
}

const draw_icon = (module, icon, label) => {
	const mine = module_picture(module);
	return mine ? picture(mine) : icon ? frappe.utils.icon(icon, "md") : frappe.utils.desktop_icon(label, "gray", "sm");
};

function go(route) {
	if (/^https?:/.test(route)) return window.open(route, "_blank", "noopener");
	if (frappe.app.sidebar.is_desk_route(route)) return frappe.set_route(route);
	window.location.href = route;
}

export const open_app = (app) => go(frappe.app.sidebar.app_landing_route(app) || "/desk/desktop");

let $box, back;

export function close_apps() {
	if (!$box) return;
	$box.remove();
	$box = null;
	document.removeEventListener("keydown", on_key, true);
	$(".mh-dock-apps").attr("aria-expanded", "false");
	back?.focus?.({ preventScroll: true });
}

export function open_apps(from) {
	if ($box) return close_apps();
	back = from;
	const apps = all_apps();
	const total = apps.reduce((n, a) => n + a.parts.length, 0);
	$box = $(`<div class="mh-apps-back"><div class="mh-apps" role="dialog" aria-modal="true" aria-label="${__("Apps")}">
		<header><h2>${__("Apps")}</h2>${total > 8 ? `<label>${picture("find")}<input type="search" autocomplete="off" placeholder="${__("Find an app or a section")}" aria-label="${__("Find an app or a section")}"></label>` : "<span></span>"}
			<button type="button" class="mh-apps-close" aria-label="${__("Close")}">${picture("close")}</button></header>
		<div class="mh-apps-list">${apps.map((a, n) => `<section data-app="${n}">
			<button type="button" class="mh-app" data-open><span class="mh-app-logo">${a.logo}</span><b dir="auto">${esc(a.title)}</b></button>
			<div>${a.parts.map((p, i) => `<button type="button" class="mh-part" data-part="${i}" ${module_picture(p.module) ? `data-mh-part="${frappe.scrub(p.module)}"` : ""}><i>${p.icon}</i><span>${esc(p.label)}</span></button>`).join("")}</div></section>`).join("")}
			<p class="mh-dim" hidden>${__("Nothing has this name.")}</p></div>
		<footer><button type="button" class="mh-link" data-page>${__("ERPNext's desktop")}</button></footer></div></div>`)
		.on("mousedown", (e) => e.target === $box[0] && close_apps())
		.on("click", ".mh-apps-close", close_apps)
		.on("click", "[data-page]", () => leave(() => frappe.set_route("desktop")))
		.on("click", "[data-open]", (e) => leave(() => open_app(app_of(e).app)))
		.on("click", "[data-part]", (e) => leave(app_of(e).parts[e.currentTarget.dataset.part].open))
		.on("input", "input", (e) => sift(e.target.value))
		.on("keydown", "input", (e) => {
			// The first one that is left is the one that was meant.
			if (e.key === "Enter") $box.find("[data-part]:visible, [data-open]:visible").filter((i, el) => !e.target.value || el.dataset.hit).first().trigger("click");
		})
		.appendTo(document.body);
	const app_of = (e) => apps[e.currentTarget.closest("[data-app]").dataset.app];
	document.addEventListener("keydown", on_key, true);
	$(".mh-dock-apps").attr("aria-expanded", "true");
	($box.find("input")[0] || $box.find("[data-open]")[0])?.focus({ preventScroll: true });
}

function leave(next) {
	back = null;
	close_apps();
	next();
}

const plain = (text) => text.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").trim();

function sift(text) {
	const wanted = plain(text);
	let any = false;
	$box.find("[data-app]").each((i, section) => {
		const own = plain($(section).find("[data-open]").text()).includes(wanted);
		let some = own;
		$(section).find("[data-part]").each((n, part) => {
			const hit = plain(part.textContent).includes(wanted);
			some ||= hit;
			part.hidden = !(own || hit);
			part.dataset.hit = hit ? 1 : "";
		});
		$(section).find("[data-open]")[0].dataset.hit = own ? 1 : "";
		section.hidden = !some;
		any ||= some;
	});
	$box.find(".mh-apps-list > p").prop("hidden", any);
}

function on_key(e) {
	if (e.key === "Escape") {
		e.preventDefault();
		e.stopPropagation();
		return close_apps();
	}
	if (e.key !== "Tab") return;
	const all = $box.find("button:visible, input:visible");
	const [first, last] = [all[0], all[all.length - 1]];
	if (document.activeElement === (e.shiftKey ? first : last)) {
		e.preventDefault();
		(e.shiftKey ? last : first).focus();
	}
}

// The first button of the rail. The logo above it leads to the page of the day.
export function patch_apps() {
	const { Dock } = frappe.ui;
	const { render_entries, render_logo } = Dock.prototype;
	Dock.prototype.render_entries = function (...args) {
		const out = render_entries.apply(this, args);
		const $apps = $(`<button type="button" class="dock-item mh-dock-apps" aria-haspopup="dialog" aria-expanded="false"><span class="dock-item-icon">${picture("more")}</span><span class="dock-item-label">${__("Apps")}</span></button>`);
		// ERPNext's own desktop, by the name people know it by. The logo leads to the page of the day instead.
		const $desktop = $(`<button type="button" class="dock-item mh-dock-desktop"><span class="dock-item-icon">${picture("desk")}</span><span class="dock-item-label">${__("Desktop")}</span></button>`);
		this.$items.prepend($apps.on("click", (e) => {
			e.stopPropagation();
			open_apps($apps[0]);
		}), $desktop.on("click", (e) => {
			e.stopPropagation();
			frappe.set_route("desktop");
		}));
		return out;
	};
	Dock.prototype.render_logo = function (...args) {
		const out = render_logo.apply(this, args);
		if (frappe.re_route[""] !== "mh-today") return out;
		// ERPNext names it after its page of apps, but the desk opens on the work of the day.
		this.$header.attr("aria-label", __("Today"));
		this.header_tooltip?.destroy?.();
		this.header_tooltip = new frappe.ui.Tooltip(this.$header[0], { text: __("Today"), side: "right", delay: 0, offset: 10, class: "es-tooltip--plain" });
		return out;
	};
	$(document).on("page-change", () => $box && leave(() => {}));
}
