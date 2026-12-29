// The first page after signing in: what waits for this person in every module, and the way to everything else.
import { all_apps, open_app, open_apps } from "../apps";
import { boot, esc } from "../core";
import { doctype_picture, module_picture, picture } from "../icons";
import { START, start } from "../modules";
import { __ } from "../text";
import { ago, late_by, late_of_them, short_date, waiting_work, when } from "../words";
import { comma } from "../flow/parts";
import { flow_of_doctype, flow_of_key, flow_of_module } from "../flow/registry";
import { Pane } from "./pane";
import { recent } from "./recent";
import { SOURCES, rows_of } from "./waits";

const AT_ONCE = 3; // A small server has few workers, and other people need them too.
const PATIENCE = 1500; // After this, what is there is shown while the rest comes.
const FRESH = 30 * 1000;
const LINKS = 5;
// What people start most, in the order it shows.
const NEW = ["Sales Invoice", "Quotation", "Purchase Order", "Payment Entry", "Stock Entry", "Work Order", "Expense Claim", "Leave Application", "Task", "Issue", "Journal Entry", "Material Request"];
const NEW_SHOWN = 5;
const APPS = 5;
// With this much room the document stands beside the list. With less, a press opens it.
const BESIDE = window.matchMedia("(min-width: 1200px)");
// What is late comes first, then what others wait for.
const PARTS = [
	["late", () => __("Late", null, "work"), (r) => r.late || r.urgent],
	["ask", () => __("Waiting for your decision"), (r) => r.ask],
	["due", () => __("Due this week"), (r) => r.due],
	["rest", () => __("Without a date"), () => true],
];

export class Today {
	constructor(page) {
		Object.assign(this, { page, data: {}, failed: new Set(), rows: [], opened: new Set(), only: null, pane: new Pane() });
		page.add_menu_item(__("ERPNext's desktop"), () => frappe.set_route("desktop"));
		this.$el = $('<div class="mh-home mh-day"><header class="mh-head"></header><div class="mh-day-bar"><div class="mh-day-new"></div><div class="mh-day-new mh-day-apps"></div></div><div class="mh-day-work"></div><div class="mh-day-last"></div><div class="mh-day-all"></div></div>').appendTo(page.main);
		this.$el
			.on("click", "[data-act]", (e) => this.row_of(e).act[1]())
			.on("click", "[data-pick]", (e) => this.press(e))
			.on("dblclick", "[data-pick]", (e) => this.row_of(e).go())
			.on("keydown", "[data-pick]", (e) => ({ ArrowUp: () => this.walk(e, -1), ArrowDown: () => this.walk(e, 1) })[e.key]?.())
			.on("click", "[data-step-to]", (e) => this.step(Number(e.currentTarget.dataset.stepTo)))
			.on("click", "[data-only]", (e) => {
				this.only = e.currentTarget.dataset.only || null;
				this.draw();
				this.$el.find(`[data-only="${this.only || ""}"]`).trigger("focus");
			})
			.on("click", "[data-flow]", (e) => frappe.set_route("mh-home", ...e.currentTarget.dataset.flow.split("/")))
			.on("click", "[data-new]", (e) => start(e.currentTarget.dataset.new))
			.on("click", "[data-module]", (e) => frappe.app.sidebar.open_module(e.currentTarget.dataset.module))
			.on("click", "[data-app]", (e) => open_app(this.apps[e.currentTarget.dataset.app].app))
			.on("click", "[data-all-apps]", (e) => open_apps(e.currentTarget))
			.on("click", "[data-desktop]", () => frappe.set_route("desktop"))
			.on("click", "[data-retry]", () => this.load())
			.on("click", "[data-form]", (e) => frappe.set_route("Form", e.currentTarget.dataset.form, e.currentTarget.dataset.name))
			.on("click", "[data-rest]", (e) => {
				this.opened.add(e.currentTarget.dataset.rest);
				PARTS.some(([key]) => key === e.currentTarget.dataset.rest) ? this.draw() : this.draw_all();
			});
		BESIDE.addEventListener("change", () => this.at && this.draw());
		$(document).on("mh-company", () => (this.at = 0));
		$(document).on("mh-changed", () => frappe.get_route()[0] === "mh-today" && (this.pane.forget(), this.load()));
	}

	open() {
		this.draw_head();
		this.draw_new();
		this.draw_all();
		if (this.at && Date.now() - this.at < FRESH) return this.draw();
		return this.load();
	}

	sources() {
		return SOURCES.filter((s) => s.key === "given" || flow_of_key(s.key));
	}

