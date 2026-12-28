// Puts the tabs in another order with the mouse. The tab follows the pointer, and the others make room.
import { moves } from "../motion";

const kind = (li) => ["is-fixed", "is-pinned"].map((c) => li.classList.contains(c)).join();

export function setup_order(list, done) {
	list.addEventListener("pointerdown", (e) => {
		const li = e.target.closest(".mh-tab");
		if (!li || e.button || e.pointerType === "touch" || li.classList.contains("is-fixed") || e.target.closest(".mh-tab-close")) return;
		let from = e.clientX, moved = false;

		const move = (e) => {
			if (!moved && Math.abs(e.clientX - from) < 6) return;
			if (!moved) {
				moved = true;
				li.classList.add("is-held");
				li.setPointerCapture?.(e.pointerId);
			}
			const by = e.clientX - from;
			li.style.transform = `translateX(${by}px)`;
			const box = li.getBoundingClientRect();
			const next = by > 0 === (document.documentElement.dir === "rtl") ? li.previousElementSibling : li.nextElementSibling;
			// A pinned tab stays among the pinned ones.
			if (!next || kind(next) !== kind(li)) return;
			const other = next.getBoundingClientRect();
			const passed = by > 0 ? box.right > other.left + other.width / 2 : box.left < other.left + other.width / 2;
			if (!passed) return;
			li.style.transform = "";
			const before = li.getBoundingClientRect().left;
			if (next === li.previousElementSibling) next.before(li);
			else next.after(li);
			// The place of the tab is another one now, so the pointer is that much closer to it.
			from += li.getBoundingClientRect().left - before;
			li.style.transform = `translateX(${e.clientX - from}px)`;
			const now = next.getBoundingClientRect().left;
			if (moves()) next.animate([{ transform: `translateX(${other.left - now}px)` }, { transform: "none" }], { duration: 140, easing: "ease-out" });
		};
		const stop = () => {
			for (const name of ["pointerup", "pointercancel"]) window.removeEventListener(name, stop, true);
			window.removeEventListener("pointermove", move, true);
			if (!moved) return;
			li.classList.remove("is-held");
			li.style.transform = "";
			// Letting go of a tab is not a press on it.
			const quiet = (e) => (e.preventDefault(), e.stopPropagation());
			window.addEventListener("click", quiet, { capture: true, once: true });
			setTimeout(() => window.removeEventListener("click", quiet, true));
			done([...list.children].map((c) => c.dataset.key));
		};
		window.addEventListener("pointermove", move, true);
		for (const name of ["pointerup", "pointercancel"]) window.addEventListener(name, stop, true);
	});
}
