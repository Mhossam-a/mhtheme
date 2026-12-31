// ERPNext's desktop shows one picture for each app, and its sections are two pages away. Here every section has its own
// icon, with its name under it and what waits in it. Under the icons stand the two weeks ahead and the work of the day
// (plan.js), and what this person opened last.
// Who arranged the icons of the desktop ("Desktop Icons" in Desktop Settings) keeps what they made of it.
import { all_apps, open_app } from "../apps";
import { esc, many_companies } from "../core";
import { flow_of_module } from "../flow/registry";
import { __ } from "../text";
import { recent } from "../today/recent";
import { work } from "../today/work";
import { greeting, late_tasks, plain, time_ago, waiting_work } from "../words";
import { grow } from "./grow";
import { Plan } from "./plan";
import { doctype_drawing, section_icon, section_image, today_icon } from "./pictures";
import { walk } from "./walk";

export function setup_desktop() {
	let desk;
	$(document).on("desktop_screen", (e, { desktop } = {}) => {
		if (!desktop?.wrapper || desktop.edit_mode || is_arranged(desktop)) return;
		// ERPNext's own icons stay when the sections can't be read.
		try {
			desk = new Desk(desktop.wrapper);
		} catch (error) {
			console.error(error);
		}
	});
	$(document).on("mh-changed mh-company", () => desk?.is_shown() && desk.read());
	// Letters look for a section, wherever on the page one is.
	document.addEventListener("keydown", (e) => {
		if (e.key.length !== 1 || e.key === " " || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
		const on = document.activeElement;
		if (desk?.is_shown() && !on?.matches("input, textarea, select, [contenteditable=true]") && !document.querySelector(".modal.show, .mh-apps")) desk.$input.trigger("focus");
	});
	draw_icons();
}

// `data` is the layout that this person saved. Without one the grid only repeats the apps.
const is_arranged = (desktop) => frappe.boot.desktop_page === "Desktop Icons" && Object.keys(desktop.data || {}).length > 0;

function draw_icons() {
	const { get_desktop_icon } = frappe.utils;
	if (!get_desktop_icon) return;
	frappe.utils.get_desktop_icon = function (label, ...rest) {
		return section_image(label) || get_desktop_icon.call(this, label, ...rest);
	};
}

// The daily work first, then what is used now and then.
const ORDER = ["Accounts", "Selling", "Buying", "Stock", "Manufacturing", "Projects", "Assets", "Quality", "Support", "CRM", "Setup", "HR Setup", "Shift & Attendance", "Leaves", "Expenses", "Payroll", "Performance", "Tenure", "Recruitment", "Tax & Benefits"];
const place = (part) => (ORDER.indexOf(part.module) + 1 || ORDER.length) - 1;
const LAST = 8;
// What runs the system is opened once in a while: it comes with a press on "All sections", but for the users.
const MANY = 20;
const OPEN = "mhtheme-all-sections";

class Desk {
	constructor($wrapper) {
		this.work = work();
		this.collect();
		if (!this.items.length) return;
		this.$el = $(`<div class="mh-desk"><h1 class="sr-only">${__("Sections")}</h1>${this.icons()}${this.last()}</div>`);
		this.plan = new Plan();
		this.plan.$el.insertAfter(this.$el.find(".mh-desk-icons"));
		this.fold();
		// ERPNext's grid stays under it, for who starts to arrange the icons.
		$wrapper.children(".icons-container").addClass("mh-under").before(this.$el);
		this.$el.on("click", "[data-item]", (e) => this.open(e.currentTarget)).on("keydown", "[data-item]", (e) => this.key(e)).on("click", "[data-more]", () => this.fold(!this.all));
		this.draw_find($wrapper.closest(".desktop-wrapper"));
		this.read();
	}

	is_shown() {
		return !!this.$el?.[0].isConnected && frappe.get_route()[0] === "desktop";
	}

	collect() {
		const apps = all_apps();
		const parts = (name) => apps.filter((a) => a.app.app_name === name).flatMap((a) => a.parts);
		const own = ["erpnext", "hrms", "frappe"];
		const others = apps.filter((a) => !own.includes(a.app.app_name));
		const icon = (tone) => (p) => ({ ...p, name: p.label, drawing: section_icon(p.module, tone) || `<span class="mh-ico is-own">${p.icon}</span>` });
		const sorted = (list) => [...list].sort((a, b) => place(a) - place(b));
		const system = parts("frappe").map(icon("is-system"));
		this.items = [
			{ key: "today", name: __("Today's work"), drawing: today_icon(), open: () => frappe.set_route("mh-today") },
			...sorted(parts("erpnext")).map(icon("is-work")),
			...sorted(parts("hrms")).map(icon("is-staff")),
			// An app with one page of its own is an icon like the sections of the others.
			...others.flatMap((a) => (a.parts.length ? a.parts.map(icon("is-other")) : [{ name: a.title, drawing: `<span class="mh-ico is-own is-logo">${a.logo}</span>`, open: () => open_app(a.app) }])),
			...system.filter((p) => p.module === "Users"),
			...system.filter((p) => p.module !== "Users").map((p) => ({ ...p, seldom: true })),
		];
		if (this.items.length <= MANY) this.items.forEach((it) => delete it.seldom);
		this.items.push(
			...recent().slice(0, LAST).map((r) => ({
				last: true, name: `${window.__(r.doctype)} ${r.title}`, type: window.__(r.doctype), title: r.title, at: r.at,
				drawing: doctype_drawing(r.doctype), open: () => frappe.set_route("Form", r.doctype, r.name),
			}))
		);
	}

	icons() {
		const icons = this.items.map((it, n) => (it.last ? "" : this.item(n))).join("");
		return `<nav class="mh-desk-icons" aria-label="${__("Sections")}">${icons}<button type="button" class="mh-desk-icon mh-desk-more" data-more><span class="mh-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></span><strong></strong></button></nav>`;
	}

	last() {
		const rows = this.items.map((it, n) => (it.last ? this.item(n) : "")).join("");
		return rows && `<section class="mh-desk-last"><h2>${__("Opened last")}</h2><div>${rows}</div></section>`;
	}

	// What was chosen stays for the next time, in this browser.
	fold(all) {
		if (all !== undefined) localStorage.setItem(OPEN, all ? "1" : "");
		this.all = all ?? localStorage.getItem(OPEN) === "1";
		this.$el.toggleClass("is-all", this.all).toggleClass("has-seldom", this.items.some((it) => it.seldom));
		this.$el.find("[data-more]").attr("aria-expanded", this.all).find("strong").text(this.all ? __("Fewer sections") : __("All sections"));
	}

	item(n) {
		const it = this.items[n];
		const button = (type, inside, more = "") => `<button type="button" class="${type}" data-item="${n}" title="${esc(it.title || it.name)}" ${more}>${it.drawing}${inside}</button>`;
		if (it.last) return button("mh-desk-row", `<b>${esc(it.type)}</b><span dir="auto">${esc(it.title)}</span>${it.at ? `<time>${this.since(it.at)}</time>` : ""}`);
		return button(`mh-desk-icon${it.seldom ? " is-seldom" : ""}`, `<strong dir="auto">${esc(it.name)}</strong><small></small>`, it.key ? `data-key="${it.key}"` : "");
	}

	since(at) {
		return time_ago(Math.floor((Date.now() - at) / 60000));
	}

	// ---- what waits

	read() {
		this.draw();
		if (!this.work.is_fresh()) this.work.load(() => this.is_shown() && this.draw(), 0);
	}

	draw() {
		const books = this.work.data.accounts;
		// The figures are those of one company, so it is named where there are others.
		const company = books?.company && many_companies() ? `<bdi>${esc(books.company)}</bdi>` : "";
		const { hello, date } = greeting();
		this.$who.html(`<b>${company || hello}</b><span>${date}</span>`);
		const groups = this.work.groups();
		const rows = groups.flatMap((g) => g.rows);
		this.plan.show(books, this.work.data.stock, rows);
		this.say("today", rows);
		for (const it of this.items) {
			if (!it.module || !flow_of_module(it.module)) continue;
			this.say(it, groups.filter((g) => g.flow?.module === it.module).flatMap((g) => g.rows));
		}
	}

	// One line under the name, and only where something waits.
	say(which, rows) {
		const n = this.items.findIndex((it) => it === which || it.key === which);
		const late = rows.filter((r) => r.late || r.urgent).length;
		this.$el.find(`.mh-desk-icon[data-item="${n}"] small`).text(late ? late_tasks(late) : rows.length ? waiting_work(rows.length) : "").toggleClass("is-late", !!late);
	}

	// ---- finding a section

	draw_find($page) {
		const $all = $page.find("#search-widget-button");
		const label = $all.length ? __("Find a section, or search everything") : __("Find a section");
		this.$find = $(`<div class="mh-find"><label>${FIND}<input type="search" autocomplete="off" spellcheck="false" placeholder="${label}" aria-label="${label}">${$all.length ? `<kbd>${frappe.utils.is_mac() ? "⌘K" : "Ctrl+K"}</kbd>` : ""}</label><p role="status" hidden></p></div>`);
		const $bar = $page.find(".desktop-navbar").addClass("mh-has-find");
		this.$who = $('<div class="mh-desk-who"></div>');
		$bar.find(".desktop-navbar-title").after(this.$who, this.$find);
		this.$input = this.$find.find("input");
		// Everything that is not a section is found by ERPNext's own search, with the same words.
		this.$find.on("mousedown", "[data-everything]", (e) => e.preventDefault()).on("click", "[data-everything]", () => this.search_all($all));
		this.$input.on("input", () => this.sift()).on("keydown", (e) => {
			if (e.key === "Escape") this.clear();
			else if (e.key === "Enter" && this.$input.val().trim()) this.first ? this.open(this.first) : this.search_all($all);
			else if (e.key === "ArrowDown") {
				e.preventDefault();
				(this.first || this.$el.find("[data-item]")[0]).focus();
			}
		});
	}

	sift() {
		const text = this.$input.val().trim();
		const wanted = plain(text);
		this.first = null;
		this.$el.toggleClass("is-finding", !!wanted).find("[data-item]").each((i, el) => {
			const hit = !!wanted && plain(this.items[el.dataset.item].name).includes(wanted);
			$(el).toggleClass("is-hit", hit).toggleClass("is-first", hit && !this.first);
			if (hit) this.first ||= el;
		});
		const everything = this.$find.find("kbd").length ? `<button type="button" class="mh-link" data-everything>${__("Search everything for “{0}”", [esc(text)])}</button>` : "";
		this.$find.find("p").prop("hidden", !wanted || (this.first && !everything)).html(`${this.first ? "" : `<span>${__("No section has this name.")}</span>`}${everything}`);
	}

	clear() {
		this.$input.val("");
		this.sift();
	}

	search_all($all) {
		if (!$all.length) return;
		const text = this.$input.val().trim();
		$(document).one("shown.bs.modal", (e) => $(e.target).find("#navbar-search").val(text).trigger("input"));
		this.clear();
		$all.trigger("click");
	}

	open(el) {
		const it = this.items[el.dataset.item];
		if (this.$input.val()) this.clear();
		grow(el, it.open);
	}

	key(e) {
		if (e.key === "Escape") return this.clear();
		walk(this.$el.find("[data-item]").get(), e);
	}
}

const FIND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>';
