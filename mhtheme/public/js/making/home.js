// Production: every work order on its way, what is missing for them, and what customers wait for.
import { esc, number } from "../core";
import { short_date, when, days_to } from "../words";
import { __ } from "../text";
import { Board } from "../flow/board";
import { open_draft } from "../flow/actions";

const FIRST = 6;
const some = (qty, uom) => `<bdi>${number(qty)}</bdi> ${esc(__(uom || ""))}`;

export class MakeHome extends Board {
	constructor($el, flow) {
		super($el, flow);
		$el.on("click", "[data-request-all]", () => open_draft("mhtheme.making.missing_draft"))
			.on("click", "[data-make]", (e) => {
				const row = this.data[e.currentTarget.dataset.make][e.currentTarget.dataset.n];
				open_draft("mhtheme.making.order_draft", { item: row.item, qty: row.make || row.ask, sales_order: row.sales?.length === 1 ? row.sales[0] : null });
			})
			.on("click", "[data-item]", (e) => frappe.set_route("Form", "Item", e.currentTarget.dataset.item))
			.on("click", "[data-floor]", () => frappe.set_route("mh-home", flow.key, "floor"))
			.on("click", "[data-rest]", (e) => {
				this[`all_${e.currentTarget.dataset.rest}`] = true;
				this.draw_under();
			});
	}

	draw() {
		// What is not made for a customer goes to the shelf.
		for (const line of this.lines) if (!line.items.length) line.items = [__("For stock")];
		super.draw();
		$('<div class="mh-lanes mh-under" style="--mh-lanes: 2"></div>').appendTo(this.$el);
		this.draw_under();
	}

	new_buttons() {
		const jobs = this.lines.some((l) => l.steps.work.state === "now" || l.steps.work.state === "later");
		const $all = $(super.new_buttons());
		if (jobs) $all.find("[data-reports]").after(`<button type="button" class="btn btn-default" data-floor>${__("Workshop")}</button>`);
		return $all[0].outerHTML;
	}

	// Without a bill of materials there is nothing to order yet.
	empty() {
		if (!this.data.boms || !this.data.may["Work Order"]) return super.empty();
		return `<div class="mh-empty"><h2>${__("Nothing is being made")}</h2><p>${__("Make a work order for what you need, and it shows here until it is finished.")}</p>
			<button type="button" class="btn btn-primary" data-start="Work Order">${__("New work order")}</button></div>`;
	}

	draw_under() {
		const parts = [this.missing(), this.wanted()].filter(Boolean);
		this.$el.find(".mh-under").css("--mh-lanes", parts.length || 1).html(parts.join(""));
	}

	list(key, title, rows, draw, extra = "") {
		const shown = this[`all_${key}`] || rows.length <= FIRST + 1 ? rows : rows.slice(0, FIRST);
		const more = rows.length - shown.length;
		return `<section><h2>${title} <b>${rows.length}</b>${extra}</h2><ul>${shown.map(draw).join("")}</ul>
			${more ? `<button type="button" class="mh-rest" data-rest="${key}">${__("Show {0} more", [more])}</button>` : ""}</section>`;
	}

	missing() {
		const { missing, may } = this.data;
		if (!missing.length) return "";
		const buy = missing.filter((r) => r.sure && r.ask > 0 && !r.made);
		const all = buy.length && may["Material Request"] ? `<button type="button" class="mh-do" data-request-all>${buy.length > 1 ? __("Request them all") : __("Request it")}</button>` : "";
		return this.list(
			"missing",
			__("Materials that are missing"),
			missing,
			(r, n) => {
				const notes = [
					r.orders.length === 1 ? __("For {0}", [`<span class="mh-code">${esc(r.orders[0])}</span>`]) : __("For {0} work orders", [number(r.orders.length)]),
					r.coming > 0 && (r.ask > 0 ? __("{0} on the way", [number(r.coming)]) : __("Requested or on the way")),
					!r.sure && __("Only for a draft"),
				].filter(Boolean);
				const make = r.made && r.ask > 0 && may["Work Order"] ? `<button type="button" class="mh-do" data-make="missing" data-n="${n}">${__("Make {0}", [number(r.ask)])}</button>` : "";
				return `<li><button type="button" class="mh-who" data-item="${esc(r.item)}"><b>${esc(r.name)}</b></button><span class="mh-lack ${r.ask > 0 ? "" : "is-coming"}">${some(r.missing, r.uom)}${make}</span>
					<span class="mh-note">${notes.map((t) => `<span>${t}</span>`).join("")}</span></li>`;
			},
			all
		);
	}

	wanted() {
		const { wanted, may } = this.data;
		if (!wanted.length) return "";
		return this.list("wanted", __("Ordered by customers, not being made"), wanted, (r, n) => {
			const late = r.due && days_to(r.due) < 0;
			const due = r.due ? `<b class="${late ? "is-late" : ""}">${late ? when(r.due) : __("Needed {0}", [short_date(r.due)])}</b>` : "";
			const notes = [
				due,
				r.who ? esc(r.who) : __("{0} sales orders", [number(r.sales.length)]),
				__("{0} ordered", [number(r.ordered)]),
				r.have > 0 && __("{0} in stock", [number(r.have)]),
				r.making > 0 && __("{0} being made", [number(r.making)]),
			].filter(Boolean);
			const make = may["Work Order"] ? `<button type="button" class="mh-do ${late ? "is-late" : ""}" data-make="wanted" data-n="${n}">${__("Make {0}", [number(r.make)])}</button>` : some(r.make, r.uom);
			return `<li><button type="button" class="mh-who" data-item="${esc(r.item)}"><b>${esc(r.name)}</b></button>${make}
				<span class="mh-note">${notes.map((t) => `<span>${t}</span>`).join("")}</span></li>`;
		});
	}
}
