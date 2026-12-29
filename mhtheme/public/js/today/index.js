// The first page after signing in: what waits for this person in every module, and the way to everything else.
import { boot, esc } from "../core";
import { doctype_picture, module_picture, picture } from "../icons";
import { START, start } from "../modules";
import { __ } from "../text";
import { late_by, late_of_them, short_date, waiting_work, when } from "../words";
import { comma } from "../flow/parts";
import { flow_of_key, flow_of_module } from "../flow/registry";
import { recent } from "./recent";
import { SOURCES, rows_of } from "./waits";

const AT_ONCE = 3; // A small server has few workers, and other people need them too.
const PATIENCE = 1500; // After this, what is there is shown while the rest comes.
const FRESH = 30 * 1000;
const FIRST = 4;
const LINKS = 5;
// What people start most, in the order it shows.
const NEW = ["Sales Invoice", "Quotation", "Purchase Order", "Payment Entry", "Stock Entry", "Work Order", "Expense Claim", "Leave Application", "Task", "Issue", "Journal Entry", "Material Request"];
const NEW_SHOWN = 6;
const WIDE = window.matchMedia("(min-width: 1600px)");

export class Today {
	constructor(page) {
		Object.assign(this, { page, data: {}, failed: new Set(), rows: [], opened: new Set() });
		page.add_menu_item(__("ERPNext's apps page"), () => frappe.set_route("desktop"));
		this.$el = $('<div class="mh-home mh-day"><header class="mh-head"></header><div class="mh-day-new"></div><div class="mh-day-work"></div><div class="mh-day-all"></div></div>').appendTo(page.main);
		this.$el
			.on("click", "[data-act]", (e) => this.row_of(e).act[1]())
			.on("click", "[data-go]", (e) => this.row_of(e).go())
			.on("click", "[data-flow]", (e) => frappe.set_route("mh-home", ...e.currentTarget.dataset.flow.split("/")))
			.on("click", "[data-new]", (e) => start(e.currentTarget.dataset.new))
			.on("click", "[data-module]", (e) => frappe.app.sidebar.open_module(e.currentTarget.dataset.module))
			.on("click", "[data-retry]", () => this.load())
			.on("click", "[data-form]", (e) => frappe.set_route("Form", e.currentTarget.dataset.form, e.currentTarget.dataset.name))
			.on("click", "[data-rest]", (e) => {
				this.opened.add(e.currentTarget.dataset.rest);
				e.currentTarget.dataset.rest === "given" ? this.draw() : this.draw_all();
			});
		WIDE.addEventListener("change", () => this.at && this.draw());
		$(document).on("mh-company", () => (this.at = 0));
		$(document).on("mh-changed", () => frappe.get_route()[0] === "mh-today" && this.load());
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
		if (!this.at) this.$el.find(".mh-day-work").html(`<div class="mh-wait" role="status" aria-label="${__("Loading")}">${"<div><i></i><i></i><i></i></div>".repeat(4)}</div>`);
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
		const groups = this.groups();
		const some = groups.filter((g) => g.rows.length);
		const all = some.flatMap((g) => g.rows);
		const late = all.filter((r) => r.late || r.urgent).length;
		this.rows = [];
		this.$el.find(".mh-day-sum").html(
			this.waiting ? __("Reading what waits for you…") : all.length ? `${waiting_work(all.length)}${late ? `${comma()}<b class="is-late">${late_of_them(late)}</b>` : ""}` : __("Nothing waits for you now.")
		);
		// Columns of about the same height, in an order that does not change while the rest arrives.
		const count = Math.min(this.columns(), Math.max(some.length, 1));
		const columns = Array.from({ length: count }, () => []);
		const height = columns.map(() => 0);
		for (const [n, group] of some.entries()) {
			const at = height.indexOf(Math.min(...height));
			columns[at].push(this.group(group, n));
			height[at] += 1.6 + Math.min(group.rows.length, FIRST);
		}
		const quiet = groups.filter((g) => !g.rows.length && g.flow);
		const failed = this.sources().filter((s) => this.failed.has(s.key) && !this.data[s.key]);
		this.$el.find(".mh-day-work").html(`
			${all.length ? `<div class="mh-day-columns ${count > 1 ? "" : "is-one"}" style="--columns: ${count}">${columns.filter((c) => c.length).map((c) => `<div>${c.join("")}</div>`).join("")}</div>`
				: this.waiting ? "" : `<div class="mh-empty"><h2>${__("You are up to date")}</h2><p>${__("Work shows here when it is late, due this week or left as a draft.")}</p></div>`}
			${failed.length ? `<p class="mh-warn">${__("These did not load: {0}.", [failed.map((s) => this.name(s)).join(comma())])} <button type="button" class="mh-link" data-retry>${__("Try again")}</button></p>` : ""}
			${all.length && quiet.length && !this.waiting ? `<p class="mh-day-quiet">${__("Nothing waits in:")} ${quiet.map((g) => `<button type="button" class="mh-link" data-flow="${g.flow.key}">${esc(g.flow.title())}</button>`).join(comma())}</p>` : ""}`);
	}

