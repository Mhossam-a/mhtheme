import { __ } from "./text";
import { picture } from "./icons";

// Everything that slides sideways, in the theme and in ERPNext, behaves in one way: a soft edge where there
// is more, an arrow to go there with a mouse, the arrow keys from the keyboard, and what is chosen in view.
const SLIDES = ".mh-scroll, .mh-cal-scroll, .mh-day-new section > div, .form-tabs, .kn-board, .kn-column-chips, .kanban, .report-wrapper .dt-scrollable";
const ARROWS = ".mh-scroll, .mh-cal-scroll, .kn-board, .kanban, .form-tabs";
// A board starts a few points in, and that is not something to go back to.
const EDGE = 16;
const watched = new WeakSet();

const rtl = () => frappe.utils.is_rtl();
const sizes = window.ResizeObserver && new ResizeObserver((entries) => entries.forEach((entry) => mark(entry.target)));

// How much is left on each side. In Arabic the scroll position counts down from zero.
export function mark(el) {
	if (!el.isConnected) return;
	const past = Math.abs(el.scrollLeft);
	const left = el.scrollWidth - el.clientWidth - past;
	const slides = el.scrollWidth - el.clientWidth > 4;
	el.toggleAttribute("data-slides", slides);
	el.toggleAttribute("data-before", slides && past > EDGE);
	el.toggleAttribute("data-after", slides && left > EDGE);
	if (slides && !el.hasAttribute("tabindex") && !el.querySelector("a[href], button, [role=tab]")) el.tabIndex = 0;
	const arrows = el.mh_arrows;
	if (arrows) {
		arrows.hidden = !slides || !el.offsetParent;
		arrows.style.setProperty("--mh-slide-height", `${el.clientHeight}px`);
		arrows.children[0].disabled = past <= EDGE;
		arrows.children[1].disabled = left <= EDGE;
	}
}

export function go(el, way) {
	const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	el.scrollBy({ left: way * (rtl() ? -1 : 1) * Math.max(120, el.clientWidth * 0.75), behavior: calm ? "auto" : "smooth" });
}

function watch(el) {
	if (watched.has(el)) return mark(el);
	watched.add(el);
	el.classList.add("mh-slide");
	el.addEventListener("scroll", () => requestAnimationFrame(() => mark(el)), { passive: true });
	el.addEventListener("keydown", (e) => {
		if (e.target !== el || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
		e.preventDefault();
		go(el, (e.key === "ArrowRight") !== rtl() ? 1 : -1);
	});
	sizes?.observe(el);
	if (el.firstElementChild) sizes?.observe(el.firstElementChild);
	if (el.matches(ARROWS)) add_arrows(el);
	if (el.matches(".form-tabs")) el.addEventListener("click", (e) => show(el, e.target.closest(".nav-item")));
	mark(el);
}

function add_arrows(el) {
	const box = document.createElement("div");
	box.className = "mh-arrows";
	// The names on the first side of a calendar stay, so its first arrow stands after them.
	if (el.matches(".mh-cal-scroll")) box.classList.add("is-calendar");
	if (el.matches(".form-tabs")) {
		box.classList.add("is-tabs");
		if (getComputedStyle(el.parentElement).position === "static") el.parentElement.style.position = "relative";
	}
	box.innerHTML = `<button type="button" aria-label="${__("Previous")}">${picture("back")}</button><button type="button" aria-label="${__("Next")}">${picture("back")}</button>`;
	box.children[0].addEventListener("click", () => go(el, -1));
	box.children[1].addEventListener("click", () => go(el, 1));
	el.before(box);
	el.mh_arrows = box;
}

// Brings one item into view without moving the page up or down.
export function show(el, item) {
	if (!item) return;
	const [a, b] = [el.getBoundingClientRect(), item.getBoundingClientRect()];
	if (b.left < a.left + 24 || b.right > a.right - 24) el.scrollBy({ left: (b.left + b.right - a.left - a.right) / 2, behavior: "auto" });
}

export function watch_slides(root = document) {
	for (const el of root.querySelectorAll(SLIDES)) watch(el);
}

export function setup_slides() {
	let waiting;
	const look = () => {
		waiting ||= setTimeout(() => {
			waiting = 0;
			watch_slides();
		}, 200);
	};
	new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
	look();
}