	// What was read last stays while the new answers come.
	async load() {
		const asked = (this.asked = {});
		const queue = this.sources();
		const began = Date.now();
		this.waiting = queue.length;
		if (!this.at) this.$el.find(".mh-day-work").html(`<div class="mh-wait" role="status" aria-label="${__("Loading")}">${"<div><i></i><i></i><i></i></div>".repeat(5)}</div>`);
		const timer = setTimeout(() => this.asked === asked && this.draw(), PATIENCE);
		const worker = async () => {
			for (let source = queue.shift(); source; source = queue.shift()) {
				// One module that does not answer must not take the others with it.
				await frappe.xcall(source.method, {}, "POST", { silent: true }).then(
					(data) => {
						if (this.asked !== asked) return;
						this.data[source.key] = data;
						this.failed.delete(source.key);
					},
					() => this.asked === asked && this.failed.add(source.key)
				);
				if (this.asked !== asked) return;
				this.waiting--;
				if (Date.now() - began > PATIENCE) this.draw();
			}
		};
		await Promise.all(Array.from({ length: AT_ONCE }, worker));
		clearTimeout(timer);
		if (this.asked !== asked) return;
		this.at = Date.now();
		this.draw();
	}

	row_of(e) {
		return this.rows[e.currentTarget.closest("[data-row]").dataset.row];
	}

	groups() {
		const seen = new Set();
		// What somebody asked of this person comes first, and its module does not repeat it.
		const groups = {};
		for (const source of this.sources()) {
			if (!this.data[source.key]) continue;
			let rows = [];
			try {
				rows = rows_of(source, this.data[source.key]);
			} catch (e) {
				console.error(e);
				this.failed.add(source.key);
			}
			groups[source.key] = rows.filter((r) => !seen.has(r.key) && seen.add(r.key));
		}
		return this.sources().map((source) => ({ source, flow: flow_of_key(source.key), rows: groups[source.key] })).filter((g) => g.rows);
	}

	draw() {
		const groups = this.groups().filter((g) => g.rows.length);
		// A module that has nothing left cannot be the one that is shown alone.
		if (!groups.some((g) => g.source.key === this.only)) this.only = null;
		const all = groups.flatMap((g) => g.rows);
		const late = all.filter((r) => r.late || r.urgent).length;
		this.$el.find(".mh-day-sum").html(
			this.waiting ? __("Reading what waits for you…") : all.length ? `${waiting_work(all.length)}${late ? `${comma()}<b class="is-late">${late_of_them(late)}</b>` : ""}` : __("Nothing waits for you now.")
		);
		const failed = this.sources().filter((s) => this.failed.has(s.key) && !this.data[s.key]);
		const parts = this.parts(groups);
		this.rows = parts.flatMap((p) => p.shown);
		let n = 0;
		const list = parts.map((p) => `<section><h2 class="${p.key === "late" ? "is-late" : ""}">${p.title} <b>${p.rows.length}</b></h2>
			<ul>${p.shown.map((r) => this.row(r, n++)).join("")}</ul>
			${p.rows.length > p.shown.length ? `<button type="button" class="mh-rest" data-rest="${p.key}">${__("Show {0} more", [p.rows.length - p.shown.length])}</button>` : ""}</section>`);
		this.$el.find(".mh-day-work").html(`
			${all.length ? `${this.chips(groups, all.length)}<div class="mh-day-desk"><div class="mh-day-list">${list.join("")}</div><div class="mh-day-pane"></div></div>`
				: this.waiting ? "" : `<div class="mh-empty"><h2>${__("You are up to date")}</h2><p>${__("Work shows here when it is late, due this week or left as a draft.")}</p></div>`}
			${failed.length ? `<p class="mh-warn">${__("These did not load: {0}.", [failed.map((s) => this.name(s)).join(comma())])} <button type="button" class="mh-link" data-retry>${__("Try again")}</button></p>` : ""}`);
		this.draw_pane();
	}

	parts(groups) {
		const chosen = groups.filter((g) => !this.only || g.source.key === this.only);
		const rows = chosen.flatMap((g) => g.rows.map((r) => this.dress(r, g)));
		const parts = PARTS.map(([key, title]) => ({ key, title: title(), rows: [] }));
		for (const row of rows) parts[PARTS.findIndex(([, , fits]) => fits(row))].rows.push(row);
		// The latest first, whatever module it is in. The rest keeps the order of the modules, the nearest date first.
		parts[0].rows.sort((a, b) => (b.late || 0) - (a.late || 0));
		parts[2].rows.sort((a, b) => String(a.due).localeCompare(String(b.due)));
		const some = parts.filter((p) => p.rows.length);
		const first = some.length > 2 ? 4 : some.length > 1 ? 6 : 10;
		for (const p of some) p.shown = this.opened.has(p.key) || p.rows.length <= first + 1 ? p.rows : p.rows.slice(0, first);
		return some;
	}

