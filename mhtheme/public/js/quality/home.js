// Quality: goods that wait for an inspection, what failed and why, and the problems that are still open.
import { esc, number } from "../core";
import { days, inspections, problems_open, short_date, when, days_to } from "../words";
import { __ } from "../text";
import { open_draft } from "../flow/actions";
import { lane, lane_row, lanes, open_row } from "../flow/lanes";
import { failed, skeleton } from "../flow/parts";

const code = (name) => `<span class="mh-code">${esc(name || "")}</span>`;

export class QualityHome {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title(), opened: new Set() });
		$el.on("click", "[data-doctype]", open_row)
			.on("click", "[data-inspect]", (e) => {
				const row = this.data.waiting[e.currentTarget.dataset.inspect];
				if (row.draft) return frappe.set_route("Form", "Quality Inspection", row.draft);
				open_draft("mhtheme.quality.inspect_draft", { doctype: row.doctype, name: row.doc, row: row.row });
			})
			.on("click", "[data-item]", (e) => frappe.set_route("List", "Quality Inspection", { item_code: e.currentTarget.dataset.item }))
			.on("click", "[data-reports]", () => frappe.set_route("mh-home", flow.key, "reports"))
			.on("click", "[data-new]", (e) => frappe.new_doc(e.currentTarget.dataset.new))
			.on("click", "[data-rest]", (e) => {
				this.opened.add(e.currentTarget.dataset.rest);
				this.draw();
			});
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.quality.board");
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		this.draw();
	}

	draw() {
		const { waiting, failed: bad, items, problems, actions, reviews, inspects, blind, all, passed, may } = this.data;
		const title = waiting.length ? inspections(waiting.length) : problems.length ? problems_open(problems.length) : inspects ? __("Nothing waits for an inspection") : __("You have no open problems");
		const hint = waiting.length ? __("These goods wait at the door until someone checks them.") : inspects ? (blind ? __("You may not see receipts and deliveries, so goods that wait for an inspection cannot be listed here.") : __("Goods show here when their item asks for an inspection.")) : __("Report what went wrong, and whoever is in charge of quality sees it.");
		const button = (doctype, label, main) => `<button type="button" class="btn ${main ? "btn-primary" : "btn-default"}" data-new="${doctype}">${label}</button>`;
		const rate = all ? Math.round((passed / all) * 100) : 0;
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${hint}</p></div><div class="mh-start">
			${inspects ? `<button type="button" class="btn mh-quiet" data-reports>${__("Reports")}</button>` : ""}
			${may["Non Conformance"] ? button("Non Conformance", __("Report a problem"), !inspects) : ""}${inspects ? button("Quality Inspection", __("New inspection"), true) : ""}</div></header>
			${this.waiting()}
			${lanes([
				lane("failed", __("Did not pass"), bad, (r) => lane_row({ doctype: "Quality Inspection", name: r.name, title: esc(r.what), notes: [r.why.length ? `<b class="is-late">${r.why.map((w) => esc(window.__(w))).join(frappe.utils.is_rtl() ? "، " : ", ")}</b>` : "", short_date(r.date), code(r.doc)] }), this.opened),
				lane("problems", inspects ? __("Open problems") : __("Problems you reported"), problems, (p) => lane_row({ doctype: "Non Conformance", name: p.name, title: esc(p.what), notes: [p.days ? __("For {0}", [days(p.days)], "time") : __("Since today"), esc(p.who), p.answered ? __("Has an answer") : ""] }), this.opened),
				lane("actions", __("What was agreed"), [...actions, ...reviews.map((r) => ({ ...r, review: 1 }))], (a) => lane_row({ doctype: a.review ? "Quality Review" : "Quality Action", name: a.name, title: a.review ? __("Review: {0}", [esc(a.what)]) : esc(a.what), notes: [a.due ? `<b class="${days_to(a.due) < 0 ? "is-late" : ""}">${when(a.due)}</b>` : a.date ? short_date(a.date) : "", esc(a.who || "")] }), this.opened),
			])}
			${all >= 5 && items.length ? `<section class="mh-rates"><h2>${__("What fails most")}</h2><p class="mh-dim">${__("{0}% of {1} inspections passed in the last three months.", [number(rate), number(all)])}</p>
				<ul>${items.map((i) => `<li><button type="button" class="mh-who" data-item="${esc(i.item)}"><b>${esc(i.what)}</b></button><span class="mh-share"><i style="inline-size:${Math.max((i.bad / i.all) * 100, 2).toFixed(1)}%"></i></span><span>${__("{0} of {1} failed", [number(i.bad), number(i.all)])}</span></li>`).join("")}</ul></section>` : ""}`);
	}

	waiting() {
		const { waiting } = this.data;
		if (!waiting.length) return "";
		const ways = { Incoming: __("Coming in"), Outgoing: __("Going out"), "In Process": __("Made here") };
		const row = (r) => {
			const n = waiting.indexOf(r);
			return `<li><button type="button" class="mh-who" data-doctype="${esc(r.doctype)}" data-name="${esc(r.doc)}"><b>${esc(r.what)}</b><span>${[esc(r.party), code(r.doc), r.days ? __("For {0}", [days(r.days)], "time") : ""].filter(Boolean).join(frappe.utils.is_rtl() ? "، " : ", ")}</span></button>
				<b class="mh-amount">${number(r.qty)}</b><button type="button" class="btn ${r.draft ? "btn-default" : "btn-primary"}" data-inspect="${n}">${r.draft ? __("Finish the inspection") : __("Inspect")}</button></li>`;
		};
		return `<div class="mh-gates">${Object.entries(ways).map(([way, label]) => {
			const rows = waiting.filter((r) => r.way === way);
			return rows.length ? `<section><h2>${label} <b>${rows.length}</b></h2><ul>${rows.map(row).join("")}</ul></section>` : "";
		}).join("")}</div>`;
	}
}
