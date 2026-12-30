// A section opens out of its own place on the desktop, so it is clear where the page came from. The desktop stays on
// screen until the page is there, so nothing is waited for that would not be waited for without it.
import { EASE, moves } from "../motion";

const LONGEST = 700; // A page that takes longer opens without it.

export function grow(from, open) {
	if (!document.startViewTransition || !moves()) return open();
	const r = from.getBoundingClientRect();
	const place = `inset(${r.top}px ${window.innerWidth - r.right}px ${window.innerHeight - r.bottom}px ${r.left}px round 8px)`;
	const root = document.documentElement;
	let came;
	root.classList.add("mh-growing");
	const passing = document.startViewTransition(
		() =>
			new Promise((done) => {
				const timer = setTimeout(done, LONGEST);
				$(document).one("page-change.mh-grow", () => {
					came = true;
					clearTimeout(timer);
					// The page draws itself after it says that it is the one on screen.
					setTimeout(done, 40);
				});
				open();
			})
	);
	passing.ready.then(
		() => {
			// What opens in another window, or slowly, has nothing to show.
			if (!came) return passing.skipTransition();
			root.animate([{ clipPath: place }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], { duration: 260, easing: EASE, pseudoElement: "::view-transition-new(root)" });
		},
		() => {}
	);
	passing.finished.catch(() => {}).finally(() => {
		$(document).off("page-change.mh-grow");
		root.classList.remove("mh-growing");
	});
}
