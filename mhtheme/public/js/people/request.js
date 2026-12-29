// One request, with what a person wants to know before answering it: the balance, who else is away, or what was spent.
import { esc, money, number } from "../core";
import { days, short_date } from "../words";
import { __ } from "../text";
import { comma } from "../flow/parts";

const KINDS = {
	"Leave Application": () => __("Leave", null, "one"),
	"Expense Claim": () => __("Expenses"),
	"Employee Advance": () => __("Advance"),
	"Attendance Request": () => __("Attendance correction"),
	"Shift Request": () => __("Shift change"),
};
export const kind_of = (r) => KINDS[r.doctype]();

export const span = (from, to) => (!to || from === to ? short_date(from) : __("{0} to {1}", [short_date(from), short_date(to)]));

// What it is about, in one line.
export function about(r) {
	if (r.doctype === "Leave Application") return [esc(r.what), span(r.from, r.to), r.days ? leave_days(r.days) : ""].filter(Boolean).join(comma());
	if (r.from) return [esc(window.__(r.what)), span(r.from, r.to)].filter(Boolean).join(comma());
	return [r.doctype === "Expense Claim" ? kind_of(r) : [kind_of(r), esc(r.what)].filter(Boolean).join(comma()), r.date ? short_date(r.date) : ""].filter(Boolean).join(comma());
}
export const leave_days = (n) => (n === 0.5 ? __("Half a day") : Number.isInteger(n) ? days(n) : __("{0} days", [number(n)]));

export const has_look = (doctype) => doctype in KINDS;
export const read_request = ({ doctype, name }, silent) => frappe.xcall("mhtheme.people.look", { doctype, name }, "POST", silent ? { silent: true } : undefined);

export function request_html(r) {
	const row = (label, value, late) => (value ? `<div><dt>${label}</dt><dd class="${late ? "is-late" : ""}">${value}</dd></div>` : "");
	const after = r.balance && r.docstatus === 0 ? r.balance.left - r.days : null;
	const away = (r.away || []).map((a) => `${esc(a.who)} <span class="mh-dim">${span(a.from, a.to)}${a.open ? comma() + __("not agreed yet") : ""}</span>`).join("<br>");
	const money_rows = (r.rows || [])
		.map((x) => `<li><span><b>${esc(window.__(x.what))}</b><small>${[x.date ? short_date(x.date) : "", esc(x.note)].filter(Boolean).join(comma())}</small></span><b>${money(x.amount, r.currency)}</b></li>`)
		.join("");
	return `<div class="mh-ask"><dl>
		${row(r.doctype === "Leave Application" ? __("Leave type") : __("For what"), esc(window.__(r.what)))}
		${row(__("When"), r.from ? span(r.from, r.to) : r.date ? short_date(r.date) : "")}
		${row(__("How long"), r.days ? leave_days(r.days) : "")}
		${row(__("Amount"), r.amount ? money(r.amount, r.currency) : "")}
		${row(__("Reason"), esc(r.reason))}
		${after === null ? "" : row(__("Balance left after it"), __("{0} of {1}", [number(after), number(r.balance.total)]), after < 0)}
		${r.doctype === "Leave Application" && r.docstatus === 0 && r.away ? row(__("Also away then"), away || __("Nobody")) : ""}
		${r.files ? row(__("Attached files"), number(r.files)) : ""}
		</dl>${money_rows ? `<ul>${money_rows}</ul>` : ""}</div>`;
}

// The way to the document, and the answer when it is this person's to give.
export function request_foot(r, { open, done }) {
	const $foot = $('<div class="mh-ask-foot"></div>');
	const reply = (agree) => async () => {
		$foot.find("button").prop("disabled", true);
		try {
			await send(r, agree);
			done?.();
		} catch {
			// Frappe HR says why, and the request stays as it was.
			$foot.find("button").prop("disabled", false);
		}
	};
	$(`<button type="button" class="btn mh-quiet">${__("Open the document")}</button>`).on("click", open).appendTo($foot);
	if (r.answer) {
		if (r.refuse) $(`<button type="button" class="btn btn-default">${__("Refuse")}</button>`).on("click", reply(false)).appendTo($foot);
		$(`<button type="button" class="btn btn-primary">${__("Agree")}</button>`).on("click", reply(true)).appendTo($foot);
	}
	return $foot;
}

export async function open_request({ doctype, name }, done) {
	const r = await read_request({ doctype, name });
	const dialog = new frappe.ui.Dialog({ title: `${esc(r.who)}${comma()}${kind_of(r)}` });
	const leave = (next) => () => {
		dialog.hide();
		next?.();
	};
	dialog.$body.append(request_html(r), request_foot(r, { open: leave(() => frappe.set_route("Form", doctype, name)), done: leave(done) }));
	dialog.show();
}

export async function send(r, agree) {
	await frappe.xcall("mhtheme.people.answer", { doctype: r.doctype, name: r.name, agree: agree ? 1 : 0, modified: r.modified });
	frappe.show_alert({ message: agree ? __("Agreed. {0} can see it now.", [esc(r.who)]) : __("Refused. {0} can see it now.", [esc(r.who)]), indicator: "gray" });
}

const FIRST = 5;

// A few of them, so what is under the list is still in reach. The first press shows the rest.
export function request_list(requests) {
	const rest = requests.length - FIRST;
	const more = rest > 1 ? `<li><button type="button" class="mh-rest" data-rest-of-them>${__("Show {0} more", [rest])}</button></li>` : "";
	return `<section class="mh-drafts"><h2>${__("Waiting for your answer")}</h2><ul>${request_rows(more ? requests.slice(0, FIRST) : requests)}${more}</ul></section>`;
}

export const show_all = (requests) => (e) => $(e.currentTarget).closest("ul").html(request_rows(requests()));

function request_rows(requests) {
	return requests
		.map((r, n) => `<li><button type="button" data-request="${n}"><span><b>${esc(r.who)}</b><span class="mh-dim">${about(r)}</span></span>
			${r.amount ? `<b>${money(r.amount, r.currency)}</b>` : ""}<span class="mh-do is-other">${__("Look")}</span></button></li>`)
		.join("");
}
