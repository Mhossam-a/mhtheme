// What other apps put on the pages of ERPNext, such as a company switcher or a band with the name of the company,
// comes in colours of its own: a red band over a document reads as an error. The part stays where it is and does what
// it did. It stands on the ground of the page, and keeps its colour as an edge or a mark, so companies stay apart.
const OURS = '[class*="mh-"], [class*="es-"], .btn, .indicator-pill, .form-message, .frappe-control, .form-dashboard, .ql-editor, .modal, .desk-alert, .widget, svg';
const HEAD = ".page-head";

const rgb = (value) => {
	const [r, g, b, a = 1] = (value.match(/[\d.]+/g) || []).map(Number);
	return { r, g, b, a, tint: Math.max(r, g, b) - Math.min(r, g, b), light: (r + g + b) / 3 };
};
const dark = () => document.documentElement.getAttribute("data-theme") === "dark";

// A soft tint on a light page, or anything light on a dark one.
function is_foreign(el) {
	const ground = rgb(getComputedStyle(el).backgroundColor);
	if (!(ground.a > 0.2)) return false;
	return dark() ? ground.light > 150 : ground.tint > 7 && ground.light > 190;
}

function strongest(el) {
	const style = getComputedStyle(el);
	const found = [style.borderInlineStartColor, style.borderLeftColor, ...[...el.querySelectorAll("*")].slice(0, 8).map((e) => getComputedStyle(e).backgroundColor)].map(rgb).filter((c) => c.a > 0.5 && c.tint > 40);
	const best = found.sort((a, b) => b.tint - a.tint)[0];
	return best ? `rgb(${best.r} ${best.g} ${best.b})` : "var(--mh-line-strong)";
}

function mark(el, kind) {
	el.removeAttribute("data-mh-guest");
	if (!is_foreign(el)) return;
	const color = strongest(el);
	if (el.style.getPropertyValue("--mh-guest") !== color) el.style.setProperty("--mh-guest", color);
	el.setAttribute("data-mh-guest", kind);
}

function look(page) {
	page.querySelectorAll(`${HEAD} *`).forEach((el) => {
		if (!el.closest(OURS.replace('[class*="mh-"], ', "")) && !/(^|\s)mh-/.test(el.className) && !el.parentElement.closest("[data-mh-guest]")) mark(el, "pill");
	});
	page.querySelectorAll('.std-form-layout .frappe-control[data-fieldname="company"]').forEach((el) => mark(el, "field"));
	const width = page.clientWidth;
	page.querySelectorAll(".page-wrapper > *, .page-content > *, .page-body > *, .layout-main > *, .layout-main-section-wrapper > *, .layout-main-section > *, .form-layout > *, .std-form-layout > *").forEach((el) => {
		if (el.matches(OURS) || el.closest(HEAD) || el.offsetHeight > 72 || el.offsetWidth < width * 0.4 || !el.textContent.trim()) return;
		mark(el, "band");
	});
}

export function setup_guests() {
	const watched = new WeakSet();
	let timer;
	const later = () => {
		clearTimeout(timer);
		timer = setTimeout(now, 120);
	};
	const now = () => {
		const page = frappe.container?.page;
		if (!page?.isConnected) return;
		const head = page.querySelector(HEAD);
		if (head && !watched.has(head)) {
			watched.add(head);
			new MutationObserver(later).observe(head, { childList: true, subtree: true });
		}
		try {
			look(page);
		} catch (error) {
			console.error("mhtheme: guests", error);
		}
	};
	$(document).on("page-change form-refresh mh-company", () => [0, 600, 2000].forEach((wait) => setTimeout(later, wait)));
	new MutationObserver(later).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
	later();
}
