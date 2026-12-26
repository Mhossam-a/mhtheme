// The shapes of the ribbons. Everything is drawn from right to left. In a left-to-right language the
// whole drawing is flipped with CSS, so there is one set of shapes to keep right.

// The end is cut at a slight angle, like cloth.
const cut = (t) => Math.min(t * 0.18, 8);

// Leaves the bundle at height `yb`, reaches its own row at `yr`, and ends at `x`.
export function thread({ width, turn, x, yb, yr, t }) {
	const r = t / 2;
	const foot = x + cut(t);
	const straight = Math.max(turn, foot);
	if (straight >= width) return { d: "M0 0Z", spine: "M0 0" };
	const mid = (width + straight) / 2;
	const light = r * 0.34;
	return {
		d: `M${width} ${yb - r}C${mid} ${yb - r} ${mid} ${yr - r} ${straight} ${yr - r}L${x} ${yr - r}L${foot} ${yr + r}L${straight} ${yr + r}C${mid} ${yr + r} ${mid} ${yb + r} ${width} ${yb + r}Z`,
		spine: `M${width} ${yb - light}C${mid} ${yb - light} ${mid} ${yr - light} ${straight} ${yr - light}L${foot} ${yr - light}`,
	};
}

// A straight ribbon. `y` is its middle.
export function strip({ from, to, y, t }) {
	const r = t / 2;
	const foot = Math.min(to + cut(t), from);
	return {
		d: `M${from} ${y - r}L${to} ${y - r}L${foot} ${y + r}L${from} ${y + r}Z`,
		spine: `M${from} ${y - r * 0.34}L${foot} ${y - r * 0.34}`,
	};
}

// Splits one item by how far its pieces went. `steps[i]` is how much reached stage `i`, so what reached a
// stage and not the next one is a ribbon that ends there. What went furthest is on top.
export function lanes({ steps, thick, top }) {
	const all = steps[0] || 1;
	const reached = steps.map((q, i) => Math.min(...steps.slice(0, i + 1)));
	const out = [];
	let y = top;
	for (let i = steps.length - 1; i >= 0; i--) {
		const share = (reached[i] - (reached[i + 1] || 0)) / all;
		if (share < 0.0001) continue;
		const t = Math.max(thick * share, THINNEST);
		out.push({ stage: i, t, y: y + t / 2 });
		y += t;
	}
	return out;
}

// A straight piece between two days. The last piece has the cut end.
export function piece({ from, to, y, t, round }) {
	return round ? strip({ from, to, y, t }).d : `M${from} ${y - t / 2}L${to} ${y - t / 2}L${to} ${y + t / 2}L${from} ${y + t / 2}Z`;
}

export const THINNEST = 3;

// Thickness is the amount on one scale for the whole drawing. Only what would be too thin to see gets
// the smallest thickness instead.
export function lay_out(rows, { xs, room, bundle, least, spare = 0, counted }) {
	const total = rows.reduce((sum, r) => sum + r.value, 0);
	const scale = counted ? Math.min(20, bundle / Math.max(total, 1)) : total ? bundle / total : 0;
	const sorted = [...rows].sort(
		(a, b) => b.station - a.station || b.days - a.days || !!a.rest - !!b.rest || b.value - a.value
	);
	const at = {};
	let y = 8;
	for (const row of sorted) {
		const t = Math.max(row.value * scale, THINNEST);
		const h = Math.max(least, t + spare + 9);
		at[row.id] = { x: xs[row.station], y, h, t };
		y += h;
	}
	const extra = Math.max(0, room - y - 14) / Math.max(sorted.length, 1);
	sorted.forEach((row, i) => {
		const p = at[row.id];
		p.y += extra * i;
		p.h += Math.min(extra, 44);
		p.top = p.y;
		p.y += spare ? p.t / 2 + 6 : p.h / 2;
	});
	y += extra * sorted.length;
	const height = y + 14;
	const gap = 3;
	// The bundle leaves the side at the height of the middle of the rows.
	const middle = sorted.length ? (at[sorted[0].id].y + at[sorted[sorted.length - 1].id].y) / 2 : 0;
	let b = middle - (sorted.reduce((sum, r) => sum + at[r.id].t, 0) + gap * (sorted.length - 1)) / 2;
	for (const row of sorted) {
		const p = at[row.id];
		p.b = b + p.t / 2;
		b += p.t + gap;
	}
	return { at, height, scale, rows: sorted };
}