	// How a row looks: the picture of its document, in the colour of the module that it belongs to.
	dress(r, { flow }) {
		const own = (r.doc && flow_of_doctype(r.doc[0])) || flow;
		return {
			...r,
			hue: own ? `data-mh-part="${frappe.scrub(own.module)}"` : "",
			icon: (r.doc && doctype_picture(r.doc[0])) || (own && module_picture(own.module)) || "rep",
			said: r.notes.filter(Boolean).map((t) => `<bdi>${t}</bdi>`).join(comma()),
			open: r.doc ? () => frappe.set_route("Form", ...r.doc) : r.go,
		};
	}

	chips(groups, all) {
		if (groups.length < 2) return "";
		const chip = (key, inside, count) => `<button type="button" data-only="${key}" aria-pressed="${(this.only || "") === key}">${inside} <b>${count}</b></button>`;
		return `<div class="mh-day-chips" role="group" aria-label="${__("Show only")}">${chip("", `<span>${__("All")}</span>`, all)}
			${groups.map(({ source, flow, rows }) => chip(source.key, `<i class="mh-part" ${flow ? `data-mh-part="${frappe.scrub(flow.module)}"` : ""}>${picture(flow ? module_picture(flow.module) || "rep" : source.icon)}</i><span>${this.name(source)}</span>`, rows.length)).join("")}</div>`;
	}

	name(source) {
		return esc(source.title ? source.title() : flow_of_key(source.key).title());
	}

	row(r, n) {
		const time = r.late ? `<b class="is-late">${late_by(r.late)}</b>` : r.due ? when(r.due) : r.since ? __("For {0}", [ago(frappe.datetime.get_minute_diff(frappe.datetime.now_datetime(), r.since))], "time") : "";
		const button = r.act ? `<button type="button" class="mh-do" data-act title="${r.act[2] || r.act[0]}" aria-label="${`${r.act[2] || r.act[0]}: ${esc(strip_html(r.title))}`}">${r.act[0]}</button>` : "";
		return `<li class="mh-part" ${r.hue} data-row="${n}"><button type="button" class="mh-who" data-pick><i>${picture(r.icon)}</i><b dir="auto">${r.title}</b><span>${r.said}</span></button><small>${time}</small>${button}</li>`;
	}

	// ---- the one that is shown beside the list

	draw_pane() {
		const $pane = this.$el.find(".mh-day-pane");
		if (!BESIDE.matches || !this.rows.length) return this.pane.clear();
		// The first one is chosen when all is read, because until then another may still come before it.
		let n = this.rows.findIndex((r) => r.key === this.chosen);
		if (n < 0) {
			if (this.waiting) return;
			n = Math.min(this.at_row || 0, this.rows.length - 1);
		}
		this.choose(n, $pane);
	}

	choose(n, $pane = this.$el.find(".mh-day-pane")) {
		this.at_row = n;
		this.chosen = this.rows[n].key;
		this.$el.find(".mh-day-list li").removeClass("is-chosen").find("[data-pick]").removeAttr("aria-current");
		this.$el.find(`.mh-day-list li[data-row=${n}]`).addClass("is-chosen").find("[data-pick]").attr("aria-current", "true");
		this.pane.put($pane, this.rows[n], { at: n + 1, of: this.rows.length });
	}

	press(e) {
		const n = Number(e.currentTarget.closest("[data-row]").dataset.row);
		// From the keyboard, a second press opens what the first one showed.
		if (!BESIDE.matches || (e.detail === 0 && this.chosen === this.rows[n].key)) return this.rows[n].go();
		this.choose(n);
	}

	walk(e, by) {
		e.preventDefault();
		const $next = this.$el.find(`.mh-day-list li[data-row=${Number(e.currentTarget.closest("[data-row]").dataset.row) + by}] [data-pick]`);
		if (!$next.length) return;
		$next.trigger("focus");
		if (BESIDE.matches) this.choose(Number($next.closest("li")[0].dataset.row));
	}

	step(by) {
		const n = this.at_row + by;
		if (!this.rows[n]) return;
		this.choose(n);
		this.$el.find(`.mh-day-list li[data-row=${n}]`)[0].scrollIntoView({ block: "nearest" });
		this.$el.find(`[data-step-to="${by}"]`).trigger("focus");
	}

	// ---- around the work

