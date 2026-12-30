// The first line of Today and of a module's home says what the page is, so the bar above it is not needed. But other
// apps put their own things in that bar, such as a company switcher or a button for the language. So the bar only
// joins the first line when all of it fits at the end of that line, and the line keeps exactly that much room.
// Anything this cannot place leaves the bar as it was, with a line of its own.
const PAGES = "#page-mh-home, #page-mh-today";
const known = new WeakSet();

export function setup_home_heads() {
	const look = () => document.querySelectorAll(PAGES).forEach((page) => {
		if (known.has(page) || !page.querySelector(".page-head .page-actions")) return;
		known.add(page);
		follow(page);
	});
	look();
	$(document).on("page-change", look);
}

const seen = (el) => el.getClientRects().length > 0 && getComputedStyle(el).position !== "absolute";

function follow(page) {
	const head = page.querySelector(".page-head");
	const content = head.querySelector(".page-head-content") || head;
	const actions = head.querySelector(".page-actions");
	let wait;
	const measure = () => {
		wait = 0;
		if (!page.offsetWidth) return;
		page.classList.remove("mh-joined");
		// What stands in the bar without being its title or its buttons.
		const title = head.querySelector(".page-title");
		const strange = [...content.querySelectorAll("*")].some((el) => !el.contains(actions) && !actions.contains(el) && !title?.contains(el) && !(title && el.contains(title)) && el.children.length === 0 && seen(el));
		const wide = Math.ceil([...actions.children].filter(seen).reduce((all, el) => Math.max(all, Math.abs(el.getBoundingClientRect()[start()] - content_end(actions))), 0));
		const room = page.clientWidth;
		if (strange || room < 1000 || wide > room * 0.36) return;
		page.style.setProperty("--mh-head-room", `${wide + 12}px`);
		page.classList.add("mh-joined");
	};
	const soon = () => (wait ||= requestAnimationFrame(measure));
	new MutationObserver(soon).observe(content, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style"] });
	new ResizeObserver(soon).observe(page);
	document.fonts?.ready.then(soon);
	soon();
}
const rtl = () => document.documentElement.dir === "rtl";
const start = () => (rtl() ? "right" : "left");
const content_end = (el) => el.getBoundingClientRect()[rtl() ? "left" : "right"];
