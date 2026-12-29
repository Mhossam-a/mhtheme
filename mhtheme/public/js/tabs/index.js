// Tabs for the pages that are open, so people go back to one where they left it: the same filters, the same
// place on the page, and whatever they typed in a document. ERPNext itself keeps a document that is not
// saved until the page is loaded again. The tabs show which ones those are, and never close one in silence.
import { boot, esc, prefs } from "../core";
import { picture } from "../icons";
import { moves } from "../motion";
import { __ } from "../text";
import { close_menu, open_menu } from "./menu";
import { setup_order } from "./order";
import { TODAY, is_outside, place } from "./places";
import { doc_of, drop, has_today, is_unsaved, make_room, read, tab_of, tabs, touch, would_lose, write } from "./store";

let $bar, $list, main, current, wanted, went_back;
const drawn = new Map();

export const tabs_on = () => (prefs.tabs ? prefs.tabs === "on" : !!boot.tabs);
export const apply_tabs = () => document.documentElement.setAttribute("data-mh-tabs", tabs_on() ? "on" : "off");

export function setup_tabs() {
	apply_tabs();
	main = document.querySelector(".main-section");
	if (!main) return;
	// The bar stands over the part that scrolls, not in it, so everything that sticks to the top of a page
	// stays where ERPNext put it.
	const $stage = $('<div class="mh-stage"></div>').insertBefore(main);
	$bar = $(`<nav class="mh-tabs" aria-label="${__("Open pages")}">
		<ul></ul>
		<button type="button" class="mh-tabs-all" aria-haspopup="menu" aria-label="${__("All open pages")}" title="${__("All open pages")}"><b></b>${picture("down")}</button></nav>`);
	$stage.append($bar, main);
	$list = $bar.find("ul");
	read();
	listen();
	setup_order($list[0], (order) => {
		tabs.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
		draw();
		write();
	});
	follow();
	arrange();
	let wide = 0;
	new ResizeObserver(([{ contentRect }]) => {
		if (Math.abs(contentRect.width - wide) < 1) return;
		wide = contentRect.width;
		fit();
	}).observe($bar[0]);
	document.fonts?.ready.then(fit);
}

function listen() {
	frappe.router.on("change", follow);
	window.addEventListener("popstate", () => (went_back = true), true);
	$(document)
		.on("page-change", shown)
		.on("form-refresh", (e, frm) => {
			const tab = frm?.doc && tab_of(`Form/${frm.doctype}/${frm.docname}`);
			if (!tab) return;
			Object.assign(tab, place(["Form", frm.doctype, frm.docname]));
			draw();
			write();
		})
		.on("dirty", ".page-container", () => draw())
		.on("rename", (e, doctype, old, name) => renamed(doctype, old, name));

	// Lists and reports write their filters in the address as they change.
	const { replaceState } = window.history;
	window.history.replaceState = function (...args) {
		const out = replaceState.apply(this, args);
		if (current && window.location.pathname === current.path) current.search = window.location.search;
		return out;
	};
	main.addEventListener("scroll", remember_scroll, { passive: true, capture: true });

	for (const event of ["pointerdown", "keydown"]) {
		document.addEventListener(event, (e) => e.isTrusted && e.target.closest?.(".form-layout, .modal .form-grid") && window.cur_frm && touch(cur_frm.docname), true);
	}
	window.addEventListener("beforeunload", (e) => {
		if (!tabs.some(would_lose)) return;
		e.preventDefault();
		e.returnValue = "";
	});
	// What cannot be opened any more has no tab.
	for (const name of ["show_not_found", "show_not_permitted"]) {
		const show = frappe[name];
		frappe[name] = function (...args) {
			const tab = tab_of(place()?.key);
			if (tab && !tab.fixed) forget(tab);
			return show.apply(this, args);
		};
	}
	const { delete_from_locals } = frappe.model;
	frappe.model.delete_from_locals = function (doctype, name) {
		const tab = tab_of(`Form/${doctype}/${name}`);
		if (tab) forget(tab);
		return delete_from_locals.call(this, doctype, name);
	};

	$bar.on("click", ".mh-tab a", (e) => {
		if (e.ctrlKey || e.metaKey || e.shiftKey) return;
		e.preventDefault();
		e.stopPropagation();
		go(of(e));
	})
		.on("click", ".mh-tab-close", (e) => close(of(e)))
		// The middle button closes, as in a browser. Without this it would first start to scroll.
		.on("mousedown", ".mh-tab", (e) => e.button === 1 && e.preventDefault())
		.on("auxclick", ".mh-tab", (e) => {
			if (e.button !== 1) return;
			e.preventDefault();
			close(of(e));
		})
		.on("contextmenu", ".mh-tab", (e) => {
			e.preventDefault();
			const box = e.currentTarget.getBoundingClientRect();
			// From the keyboard there is no point, so it opens under the tab.
			const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: box.left, y: box.bottom };
			one_menu(of(e), at, e.currentTarget.querySelector("a"));
		})
		.on("keydown", ".mh-tab", (e) => {
			if (e.key !== "Delete") return;
			e.preventDefault();
			close(of(e));
		})
		.on("click", ".mh-tabs-all", (e) => all_menu(e.currentTarget));
	$list[0].addEventListener("wheel", (e) => {
		if (!e.deltaY || e.deltaX || $list[0].scrollWidth <= $list[0].clientWidth) return;
		e.preventDefault();
		$list[0].scrollLeft += document.documentElement.dir === "rtl" ? -e.deltaY : e.deltaY;
	}, { passive: false });
	document.addEventListener("keydown", (e) => {
		const by = { PageUp: -1, PageDown: 1 }[e.key];
		if (!by || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !tabs_on() || !tabs.length || window.cur_dialog?.display) return;
		e.preventDefault();
		go(tabs[(tabs.indexOf(current) + by + tabs.length) % tabs.length]);
	});
}

