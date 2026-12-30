// ERPNext's desktop shows one picture for each app, and its sections are two pages away. Here every section is one
// press away, and says what waits in it: the daily work, the employees, the other apps, the system, and what this
// person opened last. Above them stand the figures that people ask for first, for who may read them.
// Who arranged the icons of the desktop ("Desktop Icons" in Desktop Settings) keeps what they made of it.
import { all_apps, open_app } from "../apps";
import { esc, many_companies, money, number } from "../core";
import { flow_of_module } from "../flow/registry";
import { __ } from "../text";
import { recent } from "../today/recent";
import { work } from "../today/work";
import { greeting, late_of_them, plain, time_ago } from "../words";
import { grow } from "./grow";
import { doctype_drawing, section_drawing, section_image, today_drawing } from "./pictures";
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

// What a section is for, where nothing waits in it.
const ABOUT = {
	Accounts: () => __("Cash and entries"),
	Selling: () => __("Quotes and orders"),
	Buying: () => __("Supplier orders"),
	Stock: () => __("Stock and moves"),
	Manufacturing: () => __("Work orders"),
	Projects: () => __("Tasks and time"),
	Assets: () => __("Asset register"),
	Quality: () => __("Inspections"),
	Support: () => __("Issues and warranty"),
	CRM: () => __("Leads and deals"),
	Setup: () => __("Company setup"),
	"HR Setup": () => __("Employee records"),
	"Shift & Attendance": () => __("Shifts and log"),
	Leaves: () => __("Leave balances"),
	Expenses: () => __("Claims and advances"),
	Payroll: () => __("Salaries and slips"),
	Performance: () => __("Goals and appraisals"),
	Tenure: () => __("Job changes"),
	Recruitment: () => __("Job openings"),
	"Tax & Benefits": () => __("Declarations"),
};
const ORDER = Object.keys(ABOUT);
const place = (part) => (ORDER.indexOf(part.module) + 1 || ORDER.length) - 1;
const LAST = 4, LAST_ALONE = 8;

class Desk {
	constructor($wrapper) {
		this.work = work();
		this.collect();
		if (!this.items.length) return;
		this.$el = $(`<div class="mh-desk"><div class="mh-desk-now"><header><h1></h1><p></p></header></div><div class="mh-desk-cols">${this.columns()}</div></div>`);
		// ERPNext's grid stays under it, for who starts to arrange the icons.
		$wrapper.children(".icons-container").addClass("mh-under").before(this.$el);
		this.$el.on("click", "[data-item]", (e) => this.open(e.currentTarget)).on("keydown", "[data-item]", (e) => this.key(e));
		this.draw_find($wrapper.closest(".desktop-wrapper"));
		this.read();
	}

	is_shown() {
		return !!this.$el?.[0].isConnected && frappe.get_route()[0] === "desktop";
	}

	collect() {
		this.items = [];
		const apps = all_apps();
		const parts = (name) => apps.filter((a) => a.app.app_name === name).flatMap((a) => a.parts);
		const own = ["erpnext", "hrms", "frappe"];
		const others = apps.filter((a) => !own.includes(a.app.app_name));
		const sheet = (kind, title, rows) => ({ kind, title, rows: rows.map((r) => this.items.push(r) - 1) });
		const cell = (p) => ({ ...p, name: p.label, about: ABOUT[p.module]?.() || "", drawing: section_drawing(p.module) || p.icon });
		const row = (p) => ({ ...p, name: p.label, drawing: section_drawing(p.module) || p.icon });
		const sorted = (list) => [...list].sort((a, b) => place(a) - place(b));
		const today = { key: "today", name: __("Today's work"), drawing: today_drawing(), open: () => frappe.set_route("mh-today") };
		const people = sorted(parts("hrms"));
		const opened = recent().slice(0, people.length ? LAST : LAST_ALONE);
		this.sheets = {
			day: sheet("is-day", __("Daily work"), [today, ...sorted(parts("erpnext")).map(cell)]),
			people: sheet("is-people", __("Employees"), people.map(cell)),
			// An app with one page of its own is a row among the others of its kind.
			...Object.fromEntries(others.filter((a) => a.parts.length).map((a, n) => [`app${n}`, sheet("is-rows", a.title, a.parts.map(row))])),
			apps: sheet("is-rows", __("Other apps"), others.filter((a) => !a.parts.length).map((a) => ({ name: a.title, drawing: `<span class="mh-app-logo">${a.logo}</span>`, open: () => open_app(a.app) }))),
			system: sheet("is-rows", __("System administration"), parts("frappe").map(row)),
			last: sheet("is-last", __("Opened last"), opened.map((r) => ({
				name: `${window.__(r.doctype)} ${r.title}`, type: window.__(r.doctype), title: r.title, at: r.at,
				drawing: doctype_drawing(r.doctype), open: () => frappe.set_route("Form", r.doctype, r.name),
			}))),
		};
	}

