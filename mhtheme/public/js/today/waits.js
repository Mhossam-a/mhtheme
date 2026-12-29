// What waits for this person in each module, told by the same boards that the pages of the modules read.
//
// A row says what it is, why now, and what comes next:
//   key    the document it is about, so two modules never show the same work twice
//   late   days late, and due a date, when there is one
//   notes  more about it, already safe to show
//   doc    [doctype, name] to show beside the list      ask  an answer that this person has to give
//   since  when it was asked, for what has no date of its own
//   act    [label, what the button does]     go  opens the document
import { boot, esc, money, number } from "../core";
import { ago, days, days_to, short_date } from "../words";
import { __ } from "../text";
import { act, open_draft } from "../flow/actions";
import { verb } from "../flow/line";
import { comma } from "../flow/parts";
import { settle } from "../accounts/settle";
import { leave_days, open_request } from "../people/request";

// What is due later than this is read on the page of its module.
const SOON = 7;
const soon = (row) => row.late > 0 || !row.due || days_to(row.due) <= SOON;
const late = (due) => (due ? Math.max(-days_to(due), 0) : 0);
const form = (doctype, name) => () => frappe.set_route("Form", doctype, name);
const again = () => $(document).trigger("mh-changed");

// A step without an action, or one that the other side has to take, does not wait for this person.
function of_line(line, step = line.steps[line.current]) {
	if (step?.state !== "now" || !step.action || step.action.kind === "look_order") return null;
	if (["answer", "asked", "working"].includes(step.text) && !step.late) return null;
	const { action } = step;
	const words = verb(step);
	const items = line.items.join(comma()) + (line.count > line.items.length ? ` +${line.count - line.items.length}` : "");
	const target = ["review", "finish", "look"].includes(action.kind) ? `${action.doctype}:${action.name}` : `${line.doctype}:${line.name}`;
	return {
		key: target,
		doc: target.split(/:(.*)/s).slice(0, 2),
		title: esc(line.who || items || line.name),
		late: step.late || 0,
		due: step.due,
		notes: [step.text === "draft" ? __("Draft") : "", line.amount ? money(line.amount, line.currency) : "", line.who ? esc(items) : ""],
		act: [esc(words[0]), () => act(action), esc(words[1])],
		go: form(line.doctype, line.name),
	};
}
const lines = (data) => data.lines.map((l) => of_line(l)).filter(Boolean);

function stock({ lanes }) {
	return Object.values(lanes).flatMap((rows) => (rows || []).map((l) => {
		const row = of_line(l, l.steps[l.step]);
		if (!row || l.who) return row;
		if (l.kind === "return") return { ...row, title: esc(l.party_name), notes: [l.source ? __("Returned to the supplier") : __("Returned by the customer"), ...row.notes, esc(l.items.join(comma()))] };
		const way = [l.source, l.target].filter(Boolean).map(esc);
		return { ...row, notes: [...row.notes, way.length === 2 ? __("From {0} to {1}", way) : way[0]] };
	})).filter(Boolean);
}

function making({ lines: orders, wanted, may }) {
	return [
		...orders.map((l) => of_line(l)).filter(Boolean),
		...(may["Work Order"] ? wanted : []).map((w) => ({
			key: `make:${w.item}`,
			title: esc(w.name),
			late: late(w.due),
			due: w.due,
			notes: [__("Ordered by customers, not being made"), w.who ? esc(w.who) : ""],
			act: [__("Make {0}", [number(w.make)]), () => frappe.set_route("mh-home", "make")],
			go: () => frappe.set_route("mh-home", "make"),
		})),
	];
}

function accounts({ unfinished = [], bank, owed, currency }) {
	const party = (way, flow_on) => (flow_on ? [] : owed?.[way].parties || []).filter((p) => p.late && p.invoices).map((p) => ({
		key: `${p.party_type}:${p.party}`,
		title: esc(p.label),
		late: p.late,
		notes: [money(p.amount, currency)],
		act: [way === "in" ? __("Collect") : __("Pay"), () => settle(way, p.party)],
		go: () => frappe.set_route("mh-home", "accounts"),
	}));
	return [
		...party("in", boot.selling),
		...party("out", boot.buying),
		...unfinished.map((d) => ({
			key: `${d.doctype}:${d.name}`,
			doc: [d.doctype, d.name],
			title: d.who ? esc(d.who) : esc(window.__(d.type || d.doctype)),
			notes: [__("Draft"), esc(window.__(d.doctype)), money(d.amount, d.currency || currency)],
			act: [__("Review"), form(d.doctype, d.name)],
			go: form(d.doctype, d.name),
		})),
		...(bank ? [{ key: "bank", title: __("Bank transactions to match: {0}", [number(bank)]), notes: [], act: [__("Match"), () => window.open("/banking", "_self")], go: () => window.open("/banking", "_self") }] : []),
	];
}

