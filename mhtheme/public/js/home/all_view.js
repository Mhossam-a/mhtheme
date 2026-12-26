import { use_theme } from "../appearance";
import { boot, esc, icon } from "../core";
import { doctype_icon } from "../shapes";
import { area_label, late_by, short } from "../words";
import { money_text } from "./area_view";
import { __ } from "../text";

const plain = (text) =>
	text
		.toLowerCase()
		.replace(/[\u064B-\u0652\u0640]/g, "")
		.replace(/[أإآ]/g, "ا")
		.replace(/ى/g, "ي")
		.replace(/ة/g, "ه");

// One box that finds a screen, a report, a customer or a document, and every screen below it.
export class AllView {
	constructor($el) {
		this.$el = $el.addClass("mh-all").html(`
			<input type="search" aria-label="${__("Find anything")}" placeholder="${__("A screen, a customer, a supplier or a document")}">
			<div class="mh-hits" aria-live="polite"></div><div class="mh-groups"></div>`);
		this.$input = $el.find("input");
		this.search = frappe.utils.debounce(() => this.ask(), 250);
		this.$input
			.on("input", () => {
				this.find();
				this.search();
			})
			.on("keydown", (e) => {
				if (e.key === "Enter") $el.find(".mh-hits a, .mh-hits button").first()[0]?.click();
				if (e.key === "Escape" && this.$input.val()) {
					this.$input.val("");
					this.find();
				}
			});
		this.screens();
		this.modules();
		$(`<footer><button type="button">${__("Use the original ERPNext look")}</button></footer>`)
			.on("click", "button", () => use_theme(false))
			.appendTo($el);
	}

	open() {
		if (window.matchMedia("(pointer: fine)").matches) this.$input.trigger("focus").trigger("select");
	}

	screens() {
		const $groups = this.$el.find(".mh-groups");
		for (const area of boot.areas) {
			const $group = $(`<section data-mh-hue="${area.key}"><h2>${esc(area_label(area.key))}</h2></section>`).appendTo($groups);
			for (const screen of area.screens) {
				const { route, label, can_create } = screen_of(screen);
				const $row = $(`<div class="mh-screen"><a href="${esc(frappe.router.make_url(route))}">${doctype_icon(screen)}<span>${esc(label)}</span></a></div>`).appendTo($group);
				$row.find("a").on("click", (e) => go(e, route));
				if (can_create) {
					$(`<button type="button" aria-label="${esc(__("New {0}", [label]))}" title="${esc(__("New {0}", [label]))}">${icon("plus")}</button>`)
						.on("click", () => frappe.new_doc(screen))
						.appendTo($row);
				}
			}
		}
	}

	// The modules ERPNext itself has, for everything the five areas do not cover.
	modules() {
		const spaces = frappe.boot.allowed_workspaces || frappe.boot.workspaces?.pages || [];
		const tops = spaces.filter((s) => !s.parent_page && s.public && !s.is_hidden);
		if (!tops.length) return;
		const $box = $(`<nav class="mh-modules" aria-label="${__("ERPNext modules")}"><h2>${__("ERPNext modules")}</h2></nav>`).appendTo(this.$el);
		for (const s of tops) {
			const route = ["Workspaces", s.name];
			$(`<a href="${esc(frappe.router.make_url(route))}">${esc(__(s.title || s.name))}</a>`)
				.on("click", (e) => go(e, route))
				.appendTo($box);
		}
	}

	known() {
		if (this.names) return this.names;
		const singles = new Set(frappe.boot.single_types || []);
		const listed = new Set(boot.areas.flatMap((a) => a.screens));
		const names = frappe.boot.user.can_read.filter((d) => !singles.has(d)).map((d) => [d, __(d), short(d)]);
		const reports = Object.keys(frappe.boot.user.all_reports || {}).map((r) => [`*${r}`, __(r), __(r)]);
		return (this.names = [...names, ...reports].map(([screen, label, name]) => ({
			screen,
			listed: listed.has(screen),
			first: [label, name, screen].map((t) => plain(t.replace("*", ""))),
		})));
	}

	find() {
		const words = plain(this.$input.val().trim());
		this.$el.find(".mh-groups, .mh-modules").toggle(!words);
		this.words = words;
		this.docs = null;
		this.hits();
	}

	async ask() {
		const { words } = this;
		if (!words || words.length < 2) return;
		const docs = await frappe.xcall("mhtheme.flow.search", { text: this.$input.val().trim() }).catch(() => []);
		if (this.words !== words) return;
		this.docs = docs;
		this.hits();
	}

	hits() {
		const { words, docs } = this;
		const $hits = this.$el.find(".mh-hits").empty();
		if (!words) return;
		const rank = (n) => (n.first.some((t) => t.startsWith(words)) ? 0 : 2) + (n.listed ? 0 : 1);
		const screens = this.known()
			.filter((n) => n.first.some((t) => t.includes(words)))
			.sort((a, b) => rank(a) - rank(b) || a.first[0].length - b.first[0].length)
			.slice(0, 6);
		// A name that starts with the typed letters is most likely what they want. Documents follow.
		if (screens.length) $hits.append(`<h2>${__("Screens")}</h2>`);
		for (const { screen } of screens) {
			const { route, label } = screen_of(screen);
			const kind = screen.startsWith("*") ? __("Report") : "";
			this.hit({ route, name: label, text: kind, picture: doctype_icon(screen) }).appendTo($hits);
		}
		if (docs?.length) $hits.append(`<h2>${__("Documents and names")}</h2>`);
		for (const d of docs || []) {
			const worth = !d.master && !d.counted && d.value ? money_text(d.value) : "";
			const text = [short(d.master ? d.doctype : d.label), worth, d.days ? late_by(d.days) : ""].filter(Boolean).join("، ");
			this.hit({ route: ["Form", d.doctype, d.name], name: d.who, text: frappe.utils.is_rtl() ? text : text.replaceAll("،", ","), picture: '<i class="mh-chip"></i>', area: d.area }).appendTo($hits);
		}
		if (!screens.length && docs && !docs.length) $hits.append(`<p>${__("Nothing has this name. Try a shorter word.")}</p>`);
	}

	hit({ route, name, text, picture, area }) {
		return $(`<a class="mh-hit" ${area ? `data-mh-hue="${area}"` : ""} href="${esc(frappe.router.make_url(route))}">${picture}<b><bdi>${esc(name)}</bdi></b><span>${esc(text)}</span></a>`).on(
			"click",
			(e) => go(e, route)
		);
	}
}

function go(e, route) {
	if (e.ctrlKey || e.metaKey) return;
	e.preventDefault();
	frappe.set_route(route);
}

function screen_of(screen) {
	if (screen.startsWith("*")) {
		const report = screen.slice(1);
		return { route: ["query-report", report], label: __(report) };
	}
	return { route: ["List", screen, "List"], label: short(screen), can_create: frappe.model.can_create(screen) };
}