	columns() {
		const { people, last, ...main } = this.sheets;
		const draw = (list) => list.filter((s) => s.rows.length).map((s) => this.sheet(s)).join("");
		const side = draw([people, last]);
		return `<div>${draw(Object.values(main))}</div>${side ? `<div>${side}</div>` : ""}`;
	}

	sheet({ kind, title, rows }) {
		return `<section class="${kind}"><h2>${esc(title)}</h2><div class="mh-desk-sheet">${rows.map((n) => this.item(n, kind)).join("")}</div></section>`;
	}

	item(n, kind) {
		const it = this.items[n];
		const button = (type, inside, more = "") => `<button type="button" class="${type}" data-item="${n}" title="${esc(it.title || it.name)}" ${more}>${it.drawing}${inside}</button>`;
		if (kind === "is-rows") return button("mh-desk-row", `<span dir="auto">${esc(it.name)}</span>`);
		if (kind === "is-last") return button("mh-desk-row", `<b>${esc(it.type)}</b><span dir="auto">${esc(it.title)}</span>${it.at ? `<time>${this.since(it.at)}</time>` : ""}`);
		return button("mh-desk-cell", `<em></em><span><strong dir="auto">${esc(it.name)}</strong><small>${esc(it.about || "")}</small></span>`, it.key ? `data-key="${it.key}"` : "");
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
		const { hello, date } = greeting();
		const books = this.work.data.accounts;
		// The figures are those of one company, so it is named where there are others.
		const company = books?.company && many_companies() ? `<bdi>${esc(books.company)}</bdi>` : "";
		this.$el.find("h1").html(hello);
		this.$el.find("header p").html([date, company].filter(Boolean).map((t) => `<span>${t}</span>`).join(""));
		const groups = this.work.groups();
		const rows = groups.flatMap((g) => g.rows);
		this.draw_figures(books, rows);
		this.say("today", rows, true);
		for (const it of this.items) {
			if (!it.module || !flow_of_module(it.module)) continue;
			this.say(it, groups.filter((g) => g.flow?.module === it.module).flatMap((g) => g.rows));
		}
	}

	say(which, rows, always) {
		const n = this.items.findIndex((it) => it === which || it.key === which);
		const $cell = this.$el.find(`.mh-desk-cell[data-item="${n}"]`);
		const late = rows.filter((r) => r.late || r.urgent).length;
		const asks = rows.filter((r) => r.ask).length;
		$cell.find("em").text(rows.length ? number(rows.length) : "");
		const note = late && late === rows.length ? (late === 1 ? __("Late", null, "one") : __("All of it is late"))
			: late ? late_of_them(late)
			: asks ? __("Waiting for your decision")
			: rows.length ? __("To complete")
			: always ? (this.work.at ? __("Nothing waits for you now.") : __("Reading what waits for you…"))
			: this.items[n].about;
		$cell.find("small").html(note).toggleClass("is-late", !!late);
	}

	draw_figures(books, rows) {
		const late = rows.filter((r) => r.late || r.urgent).length;
		const figure = (label, value, more = "", is_late = false) => `<dl><dt>${label}</dt><dd class="${is_late ? "is-late" : ""}">${value}${more ? ` <small>${more}</small>` : ""}</dd></dl>`;
		const cash = (value) => `<bdi>${money(Math.round(value), books.currency)}</bdi>`;
		const tasks = figure(__("Late work"), number(late), rows.length ? __("of {0}", [number(rows.length)], "count") : "", late > 0);
		const count = (fits) => number(rows.filter(fits).length);
		const list = !this.work.at && !rows.length && !books ? []
			: books?.company
			? [figure(__("In cash and in the bank"), cash(books.have), "", books.have < 0), figure(__("Customers owe"), cash(books.owed.in.amount)), figure(__("Owed to suppliers"), cash(books.owed.out.amount)), tasks]
			: [figure(__("Waiting for your decision"), count((r) => r.ask)), figure(__("Due this week"), count((r) => r.due && !r.late)), tasks];
		this.$el.find(".mh-desk-now dl").remove();
		this.$el.find(".mh-desk-now").attr("data-figures", list.length).append(list.join(""));
	}

	// ---- finding a section

	draw_find($page) {
		const $all = $page.find("#search-widget-button");
		const label = $all.length ? __("Find a section, or search everything") : __("Find a section");
		this.$find = $(`<div class="mh-find"><label>${FIND}<input type="search" autocomplete="off" spellcheck="false" placeholder="${label}" aria-label="${label}">${$all.length ? `<kbd>${frappe.utils.is_mac() ? "⌘K" : "Ctrl+K"}</kbd>` : ""}</label><p role="status" hidden></p></div>`);
		const $bar = $page.find(".desktop-navbar").addClass("mh-has-find");
		$bar.find(".desktop-navbar-title").after(this.$find);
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
