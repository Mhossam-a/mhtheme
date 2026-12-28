// A small menu at a point of the page, for one tab and for the list of all of them.
import { esc } from "../core";
import { picture } from "../icons";

let $menu, back;

export function close_menu() {
	if (!$menu) return;
	$menu.remove();
	$menu = null;
	document.removeEventListener("pointerdown", outside, true);
	back?.focus?.({ preventScroll: true });
}

const outside = (e) => !$menu[0].contains(e.target) && !back?.contains?.(e.target) && close_menu();

// items: { label, small, icon, part, on, current, run }, or null for a line between them
export function open_menu(at, items, from) {
	close_menu();
	back = from;
	$menu = $(`<div class="mh-tabs-menu" role="menu">${items
		.map((item, i) =>
			item
				? `<button type="button" role="menuitem" data-i="${i}" ${item.part ? `data-mh-part="${esc(item.part)}"` : ""} class="${item.current ? "is-current" : ""}">${
						item.icon ? picture(item.icon) : ""
					}<span dir="auto">${esc(item.label)}</span>${item.small ? `<small><bdi>${esc(item.small)}</bdi></small>` : ""}${item.unsaved ? '<i class="mh-tab-dot"></i>' : ""}</button>`
				: "<hr>"
		)
		.join("")}</div>`)
		.on("click", "button", (e) => {
			const { run } = items[e.currentTarget.dataset.i];
			close_menu();
			run();
		})
		.on("keydown", (e) => {
			if (e.key === "Escape" || e.key === "Tab") {
				e.preventDefault();
				e.stopPropagation();
				return close_menu();
			}
			const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
			if (!by) return;
			e.preventDefault();
			const all = [...$menu.find("button")];
			all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus();
		})
		.appendTo(document.body);
	const box = $menu[0].getBoundingClientRect();
	const left = document.documentElement.dir === "rtl" ? at.x - box.width : at.x;
	$menu.css({ left: Math.max(8, Math.min(left, window.innerWidth - box.width - 8)), top: Math.min(at.y, Math.max(8, window.innerHeight - box.height - 8)) });
	document.addEventListener("pointerdown", outside, true);
	($menu.find(".is-current")[0] || $menu.find("button")[0])?.focus({ preventScroll: true });
}
