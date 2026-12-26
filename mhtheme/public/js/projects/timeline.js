// Bars on a line of time. How much of a bar is filled is the work done, and the line of today says how
// much should be. What runs past its end leaves a tail up to today, so late work is as long as it is late.
import { esc } from "../core";
import { short_date } from "../words";
import { __ } from "../text";

const diff = (a, b) => frappe.datetime.get_day_diff(a, b);
const add = (date, n) => frappe.datetime.add_days(date, n);
const least = (dates) => dates.filter(Boolean).sort()[0];
const most = (dates) => dates.filter(Boolean).sort().pop();
// Beyond these, old and distant bars would press the others together.
const BACK = 60;
const AHEAD = 200;

export function timeline(rows, today, { head = "" } = {}) {
	const from = most([least([...rows.map((r) => r.from || r.to), add(today, -7)]), add(today, -BACK)]);
	const to = least([most([...rows.map((r) => r.to || r.from), add(today, 14)]), add(today, AHEAD)]);
	const span = diff(to, from) + 1;
	const at = (date) => Math.min(Math.max((diff(date, from) / span) * 100, 0), 100);
	const style = (a, b) => `inset-inline-start:${at(a).toFixed(2)}%;inline-size:${Math.max(at(add(b, 1)) - at(a), 0.6).toFixed(2)}%`;
	const bar = (r) => {
		if (!r.from && !r.to) return `<span class="mh-no-date">${__("No dates yet")}</span>`;
		const [a, b] = [r.from || r.to, r.to || r.from];
		if (b < from || a > to) return "";
		const tail = r.late && r.to < today ? `<s style="${style(add(b, 1), add(today, -1))}"></s>` : "";
		const title = esc(`${r.what}: ${short_date(a)} - ${short_date(b)}`);
		if (r.milestone) return `<u style="inset-inline-start:${at(b).toFixed(2)}%" title="${title}"></u>${tail}`;
		return `<b class="${r.group ? "is-group" : ""}${r.done === true ? " is-done" : ""}" style="${style(a, b)}" title="${title}"><i style="inline-size:${Math.min(r.progress, 100)}%"></i></b>${tail}`;
	};
	const line = `<em style="inset-inline-start:${at(today).toFixed(2)}%"></em>`;
	const narrow = window.matchMedia("(max-width: 860px)").matches;
	// The word "Today" has its place, so a date that would be under it is left out.
	const ticks = marks(from, to, span, narrow)
		.filter((d) => at(d) < (narrow ? 84 : 95) && (at(d) > at(today) ? at(d) - at(today) > (narrow ? 11 : 6) : at(today) - at(d) > (narrow ? 25 : 13)))
		.map((d) => `<span style="inset-inline-start:${at(d).toFixed(2)}%">${short_date(d, span > 120 ? { month: "short" } : undefined)}</span>`).join("");
	return `<div class="mh-time"><div class="mh-time-row mh-time-head"><div>${head}</div><div class="mh-track">${ticks}<strong style="inset-inline-start:${at(today).toFixed(2)}%">${__("Today")}</strong></div><div></div></div>
		${rows.map((r, n) => `<div class="mh-time-row ${r.group ? "is-group" : ""} ${r.under ? "is-under" : ""}" data-n="${n}"><div>${r.name_html}</div><div class="mh-track">${line}${bar(r)}</div><div>${r.end_html || ""}</div></div>`).join("")}</div>`;
}

// Weeks while they fit, then months.
function marks(from, to, span, narrow) {
	const out = [];
	if (span > 120) {
		let [y, m] = from.split("-").map(Number);
		for (;;) {
			m += 1;
			if (m > 12) [y, m] = [y + 1, 1];
			const d = `${y}-${String(m).padStart(2, "0")}-01`;
			if (d > to) return out;
			out.push(d);
		}
	}
	const step = (span <= 35 ? 7 : span <= 70 ? 14 : 21) * (narrow ? 2 : 1);
	for (let d = from; d <= to; d = add(d, step)) out.push(d);
	return out;
}
