import { boot } from "./core";

// The area someone works in gives the desk its colour. It is remembered for this browser tab.
const KEY = "mhtheme:area";

export function last_area() {
	try {
		return sessionStorage.getItem(KEY);
	} catch {
		return null;
	}
}

export function set_area(key) {
	document.documentElement.setAttribute("data-mh-area", key);
	$(".mh-rail [data-key]").each((i, b) => b.setAttribute("aria-pressed", b.dataset.key === key));
	if (!boot.areas.some((a) => a.key === key)) return;
	try {
		sessionStorage.setItem(KEY, key);
	} catch {
		// Without storage the desk falls back to the first area that has the screen.
	}
}

const holds = (area, screen) =>
	area.screens.includes(screen) || area.stations.some((s) => s.doctypes.includes(screen));

export function area_of(screen) {
	const last = last_area();
	return [...boot.areas].sort((a, b) => (b.key === last) - (a.key === last)).find((a) => holds(a, screen));
}