const of = (e) => tab_of($(e.target).closest(".mh-tab")[0]?.dataset.key);

// ---- which tab the page on screen belongs to

function follow() {
	const route = frappe.get_route() || [];
	document.documentElement.classList.toggle("mh-no-tabs", !route[0] || is_outside(route[0]));
	const here = place(route);
	const { doctype, name } = here || {};
	// The address of a new document changes once more, to the name that ERPNext gives it for now.
	const passing = doctype && (name === "new" || (/^new-/.test(name) && !doc_of(here)) || frappe.model.new_names[name]);
	if (!here || passing) {
		current = null;
		return draw();
	}
	let tab = tab_of(here.key);
	if (!tab) {
		tab = {};
		// Next to the page it was opened from, where people look for it.
		const at = current ? tabs.indexOf(current) + 1 : 0;
		tabs.splice(at || tabs.length, 0, tab);
	}
	const { inside, ...rest } = here;
	// A document that is still on its way has no title yet, and the tab already has one.
	if (tab.label && doctype && !doc_of(here)) delete rest.label, delete rest.small;
	Object.assign(tab, rest, { used: Date.now() });
	if (inside) {
		tab.path ||= frappe.utils.get_form_link(doctype, name);
		tab.route ||= ["Form", doctype, name];
	} else {
		tab.path = window.location.pathname;
		tab.search = window.location.search;
		tab.route = route.slice();
	}
	current = tab;
	make_room(tab);
	draw();
	write();
	// Some pages write their title after they are shown.
	if (tab.icon === "page" && !doctype) setTimeout(() => current === tab && (Object.assign(tab, place()), draw(), write()), 700);
}

function renamed(doctype, old, name) {
	const tab = tab_of(`Form/${doctype}/${old}`);
	if (!tab) return;
	const same = tab_of(`Form/${doctype}/${name}`);
	if (same) drop(same);
	const before = tab.key;
	Object.assign(tab, { key: `Form/${doctype}/${name}`, name, route: ["Form", doctype, name], path: frappe.utils.get_form_link(doctype, name) });
	if (drawn.has(before)) drawn.set(tab.key, drawn.get(before)), drawn.delete(before);
	draw();
	write();
}

// ---- moving between them

export function go(tab) {
	if (!tab || (tab === current && place()?.key === tab.key && !place()?.inside)) return;
	// What was typed in a field reaches the document when the field is left.
	document.activeElement?.blur?.();
	wanted = { key: tab.key, scroll: tab.scroll };
	return frappe.set_route(tab.path + (tab.search || ""));
}

