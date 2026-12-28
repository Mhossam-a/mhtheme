// Light movement that shows what changed: the rows of a list that has just opened, the parts of a document,
// a line that was added, a status that is now another one. Nothing waits for it, and nothing moves for
// someone who asked their computer for less motion.
import { boot, prefs } from "./core";

const less = window.matchMedia("(prefers-reduced-motion: reduce)");
const EASE = "cubic-bezier(0.2, 0.7, 0.3, 1)";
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

// A list draws its rows again whenever somebody saves a document. They only move when the list is opened or
// its filters change.
function lists() {
	const List = frappe.views.ListView;
	if (!List) return;
	const { render_list } = List.prototype;
	List.prototype.render_list = function (...args) {
		const out = render_list.apply(this, args);
		const now = JSON.stringify([this.get_filters_for_args?.(), this.sort_selector?.sort_by, this.sort_selector?.sort_order]);
		if (this.data?.length && this.mh_moved !== now) {
			this.mh_moved = now;
			rise(this.$result.find(".list-row-container").has(".list-row"));
		}
		return out;
	};
	$(document).on("page-change", () => {
		if (window.cur_list) window.cur_list.mh_moved = null;
	});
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
