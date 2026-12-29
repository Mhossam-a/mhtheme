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

// items: { label, small, icon, part, on, current, run, close }, or null for a line between them. `find` is what the
// field for searching says, for a list that is too long to read.
export function open_menu(at, items, from, find) {
	close_menu();
	back = from;
	$menu = $(`<div class="mh-tabs-menu ${find ? "is-all" : ""}" role="menu">${find ? `<input type="search" class="mh-tabs-find" placeholder="${esc(find)}" aria-label="${esc(find)}">` : ""}${items
		.map((item, i) =>
			item
				? `<div class="mh-tabs-row"><button type="button" role="menuitem" data-i="${i}" ${item.part ? `data-mh-part="${esc(item.part)}"` : ""} class="${item.current ? "is-current" : ""}">${
						item.icon ? picture(item.icon) : ""
					}<span dir="auto">${esc(item.label)}</span>${item.small ? `<small><bdi>${esc(item.small)}</bdi></small>` : ""}${item.unsaved ? '<i class="mh-tab-dot"></i>' : ""}</button>${item.close ? `<button type="button" class="mh-tabs-shut" data-i="${i}" aria-label="${esc(item.close_label)}" title="${esc(item.close_label)}">${picture("close")}</button>` : ""}</div>`
				: "<hr>"
		)
		.join("")}</div>`)
		.on("click", "button", (e) => {
			const { run, close } = items[e.currentTarget.dataset.i];
			close_menu();
			(e.currentTarget.classList.contains("mh-tabs-shut") ? close : run)();
		})
		.on("input", ".mh-tabs-find", (e) => {
			const words = e.target.value.trim().toLowerCase();
			for (const row of $menu[0].querySelectorAll(".mh-tabs-row")) {
				const { label, small, icon } = items[row.firstElementChild.dataset.i];
				row.hidden = !!words && (!icon || !`${label} ${small || ""}`.toLowerCase().includes(words));
			}
		})
		.on("keydown", (e) => {
			if (e.key === "Enter" && e.target.matches(".mh-tabs-find")) {
				e.preventDefault();
				return $menu.find(".mh-tabs-row:not([hidden]) [role=menuitem]").first().trigger("click");
			}
			if (e.key === "Escape" || e.key === "Tab") {
				e.preventDefault();
				e.stopPropagation();
				return close_menu();
			}
			const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
			if (!by) return;
			e.preventDefault();
			const all = [...$menu.find(".mh-tabs-find, .mh-tabs-row:not([hidden]) [role=menuitem]")];
			all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus();
		})
		.appendTo(document.body);
	const box = $menu[0].getBoundingClientRect();
	const left = document.documentElement.dir === "rtl" ? at.x - box.width : at.x;
	// It keeps its size while the search makes it shorter.
	$menu.css({ width: box.width, left: Math.max(8, Math.min(left, window.innerWidth - box.width - 8)), top: Math.min(at.y, Math.max(8, window.innerHeight - box.height - 8)) });
	document.addEventListener("pointerdown", outside, true);
	($menu.find(".mh-tabs-find")[0] || $menu.find(".is-current")[0] || $menu.find("button")[0])?.focus({ preventScroll: true });
}
