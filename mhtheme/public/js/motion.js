// Light movement that shows what changed: the rows of a list that has just opened, the parts of a document,
// a line that was added, a status that is now another one. Nothing waits for it, and nothing moves for
// someone who asked their computer for less motion.
import { boot, prefs } from "./core";

const less = window.matchMedia("(prefers-reduced-motion: reduce)");
export const EASE = "cubic-bezier(0.2, 0.7, 0.3, 1)";
const SOFT = "cubic-bezier(0.16, 1, 0.3, 1)";
const MOST = 14;

export const motion = () => (prefs.motion ? prefs.motion === "on" : !!boot.motion);
export const moves = () => motion() && !less.matches && !document.hidden;

export function apply_motion() {
	document.documentElement.setAttribute("data-mh-motion", motion() ? "on" : "off");
}

// What is on screen comes up a little, one after the other. The rest is simply there.
export function rise(elements, { step = 22, by = 8 } = {}) {
	if (!moves()) return;
	[...elements]
		.filter((el) => el.isConnected && el.offsetHeight && el.getBoundingClientRect().top < window.innerHeight)
		.slice(0, MOST)
		.forEach((el, i) =>
			el.animate([{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: "none" }], { duration: 220, delay: i * step, easing: EASE, fill: "backwards" })
		);
}

export function setup_motion() {
	apply_motion();
	lists();
	documents();
	lines();
}

// A list draws its rows again whenever somebody saves a document. They only move when the list is opened, or
// when its filters or its order change: then what stays goes to its new place, and only what is new comes in.
function lists() {
	const List = frappe.views.ListView;
	if (!List) return;
	const { render_list } = List.prototype;
	List.prototype.render_list = function (...args) {
		const out = render_list.apply(this, args);
		const now = JSON.stringify([this.get_filters_for_args?.(), this.sort_selector?.sort_by, this.sort_selector?.sort_order]);
		const before = this.mh_places;
		const rows = rows_of(this.$result);
		this.mh_places = new Map(rows.map((r) => [r.name, r.top]));
		if (!this.data?.length || this.mh_moved === now) return out;
		const opened = !this.mh_moved;
		this.mh_moved = now;
		if (!moves()) return out;
		opened ? arrive(rows) : rearrange(rows, before || new Map());
		return out;
	};
	$(document).on("page-change", () => {
		if (window.cur_list) window.cur_list.mh_moved = null;
	});
}

function rows_of($result) {
	return $result
		.find(".list-row-container")
		.has(".list-row")
		.get()
		.map((el) => ({ el, top: el.offsetTop, name: el.querySelector(".list-row-checkbox")?.dataset.name }));
}

const in_view = (rows) => rows.filter((r) => r.el.offsetHeight && r.el.getBoundingClientRect().top < window.innerHeight).slice(0, 24);

// The first rows follow each other closely and the later ones closer still, so a long list is not a long wait.
function arrive(rows) {
	in_view(rows).forEach(({ el }, i) => {
		const delay = Math.round(150 * (1 - Math.exp(-i / 6)));
		el.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, offset: 0.55 }, { opacity: 1, transform: "none" }], { duration: 360, delay, easing: SOFT, fill: "backwards" });
		for (const bar of el.querySelectorAll(".progress-bar")) {
			bar.animate([{ width: "0" }, { width: bar.style.width || "100%" }], { duration: 520, delay: delay + 120, easing: SOFT, fill: "backwards" });
		}
	});
}

function rearrange(rows, before) {
	for (const { el, top, name } of in_view(rows)) {
		if (!before.has(name)) {
			el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 60, easing: "ease-out", fill: "backwards" });
			continue;
		}
		// From far away it would fly over the whole page, so it comes from a little further than it needs.
		const by = Math.max(-240, Math.min(240, before.get(name) - top));
		if (by) el.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 320, easing: SOFT });
	}
}

function documents() {
	let shown, status;
	const id = (frm) => `${frm.doctype}/${frm.docname}`;
	const pill = (frm) => frm.page.wrapper.find(".page-head .indicator-pill:visible, .page-head .es-badge:visible").first();
	$(document).on("page-change", () => {
		if (frappe.get_route()?.[0] !== "Form") shown = null;
	});
	// The first save gives a document its name. It is still the same one.
	$(document).on("rename", (e, doctype, old, name) => {
		if (shown === `${doctype}/${old}`) shown = `${doctype}/${name}`;
	});
	$(document).on("form-refresh", (e, frm) => {
		if (!frm?.doc) return;
		if (shown !== id(frm)) {
			shown = id(frm);
			rise([...frm.$wrapper.find(".form-tabs-list, .mh-path, .form-section, .mh-card, .mh-unfold")], { step: 30 });
		} else {
			const $pill = pill(frm);
			if ($pill.length && status !== $pill.text().trim() && moves()) {
				$pill[0].animate([{ transform: "scale(0.8)" }, { transform: "scale(1.08)", offset: 0.6 }, { transform: "none" }], { duration: 320, easing: EASE });
			}
		}
		status = pill(frm).text().trim();
	});
}

function lines() {
	const adds = ".grid-add-row, .grid-insert-row, .grid-insert-row-below";
	// On the way down, because the grid keeps the press to itself.
	document.addEventListener("click", (e) => {
		const grid = e.target.closest?.(adds)?.closest(".grid-field");
		if (!grid) return;
		const before = new Set(grid.querySelectorAll(".grid-body .grid-row"));
		setTimeout(() => {
			if (!moves()) return;
			for (const row of grid.querySelectorAll(".grid-body .grid-row")) {
				if (!before.has(row)) row.animate([{ background: "var(--mh-brand-line)" }, { background: "transparent" }], { duration: 700, easing: "ease-out" });
			}
		}, 60);
	}, true);
}