let last_key;
function shown() {
	const key = place()?.key;
	if (key === last_key || frappe.is_mobile()) return (last_key = key);
	last_key = key;
	const scroll = wanted && wanted.key === key ? wanted.scroll : went_back ? tab_of(key)?.scroll : null;
	wanted = went_back = null;
	// The pages share one scroll, so a new page would open as far down as the one before it.
	main.scrollTop = 0;
	if (scroll) return_to(scroll);
}

let returning;
function remember_scroll(e) {
	if (!current || returning || place()?.key !== current.key) return;
	const inner = e.target.classList?.contains("result-container");
	if (e.target !== main && !inner) return;
	current.scroll = { ...current.scroll, [inner ? "list" : "main"]: Math.round(e.target.scrollTop) };
}

// A list is drawn in steps, so its place is set again until it is all there. Whoever scrolls first wins.
function return_to(scroll) {
	clearInterval(returning);
	const start = Date.now();
	const stop = () => {
		clearInterval(returning);
		returning = null;
		for (const name of ["wheel", "pointerdown", "keydown", "touchstart"]) window.removeEventListener(name, stop, true);
	};
	const set = () => {
		if (scroll.main) main.scrollTop = scroll.main;
		const list = scroll.list && frappe.container.page.querySelector(".result-container");
		if (list) list.scrollTop = scroll.list;
		const there = Math.abs(main.scrollTop - (scroll.main || 0)) < 2 && (!scroll.list || (list && Math.abs(list.scrollTop - scroll.list) < 2));
		if (Date.now() - start > (there ? 900 : 3000)) stop();
	};
	returning = setInterval(set, 50);
	for (const name of ["wheel", "pointerdown", "keydown", "touchstart"]) window.addEventListener(name, stop, true);
	set();
}

// ---- closing

const latest = (without) => [...tabs].filter((t) => t !== without).sort((a, b) => b.used - a.used)[0];

export function close(tab) {
	if (!tab || tab.fixed) return;
	if (would_lose(tab)) return ask(tab);
	return leave(tab);
}

async function leave(tab, throw_away = is_unsaved(tab)) {
	const { doctype, name } = tab;
	const open = tab === current;
	forget(tab);
	if (open) {
		const next = latest(tab);
		await (next ? go(next) : frappe.set_route(has_today() ? TODAY : ""));
	}
	// Closed without saving means that it opens again as it was saved. Not before the form has let go of it.
	if (throw_away && doctype) {
		const frm = frappe.views.formview[doctype]?.frm;
		if (frm) window.removeEventListener("beforeunload", frm.beforeUnloadListener, { capture: true });
		if (window.locals[doctype]?.[name]) frm ? frappe.model.remove_from_locals(doctype, name) : frappe.model.clear_doc(doctype, name);
	}
}

function forget(tab) {
	drop(tab);
	if (current === tab) current = null;
	draw();
	write();
}

function ask(tab) {
	const dialog = new frappe.ui.Dialog({
		title: __("Save the changes before closing?"),
		primary_action_label: __("Save and close"),
		primary_action: () => {
			dialog.hide();
			save(tab);
		},
		secondary_action_label: __("Close without saving"),
		secondary_action: () => {
			dialog.hide();
			leave(tab, true);
		},
	});
	const name = doc_of(tab)?.__islocal ? tab.label : `${tab.kind} ${tab.name}`;
	dialog.$body.append(`<p class="mh-tabs-ask">${__("{0} has changes that are not saved. Closing without saving loses them.", [`<b><bdi>${esc(name)}</bdi></b>`])}</p>`);
	dialog.show();
}

// ERPNext saves the document that is on screen, and says there what is missing.
async function save(tab) {
	const { doctype } = tab;
	const ready = () => window.cur_frm?.doctype === doctype && cur_frm.docname === tab.name && frappe.container.page === cur_frm.parent;
	if (!ready()) {
		await go(tab);
		for (let i = 0; i < 60 && !ready(); i++) await new Promise((r) => setTimeout(r, 100));
		if (!ready()) return;
	}
	const frm = cur_frm;
	await Promise.resolve(frm.save(frm.doc.docstatus === 1 ? "Update" : undefined)).catch(() => {});
	if (!frm.is_dirty() && !frm.is_new()) leave(tab, false);
}

