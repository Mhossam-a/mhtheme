// The arrows go to the nearest one in their direction, as the eye does, whatever sheet it is on.
const WAYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function walk(all, e) {
	const way = WAYS[e.key];
	if (!way || e.altKey || e.ctrlKey || e.metaKey) return false;
	e.preventDefault();
	const middle = (el) => {
		const r = el.getBoundingClientRect();
		return [r.left + r.width / 2, r.top + r.height / 2];
	};
	const [x, y] = middle(e.currentTarget);
	let best, least = Infinity;
	for (const el of all) {
		const [a, b] = middle(el);
		const ahead = (a - x) * way[0] + (b - y) * way[1];
		const aside = Math.abs((a - x) * way[1]) + Math.abs((b - y) * way[0]);
		if (el === e.currentTarget || ahead < 8 || aside > ahead * 2 || ahead + aside * 2 >= least) continue;
		least = ahead + aside * 2;
		best = el;
	}
	best?.focus();
	return true;
}