	columns() {
		return WIDE.matches ? (window.innerWidth >= 2300 ? 4 : 3) : 2;
	}

	name(source) {
		return esc(source.title ? source.title() : flow_of_key(source.key).title());
	}

	group({ source, flow, rows }, n) {
		const shown = this.opened.has(source.key) || rows.length <= FIRST + 1 ? rows : rows.slice(0, FIRST);
		const hue = flow ? `data-mh-part="${frappe.scrub(flow.module)}"` : "";
		const name = this.name(source);
		const rest = rows.length - shown.length;
		const more = !rest ? "" : flow ? `<button type="button" class="mh-rest" data-flow="${flow.key}">${__("{0} more in {1}", [rest, name])}</button>` : `<button type="button" class="mh-rest" data-rest="${source.key}">${__("Show {0} more", [rest])}</button>`;
		return `<section class="mh-part" ${hue} style="order: ${n}"><h2><i>${picture(flow ? module_picture(flow.module) || "rep" : source.icon)}</i>${flow ? `<button type="button" data-flow="${flow.key}">${name}</button>` : name} <b>${rows.length}</b></h2>
			<ul>${shown.map((r) => this.row(r)).join("")}</ul>${more}</section>`;
	}

	row(r) {
		const n = this.rows.push(r) - 1;
		const time = r.late ? `<b class="is-late">${late_by(r.late)}</b>` : r.due ? when(r.due) : "";
		const button = r.act ? `<button type="button" class="mh-do" data-act title="${r.act[2] || r.act[0]}" aria-label="${`${r.act[2] || r.act[0]}: ${esc(strip_html(r.title))}`}">${r.act[0]}</button>` : "";
		return `<li data-row="${n}"><button type="button" class="mh-who" data-go><b dir="auto">${r.title}</b><span>${[time, ...r.notes].filter(Boolean).map((t) => `<bdi>${t}</bdi>`).join(comma())}</span></button>${button}</li>`;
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
		const last = recent().slice(0, 6);
		this.$el.find(".mh-day-new").html(`${buttons.length ? `<section class="mh-day-start"><h2>${can.length ? __("Create new") : __("For you")}</h2><div>${buttons.join("")}</div></section>` : ""}
			${last.length ? `<section class="mh-day-last"><h2>${__("Opened last")}</h2><div>${last.map((r) => `<button type="button" data-form="${esc(r.doctype)}" data-name="${esc(r.name)}" title="${esc(r.name)}"><b dir="auto">${esc(r.title)}</b><span>${esc(window.__(r.doctype))}</span></button>`).join("")}</div></section>` : ""}`);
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
			${rest ? `<div class="mh-day-others"><h2>${mine.length ? __("More sections") : __("All sections")}</h2><div>${rest}</div></div>` : ""}`);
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