const projects = ({ mine }) => mine.map((t) => ({
	key: `Task:${t.name}`,
	doc: ["Task", t.name],
	title: esc(t.what),
	late: t.late,
	due: t.to,
	notes: [t.project_name ? esc(t.project_name) : ""],
	act: t.may ? [__("Done"), () => frappe.xcall("mhtheme.projects.finish", { task: t.name, done: 1 }).then(() => {
		frappe.show_alert({ message: __("Done: {0}", [esc(t.what)]), indicator: "gray" });
		again();
	})] : null,
	go: form("Task", t.name),
}));

const assets = ({ repairs, services }) => [
	...repairs.map((r) => ({ key: `Asset Repair:${r.name}`, doc: ["Asset Repair", r.name], title: esc(r.what), notes: [__("Broken"), r.days ? __("For {0}", [days(r.days)], "time") : __("Since today"), esc(r.text)], act: [__("Open"), form("Asset Repair", r.name)], go: form("Asset Repair", r.name) })),
	...services.map((s) => ({ key: `Asset Maintenance Log:${s.name}`, doc: ["Asset Maintenance Log", s.name], title: esc(s.task || __("Service")), late: late(s.due), due: s.due, notes: [esc(s.what), esc(s.who || "")], act: [__("Open"), () => frappe.set_route("mh-home", "assets")], go: form("Asset Maintenance Log", s.name) })),
];

const support = ({ issues, claims, may }) => [
	...(may.answer ? issues : []).filter((i) => i.turn === "ours" && (i.mine || !i.who.length)).map((i) => ({
		key: `Issue:${i.name}`, doc: ["Issue", i.name],
		title: esc(i.what),
		notes: [i.late ? `<b class="is-late">${__("Past its time")}</b>` : ago(i.minutes), esc(i.customer || "")],
		urgent: i.late,
		act: [__("Answer"), form("Issue", i.name)],
		go: form("Issue", i.name),
	})),
	...claims.filter((c) => !c.started).map((c) => ({ key: `Warranty Claim:${c.name}`, doc: ["Warranty Claim", c.name], title: esc(c.what || c.item), notes: [__("Warranty claim"), c.days ? __("For {0}", [days(c.days)], "time") : __("Since today"), esc(c.customer)], act: [__("Open"), form("Warranty Claim", c.name)], go: form("Warranty Claim", c.name) })),
];

const quality = ({ waiting, actions }) => [
	...waiting.map((r) => {
		const inspect = r.draft ? form("Quality Inspection", r.draft) : () => open_draft("mhtheme.quality.inspect_draft", { doctype: r.doctype, name: r.doc, row: r.row });
		return { key: `inspect:${r.doc}:${r.row}`, doc: r.draft ? ["Quality Inspection", r.draft] : r.doctype && [r.doctype, r.doc], title: esc(r.what), notes: [r.days ? __("For {0}", [days(r.days)], "time") : __("Since today"), esc(r.party), esc(r.doc || "")], act: [r.draft ? __("Finish") : __("Inspect"), inspect], go: r.doctype ? form(r.doctype, r.doc) : inspect };
	}),
	...actions.map((a, n) => ({ key: `Quality Action:${a.name}:${n}`, doc: ["Quality Action", a.name], title: esc(a.what), late: late(a.due), due: a.due, notes: [esc(a.who || "")], act: [__("Open"), form("Quality Action", a.name)], go: form("Quality Action", a.name) })),
];

const people = ({ requests }) => requests.map((r) => ({
	key: `${r.doctype}:${r.name}`,
	doc: [r.doctype, r.name],
	ask: true,
	title: esc(r.who),
	notes: [esc(window.__(r.what || r.doctype)), r.days ? days(r.days) : "", r.from ? __("From {0}", [short_date(r.from)], "date") : "", r.amount ? money(r.amount, r.currency) : ""],
	act: [__("Look"), () => open_request(r, again), __("Look at the request")],
	go: () => open_request(r, again),
}));