// Closing many at once never asks about each. What is not saved stays open.
function close_many(which) {
	const going = which.filter((t) => !t.fixed && !t.pinned);
	const stay = going.filter(would_lose);
	const closing = going.filter((t) => !stay.includes(t));
	const leaving = closing.includes(current) && current;
	for (const tab of closing) if (tab !== leaving) leave(tab);
	if (leaving) leave(leaving);
	// The page on screen can be one without a tab.
	else if (!current) go(latest());
	if (stay.length) frappe.show_alert({ message: stay.length === 1 ? __("One page stays open, because its changes are not saved.") : __("{0} pages stay open, because their changes are not saved.", [stay.length]), indicator: "orange" });
}

function pin(tab, on) {
	tab.pinned = on;
	arrange();
	draw();
	write();
}

// Today first, then the pinned ones.
function arrange() {
	const rank = (t) => (t.fixed ? 0 : t.pinned ? 1 : 2);
	tabs.sort((a, b) => rank(a) - rank(b));
}

function one_menu(tab, at, from) {
	const others = tabs.filter((t) => t !== tab && !t.fixed && !t.pinned);
	open_menu(at, [
		...(tab.fixed ? [] : [{ label: tab.pinned ? __("Unpin") : __("Pin"), run: () => pin(tab, !tab.pinned) }]),
		{ label: __("Open in a new window"), run: () => window.open(tab.path + (tab.search || ""), "_blank") },
		null,
		...(tab.fixed ? [] : [{ label: __("Close"), run: () => close(tab) }]),
		{ label: __("Close the others"), run: () => close_many(others) },
		{ label: __("Close all"), run: () => close_many(tabs.slice()) },
	], from);
}

function all_menu(button = $bar.find(".mh-tabs-all")[0], again) {
	if (document.querySelector(".mh-tabs-menu") && !again) return close_menu();
	const box = button.getBoundingClientRect();
	const rtl = document.documentElement.dir === "rtl";
	const wide = 320;
	const row = (t) => ({
		label: t.label, small: t.small, icon: t.icon, part: t.part, current: t === current, unsaved: is_unsaved(t), run: () => go(t),
		close_label: __("Close {0}", [t.label]),
		// The list opens again, because whoever tidies up closes more than one.
		close: t.fixed || t.pinned ? null : async () => {
			const asks = would_lose(t);
			await close(t);
			if (!asks && tabs.length > 1) all_menu(undefined, true);
		},
	});
	open_menu({ x: rtl ? box.left + wide : box.right - wide, y: box.bottom + 4 }, [
		...tabs.map(row),
		null,
		{ label: __("Close all"), run: () => close_many(tabs.slice()) },
	], button, __("Find an open page"));
}

// ---- drawing

// Each tab keeps its element, so a press, the focus and a movement are never cut off by a change elsewhere.
function draw() {
	if (!$list) return;
	arrange();
	const held = $list.find(".is-held").length;
	for (const [key, li] of drawn) {
		if (tab_of(key)) continue;
		drawn.delete(key);
		vanish(li);
	}
	let opening;
	tabs.forEach((tab, i) => {
		let li = drawn.get(tab.key);
		const fresh = !li;
		if (fresh) {
			li = $('<li class="mh-tab"><a draggable="false"></a></li>')[0];
			drawn.set(tab.key, li);
		}
		fill(li, tab);
		const before = [...$list[0].children].filter((c) => !c.classList.contains("is-going"))[i];
		if (before !== li && !held) $list[0].insertBefore(li, before || null);
		if (fresh && moves() && document.readyState === "complete" && tab === current) opening = li;
	});
	if (!held) fit();
	if (opening) {
		const { width } = opening.getBoundingClientRect();
		opening.animate([{ maxWidth: 0, opacity: 0 }, { maxWidth: `${width}px`, opacity: 1 }], { duration: 200, easing: "ease-out" }).onfinish = fit;
	}
	if (current && drawn.get(current.key) !== draw.last) {
		draw.last = drawn.get(current.key);
		draw.last.scrollIntoView({ block: "nearest", inline: "nearest" });
	}
}

