// The first page of the warehouse: three lists of work, then every item against every warehouse.
import { esc, number } from "../core";
import { picture } from "../icons";
import { late_moves } from "../words";
import { __ } from "../text";
import { note, on_step, verb } from "../flow/line";
import { open_draft } from "../flow/actions";
import { comma, failed, skeleton } from "../flow/parts";

const FIRST = 5;

export class StockHome {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title(), text: "", low: false, open_lanes: new Set() });
		const line_of = (e) => {
			const { lane, n } = $(e.currentTarget).closest("[data-n]").data();
			return this.data.lanes[lane][n];
		};
		$el.on("click", "[data-step]", (e) => {
			const line = line_of(e);
			on_step(line, line.step);
		})
			.on("click", "[data-open]", (e) => {
				const line = line_of(e);
				frappe.set_route("Form", line.doctype, line.name);
			})
			.on("click", "[data-all]", (e) => {
				this.open_lanes.add(e.currentTarget.dataset.all);
				this.draw_lanes();
			})
			.on("click", "[data-reports]", () => frappe.set_route("mh-home", flow.key, "reports"))
			.on("click", "[data-count]", () => frappe.set_route("mh-home", flow.key, "count"))
			.on("click", "[data-move]", () => frappe.new_doc("Stock Entry", { stock_entry_type: "Material Transfer" }))
			.on("click", "[data-receive]", () => frappe.new_doc("Stock Entry", { stock_entry_type: "Material Receipt" }))
			.on("click", "[data-item]", (e) => frappe.set_route("Form", "Item", e.currentTarget.dataset.item))
			.on("click", "[data-place]", (e) => this.look(e.currentTarget.dataset.row, e.currentTarget.dataset.place))
			.on("click", "[data-ask]", (e) => {
				const { item, short } = this.shelf.rows[e.currentTarget.dataset.ask];
				open_draft("mhtheme.stock.ask_draft", { item, warehouse: short.warehouse, qty: short.ask });
			})
			.on("click", "[data-low]", () => {
				this.low = !this.low;
				this.read_shelf();
			})
			.on("click", "[data-next]", () => this.read_shelf(this.shelf.next))
			.on(
				"input",
				".mh-filter input",
				frappe.utils.debounce((e) => {
					this.text = e.target.value;
					this.read_shelf();
				}, 300)
			);
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.stock.board");
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		// The first page of the table comes with it. A search the person left there is read again.
		this.shelf = this.data.shelf;
		this.draw();
		if (this.text || this.low) this.read_shelf();
	}

	draw() {
		const { lanes, may, capped, most } = this.data;
		const all = Object.values(lanes).filter(Boolean).flat();
		const late = all.filter((l) => l.late).length;
		const title = late ? late_moves(late) : all.length ? __("Goods are on time") : __("Nothing is waiting in the warehouse");
		const empty = !this.shelf?.rows.length && !this.shelf?.low;
		const main = may["Stock Entry"] && !empty;
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${__("What has to come in, go out or move now, and what is in every warehouse.")}</p></div>
			<div class="mh-start"><button type="button" class="btn mh-quiet" data-reports>${__("Reports")}</button>
			${may["Stock Reconciliation"] && !empty ? `<button type="button" class="btn btn-default" data-count>${__("Count stock")}</button>` : ""}
			${main ? `<button type="button" class="btn btn-primary" data-move>${__("Move goods")}</button>` : ""}</div></header>
			${capped ? `<p class="mh-warn">${__("There is more than this page reads. It shows the {0} oldest of each kind of document. Close the ones that ended long ago to see all.", [most])}</p>` : ""}
			<div class="mh-lanes"></div><section class="mh-shelf-part"></section>`);
		this.draw_lanes();
		this.draw_shelf_part();
	}

	// ---- the work

	draw_lanes() {
		const names = { coming: __("Coming in"), going: __("Going out"), moving: __("Moving between warehouses") };
		const none = { coming: __("No goods are on their way to you."), going: __("Nothing is waiting to leave."), moving: __("Nothing is waiting to move.") };
		const lanes = Object.entries(this.data.lanes).filter(([, lines]) => lines);
		this.$el
			.find(".mh-lanes")
			.css("--mh-lanes", lanes.length)
			.html(
				lanes
					.map(([lane, lines]) => {
						const shown = this.open_lanes.has(lane) ? lines : lines.slice(0, FIRST);
						const rest = lines.length - shown.length;
						return `<section><h2>${names[lane]} <b>${lines.length || ""}</b></h2>
							${lines.length ? `<ul>${shown.map((l, n) => this.task(l, lane, n)).join("")}</ul>` : `<p class="mh-dim">${none[lane]}</p>`}
							${rest ? `<button type="button" class="mh-rest" data-all="${lane}">${__("Show {0} more", [rest])}</button>` : ""}</section>`;
					})
					.join("")
			);
	}

	task(line, lane, n) {
		const step = line.steps[line.step];
		const words = verb(step);
		const items = line.items.join(comma()) + (line.count > line.items.length ? ` +${line.count - line.items.length}` : "");
		return `<li data-lane="${lane}" data-n="${n}"><button type="button" class="mh-who" data-open title="${esc(`${line.name}: ${items}`)}">
			<b>${name_of(line)}</b><span>${esc(items)}</span></button>
			${words ? `<button type="button" class="mh-do ${step.late ? "is-late" : ""}" data-step title="${esc(words[1])}">${esc(words[0])}</button>` : ""}
			<span class="mh-note">${note(line, line.step)}</span></li>`;
	}

	// ---- what is where

	async read_shelf(start = 0) {
		const asked = (this.asked_shelf = {});
		const { text, low } = this;
		const found = await frappe.xcall("mhtheme.stock.shelf", { text, low: low ? 1 : 0, start }).catch(() => null);
		if (!found || this.asked_shelf !== asked) return;
		this.shelf = start ? { ...found, rows: [...this.shelf.rows, ...found.rows] } : found;
		this.draw_shelf();
	}

	draw_shelf_part() {
		const $part = this.$el.find(".mh-shelf-part");
		if (!this.shelf) return $part.remove();
		if (!this.shelf.rows.length && !this.shelf.low && !this.text) {
			const { may } = this.data;
			return $part.html(`<div class="mh-empty"><h2>${__("The warehouses are empty")}</h2>
				<p>${__("Goods show here once they come in from a purchase. If you already have goods, record them as they are now.")}</p>
				${may["Stock Entry"] ? `<button type="button" class="btn btn-primary" data-receive>${__("Record goods you have")}</button>` : ""}</div>`);
		}
		$part.html(`<div class="mh-shelf-head"><h2>${__("What is where")}</h2>
			<label class="mh-filter">${picture("find")}<input type="search" value="${esc(this.text)}" placeholder="${__("Item name, code or barcode")}"></label>
			<button type="button" class="mh-toggle" data-low></button></div><div class="mh-scroll"></div>`);
		this.draw_shelf();
	}

	draw_shelf() {
		const { rows, places, next, low } = this.shelf;
		this.$el
			.find("[data-low]")
			.toggle(low > 0 || this.low)
			.attr("aria-pressed", this.low)
			.html(`${__("Running out")} <b>${low}</b>`);
		const none = this.text ? __("No item matches.") : __("Nothing is running out.");
		this.$el.find(".mh-shelf-part .mh-scroll").html(
			rows.length
				? `<table class="mh-shelf"><thead><tr><th>${__("Item")}</th>${places.map((p) => `<th>${esc(p.label)}</th>`).join("")}<th>${__("Total", null, "stock")}</th></tr></thead>
					<tbody>${rows.map((r, n) => this.shelf_row(r, n)).join("")}</tbody></table>
					${next ? `<button type="button" class="btn btn-default mh-more" data-next>${__("Show more items")}</button>` : ""}`
				: `<p class="mh-dim mh-none">${none}</p>`
		);
	}

	shelf_row(row, n) {
		const { places } = this.shelf;
		const { short } = row;
		const why = short && (short.why === "level" ? __("Down to its order level of {0}", [number(short.level)]) : __("{0} short of what is promised", [number(short.missing)]));
		const ask = short && this.data.may["Material Request"] ? `<button type="button" class="mh-do" data-ask="${n}">${__("Request more")}</button>` : "";
		const elsewhere = row.total - places.reduce((sum, p) => sum + (row.at[p.name] || 0), 0);
		const also = [
			row.reserved > 0 && __("{0} promised", [number(row.reserved)]),
			row.coming > 0 && __("{0} coming", [number(row.coming)]),
			Math.abs(elsewhere) > 0.001 && __("{0} in other warehouses", [number(elsewhere)]),
		].filter(Boolean);
		const cells = places.map((p) => {
			const qty = row.at[p.name];
			if (!qty) return `<td class="is-none"></td>`;
			return `<td data-label="${esc(p.label)}"><button type="button" class="${qty < 0 ? "is-late" : ""}" data-row="${n}" data-place="${esc(p.name)}"><bdi>${number(qty)}</bdi></button></td>`;
		});
		return `<tr><th><div><button type="button" data-item="${esc(row.item)}">${esc(row.name)}</button>
			${row.name === row.item ? "" : `<span class="mh-code">${esc(row.item)}</span>`}${why ? `<span class="is-late">${why}</span>` : ""}</div>${ask}</th>${cells.join("")}
			<td class="mh-total"><b><bdi>${number(row.total)}</bdi></b> <span>${esc(__(row.uom))}</span>${also.map((t) => `<small>${t}</small>`).join("")}</td></tr>`;
	}

	// One quantity: what can be done with it.
	look(n, warehouse) {
		const row = this.shelf.rows[n];
		const place = this.shelf.places.find((p) => p.name === warehouse);
		const { may } = this.data;
		const dialog = new frappe.ui.Dialog({ title: esc(row.name), size: "small" });
		const go = (run) => () => {
			dialog.hide();
			run();
		};
		const choices = [
			may["Stock Entry"] && [__("Move it to another warehouse"), () => open_draft("mhtheme.stock.move_draft", { item: row.item, warehouse })],
			may["Stock Reconciliation"] && [__("Correct the quantity"), () => frappe.set_route("mh-home", "stock", "count", warehouse, row.item)],
			frappe.boot.user.can_read.includes("Stock Ledger Entry") && [
				__("See what happened to it"),
				() => frappe.set_route("query-report", "Stock Ledger", { item_code: row.item, warehouse, from_date: frappe.datetime.add_months(frappe.datetime.get_today(), -12) }),
			],
			[__("Open the item"), () => frappe.set_route("Form", "Item", row.item)],
		].filter(Boolean);
		const $body = $(`<div class="mh-spot"><p><b>${number(row.at[warehouse])} ${esc(__(row.uom))}</b> ${__("in {0}", [esc(place.label)])}</p><div class="mh-choices"></div></div>`).appendTo(dialog.$body);
		for (const [label, run] of choices) $(`<button type="button">${label}</button>`).on("click", go(run)).appendTo($body.find(".mh-choices"));
		dialog.show();
	}
}

// Orders are known by who they are with. Movements are known by where they go.
function name_of(line) {
	if (line.kind === "return") return line.source ? __("Return to {0}", [esc(line.party_name)]) : __("Return from {0}", [esc(line.party_name)]);
	if (line.who) return esc(line.who);
	const from = esc(line.source || "");
	const to = esc(line.target || "");
	const way = from && to ? __("From {0} to {1}", [from, to]) : to ? __("To {0}", [to]) : from ? __("From {0}", [from]) : "";
	if (line.kind === "count") return from ? __("Count of {0}", [from]) : __("Stock count");
	if (line.kind === "issue") return from ? __("Issue from {0}", [from]) : __("Issue");
	return way || (line.type ? esc(window.__(line.type)) : esc(line.name));
}