const month_name = (date) => short_date(date, { month: "long" });
function payroll({ runs, month, people: all, without, may }) {
	const run = runs.filter((r) => r.current).pop();
	const step = run?.steps[run.current];
	const words = step && verb(step);
	if (words) return [{ key: `Payroll Entry:${run.name}`, doc: ["Payroll Entry", run.name], title: __("Payroll of {0}", [month_name(run.from)]), notes: [run.amount ? money(run.amount, run.currency) : ""], act: [esc(words[0]), () => act(step.action), esc(words[1])], go: () => frappe.set_route("mh-home", "payroll") }];
	// A payroll is started when its month is about to end.
	const begin = !month.started && may["Payroll Entry"] && all > without.length && days_to(month.to) <= SOON;
	return begin ? [{ key: "payroll", title: __("The payroll of {0} has not started", [month_name(month.from)]), due: month.to, notes: [], act: [__("Start"), () => open_draft("mhtheme.pay.payroll_draft", { start: month.from })], go: () => frappe.set_route("mh-home", "payroll") }] : [];
}

// What a document is about, in the few words that decide how urgent it is.
const facts = ({ days: n, from, amount, currency }) => [n ? leave_days(n) : "", from ? __("From {0}", [short_date(from)], "date") : "", amount ? money(amount, currency) : ""];

const given = ({ approvals, tasks }) => [
	...approvals.map((a) => {
		const doc = [a.doctype, a.name];
		// ERPNext asks for the answer on the document itself, with the steps the company gave it.
		return { key: doc.join(":"), doc, ask: true, title: esc(a.what), since: a.since, notes: [esc(window.__(a.doctype)), ...facts(a), a.what === a.name ? "" : esc(a.name)], act: [__("Look"), form(...doc), __("Look at the request")], go: form(...doc) };
	}),
	// Tasks are read with their project, where their own date counts.
	...tasks.filter((t) => t.doctype !== "Task" || !boot.projects).map((t) => ({
		key: t.doctype ? `${t.doctype}:${t.doc}` : `ToDo:${t.name}`,
		doc: t.doctype ? [t.doctype, t.doc] : ["ToDo", t.name],
		title: esc(t.what),
		late: late(t.due),
		due: t.due,
		since: t.since,
		notes: [t.doctype ? esc(window.__(t.doctype)) : "", ...facts(t), esc(t.text), t.by ? __("Assigned by {0}", [esc(t.by)]) : ""],
		act: t.doctype ? [__("Open"), form(t.doctype, t.doc)] : [__("Done"), () => frappe.xcall("frappe.client.set_value", { doctype: "ToDo", name: t.name, fieldname: "status", value: "Closed" }).then(again)],
		go: t.doctype ? form(t.doctype, t.doc) : form("ToDo", t.name),
	})),
];

// In the order they show. `flow` is the page of the module that has the rest.
export const SOURCES = [
	{ key: "given", method: "mhtheme.today.given", rows: given, title: () => __("Assigned to you"), icon: "tick" },
	{ key: "sell", method: "mhtheme.selling.board", rows: lines },
	{ key: "buy", method: "mhtheme.buying.board", rows: lines },
	{ key: "stock", method: "mhtheme.stock.board", rows: stock },
	{ key: "make", method: "mhtheme.making.board", rows: making },
	{ key: "accounts", method: "mhtheme.accounts.board", rows: accounts },
	{ key: "projects", method: "mhtheme.projects.board", rows: projects },
	{ key: "support", method: "mhtheme.support.board", rows: support },
	{ key: "people", method: "mhtheme.people.board", rows: people },
	{ key: "expenses", method: "mhtheme.pay.board", rows: lines },
	{ key: "payroll", method: "mhtheme.pay.payroll", rows: payroll },
	{ key: "quality", method: "mhtheme.quality.board", rows: quality },
	{ key: "assets", method: "mhtheme.assets.board", rows: assets },
];

// The late ones first, then what is due soonest. What has no date keeps the order of its own page.
export function rows_of(source, data) {
	const weight = (r) => (r.late || r.urgent ? -1e6 - (r.late || 0) : r.due ? days_to(r.due) : SOON);
	return source.rows(data).filter(soon).map((r, n) => ({ ...r, n })).sort((a, b) => weight(a) - weight(b) || a.n - b.n);
}