// A name that is cut tells nothing, so the tabs keep their size. The ones used last stay in view, in their
// order, and the button at the end says how many more there are and lists them.
function fit() {
	const list = $list?.[0];
	if (!list?.offsetWidth) return;
	const button = $bar.find(".mh-tabs-all")[0];
	const label = button.firstElementChild;
	const all = tabs.map((tab) => ({ tab, li: drawn.get(tab.key) })).filter((t) => t.li);
	for (const { li } of all) li.classList.remove("is-over");
	label.textContent = "";
	const gap = 2;
	// A tab that is still opening is not at its width yet.
	const widths = new Map(all.map(({ li }) => {
		if (!li.mh_wide || !li.getAnimations().some((a) => a.playState === "running")) li.mh_wide = li.offsetWidth + gap;
		return [li, li.mh_wide];
	}));
	const total = [...widths.values()].reduce((sum, w) => sum + w, 0);
	let over = 0;
	if (total > list.clientWidth + gap) {
		// The room that the number takes, measured with the longest it can be.
		label.textContent = __("{0} more", [all.length]);
		let room = list.clientWidth + gap;
		const first = ({ tab }) => (tab === current ? 0 : tab.fixed ? 1 : tab.pinned ? 2 : 3);
		for (const { li } of all.slice().sort((a, b) => first(a) - first(b) || b.tab.used - a.tab.used)) {
			// Once one has no room, an older and shorter one does not take its place.
			if (over || widths.get(li) > room) li.classList.add("is-over"), over++;
			else room -= widths.get(li);
		}
		label.textContent = over ? __("{0} more", [over]) : "";
	}
	button.classList.toggle("has-more", !!over);
	button.setAttribute("aria-label", over ? `${__("All open pages")}, ${label.textContent}` : __("All open pages"));
}

function fill(li, tab) {
	const unsaved = is_unsaved(tab);
	const name = tab.small ? `${tab.label} ${tab.name}` : tab.name && tab.name !== tab.label && !doc_of(tab)?.__islocal ? `${tab.label} (${tab.name})` : tab.label;
	const title = [tab.kind && tab.kind !== tab.label && !doc_of(tab)?.__islocal ? `${tab.kind}: ${name}` : name, unsaved ? __("Not saved") : ""].filter(Boolean).join("\n");
	const html = `${picture(tab.icon)}<span dir="auto">${esc(tab.label)}</span>${tab.small ? `<small><bdi>${esc(tab.small)}</bdi></small>` : ""}${
		unsaved ? `<i class="mh-tab-dot"></i><span class="sr-only">${__("Not saved")}</span>` : ""
	}`;
	li.dataset.key = tab.key;
	li.dataset.mhPart = tab.part || "";
	li.classList.toggle("is-current", tab === current);
	li.classList.toggle("is-fixed", !!tab.fixed);
	li.classList.toggle("is-pinned", !!tab.pinned);
	li.classList.toggle("is-unsaved", unsaved);
	const a = li.firstElementChild;
	a.href = tab.path + (tab.search || "");
	a.title = title;
	if (tab === current) a.setAttribute("aria-current", "page");
	else a.removeAttribute("aria-current");
	if (li.mh_html !== html) a.innerHTML = li.mh_html = html;
	const close_button = li.querySelector(".mh-tab-close");
	if (tab.fixed || tab.pinned) close_button?.remove();
	else if (!close_button) $(`<button type="button" class="mh-tab-close">${picture("close")}</button>`).appendTo(li);
	li.querySelector(".mh-tab-close")?.setAttribute("aria-label", __("Close {0}", [tab.label]));
}

function vanish(li) {
	if (!moves() || !li.offsetWidth) return li.remove();
	li.classList.add("is-going");
	li.animate([{ maxWidth: `${li.offsetWidth}px`, opacity: 1 }, { maxWidth: 0, minWidth: 0, opacity: 0 }], { duration: 150, easing: "ease-in" }).onfinish = () => li.remove();
}