	draw_head() {
		const hour = new Date().getHours();
		const name = esc((frappe.boot.user.first_name || frappe.session.user_fullname || "").split(" ")[0]);
		const hello = hour < 12 ? __("Good morning, {0}", [name]) : __("Good evening, {0}", [name]);
		const date = short_date(frappe.datetime.get_today(), { weekday: "long", day: "numeric", month: "long" });
		const $head = this.$el.find(".mh-head");
		if ($head.children().length) return $head.find("h1").html(hello);
		const keys = frappe.is_mobile() ? "" : `<kbd>${frappe.utils.is_mac() ? "⌘K" : "Ctrl+K"}</kbd>`;
		// ERPNext's own search opens on this class.
		const search = frappe.boot.desk_settings?.search_bar ? `<button type="button" class="mh-day-search navbar-modal-search-mobile">${picture("find")}<span>${__("Find a document, a list or a report")}</span>${keys}</button>` : "";
		$head.html(`<div><h1>${hello}</h1><p>${date}. <span class="mh-day-sum" role="status"></span></p></div>${search}`);
	}

	draw_new() {
		const can = NEW.filter((d) => frappe.model.can_create(d) && (boot.people || !["Expense Claim", "Leave Application"].includes(d))).slice(0, NEW_SHOWN);
		const buttons = can.map((d) => `<button type="button" data-new="${d}">${picture(doctype_picture(d) || "plus")}<span>${esc(window.__(d))}</span></button>`);
		if (boot.me) buttons.push(`<button type="button" data-flow="people/me">${picture("hr")}<span>${__("My page")}</span></button>`);
		this.$el.find(".mh-day-new").first().html(buttons.length ? `<h2>${can.length ? __("Create new") : __("For you")}</h2>${buttons.join("")}` : "");
		this.apps = all_apps();
		this.$el.find(".mh-day-apps").html(`<button type="button" data-desktop>${picture("desk")}<span>${__("Desktop")}</span></button><button type="button" data-all-apps aria-haspopup="dialog">${picture("more")}<span>${__("All apps")}</span></button>
			${this.apps.slice(0, APPS).map((a, n) => `<button type="button" class="mh-day-app" data-app="${n}" title="${esc(a.title)}" aria-label="${esc(a.title)}"><span class="mh-app-logo">${a.logo}</span></button>`).join("")}`);
		const last = recent().slice(0, 6);
		this.$el.find(".mh-day-last").html(last.length ? `<h2>${__("Opened last")}</h2><div>${last.map((r) => `<button type="button" data-form="${esc(r.doctype)}" data-name="${esc(r.name)}" title="${esc(r.name)}"><b dir="auto">${esc(r.title)}</b><span>${esc(window.__(r.doctype))}</span></button>`).join("")}</div>` : "");
	}

	// Every module with its documents, so any list is one press away.
	draw_all() {
		const { sidebar } = frappe.app;
		const mine = [], others = [];
		for (const app of frappe.utils.get_apps_screen_apps()) {
			for (const entry of sidebar.collect_dock_entries(app)) {
				if (!entry.module) continue;
				(flow_of_module(entry.module) ? mine : others).push(entry);
			}
		}
		const module = (entry) => {
			const links = this.links(entry.module);
			const all = this.opened.has(entry.module);
			const shown = all || links.length <= LINKS + 1 ? links : links.slice(0, LINKS);
			return `<section class="mh-part" data-mh-part="${frappe.scrub(entry.module)}"><h3><button type="button" data-module="${esc(entry.module)}"><i>${picture(module_picture(entry.module) || "rep")}</i>${esc(entry.label)}</button></h3>
				<ul>${shown.map((l) => `<li><a href="${esc(l.href)}">${esc(l.label)}</a>${l.create ? `<button type="button" class="mh-new" data-new="${esc(l.doctype)}" aria-label="${esc(__("New: {0}", [window.__(l.doctype)]))}">${picture("plus")}</button>` : ""}</li>`).join("")}</ul>
				${links.length > shown.length ? `<button type="button" class="mh-rest" data-rest="${esc(entry.module)}">${__("Show {0} more", [links.length - shown.length])}</button>` : ""}</section>`;
		};
		const rest = others.map((entry) => `<button type="button" data-module="${esc(entry.module)}">${esc(entry.label)}</button>`).join("");
		this.$el.find(".mh-day-all").html(`${mine.length ? `<h2>${__("All sections")}</h2><div class="mh-day-modules">${mine.map(module).join("")}</div>` : ""}
			${rest && !mine.length ? `<div class="mh-day-others"><h2>${__("All sections")}</h2><div>${rest}</div></div>` : ""}`);
	}

	links(module) {
		const items = (list) => list.flatMap((i) => [i, ...items(i.nested_items || [])]);
		const seen = new Set();
		return items(frappe.boot.module_sidebars[module]?.items || [])
			.filter((i) => i.type === "Link" && i.link_type === "DocType" && frappe.model.can_read(i.link_to) && !seen.has(i.link_to) && seen.add(i.link_to))
			.map((i) => ({ doctype: i.link_to, label: i.label, href: frappe.ui.sidebar_item.get_route(i, false, module), create: START.includes(i.link_to) && frappe.model.can_create(i.link_to) }))
			.filter((l) => l.href);
	}
}
