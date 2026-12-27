// Suppliers across, items down. The cheapest price of each item is chosen, and any other can be.
import { esc, money, number } from "../core";
import { days, orders as orders_label, short_date, waiting as waiting_label } from "../words";
import { __ } from "../text";
import { act } from "../flow/actions";
import { crumb, failed, skeleton } from "../flow/parts";

export class Compare {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: __("Compare quotations") });
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", "buy"))
			.on("click", "[data-source]", () => frappe.set_route("Form", this.data.doctype, this.name))
			.on("click", "[data-quote]", (e) => frappe.set_route("Form", "Supplier Quotation", e.currentTarget.dataset.quote))
			.on("click", "[data-pick]", (e) => {
				const { row, pick } = e.currentTarget.dataset;
				this.picks[row] = this.picks[row] === pick ? null : pick;
				this.draw(`[data-row="${CSS.escape(row)}"][data-pick="${CSS.escape(pick)}"]`);
			})
			.on("click", "[data-all]", (e) => {
				const quote = e.currentTarget.dataset.all;
				for (const row of this.data.rows) this.picks[row.name] = row.offers[quote] ? quote : null;
				this.draw(`[data-all="${CSS.escape(quote)}"]`);
			})
			.on("click", "[data-price]", () => act(this.data.waiting))
			.on("click", "[data-create]", () => this.create());
	}

	async open([source, ...name]) {
		if (!name.length) return frappe.set_route("mh-home", this.flow.key);
		Object.assign(this, { source, name: name.join("/") });
		this.$el.html(skeleton(3));
		try {
			this.data = await frappe.xcall("mhtheme.buying.compare", { source, name: this.name });
		} catch {
			return this.$el.empty().append(failed(() => this.open([source, ...name])));
		}
		this.picks = Object.fromEntries(this.data.rows.map((r) => [r.name, this.cheapest(r)]));
		this.draw();
	}

	cheapest(row) {
		return Object.keys(row.offers).sort((a, b) => row.offers[a].price - row.offers[b].price)[0] || null;
	}

	draw(focus) {
		const { rows, quotes, currency, may_order, waiting } = this.data;
		const cash = (v) => money(v, currency);
		const top = `${crumb(this.flow, `<button type="button" data-source>${esc(this.name)}</button>`)}`;
		if (!quotes.length || !rows.length) {
			this.$el.html(`${top}<div class="mh-empty"><h2>${__("There is nothing to compare now")}</h2>
				<p>${__("The quotations expired, or everything is already on an order.")}</p><button type="button" class="btn btn-default" data-source>${__("Open the document")}</button></div>`);
			return;
		}
		const heads = quotes.map((q) => `<th><button type="button" data-quote="${esc(q.name)}">${esc(q.supplier)}</button>
			<span>${q.valid_till ? __("Valid until {0}", [short_date(q.valid_till)]) : esc(q.name)}</span></th>`);
		const body = rows.map((r) => {
			const best = r.offers[this.cheapest(r)]?.price;
			const cells = quotes.map((q) => {
				const offer = r.offers[q.name];
				if (!offer) return `<td class="is-none">${__("No price")}</td>`;
				const more = Math.round((offer.price / best - 1) * 100);
				const tie = offer.price <= best * 1.0001;
				return `<td><button type="button" class="mh-offer" data-row="${esc(r.name)}" data-pick="${esc(q.name)}" aria-pressed="${this.picks[r.name] === q.name}">
					<b>${cash(offer.price)}</b><span>${tie ? (quotes.length > 1 ? __("Cheapest") : "") : __("{0}% more", [Math.max(more, 1)])}${offer.days ? ` <i>${days(offer.days)}</i>` : ""}</span></button></td>`;
			});
			return `<tr><th scope="row"><b>${esc(r.label)}</b><span>${number(r.qty)} ${esc(__(r.uom))}</span></th>${cells.join("")}</tr>`;
		});
		const totals = quotes.map((q) => {
			const missing = rows.filter((r) => !r.offers[q.name]).length;
			const sum = rows.reduce((s, r) => s + (r.offers[q.name]?.price || 0) * r.qty, 0);
			return `<td><button type="button" class="mh-all" data-all="${esc(q.name)}">${cash(sum)}</button>${missing ? `<span>${__("{0} without a price", [missing])}</span>` : ""}</td>`;
		});
		const chosen = this.chosen();
		const sums = Object.entries(chosen).map(([quote, list]) => [quotes.find((q) => q.name === quote).supplier, list.reduce((s, r) => s + r.offers[quote].price * r.qty, 0)]);
		const left = rows.filter((r) => !this.picks[r.name]).length;
		this.$el.html(`${top}<header class="mh-head"><div><h1>${quotes.length > 1 ? __("Which price is best for each item?") : __("Is this price right?")}</h1>
			<p>${quotes.length > 1 ? __("The cheapest are chosen. Press a price to change it. You can split the items between suppliers.") : __("Press a price to leave that item out.")}</p></div>${
				waiting ? `<button type="button" class="btn btn-default" data-price>${waiting_label(waiting.choices.length)}</button>` : ""
			}</header>
			<div class="mh-side-by-side"><div class="mh-scroll"><table class="mh-compare"><thead><tr><th>${__("Item")}</th>${heads.join("")}</tr></thead>
				<tbody>${body.join("")}${quotes.length > 1 ? `<tr class="mh-totals"><th scope="row">${__("All from one supplier")}</th>${totals.join("")}</tr>` : ""}</tbody></table></div>
			<aside class="mh-card"><span>${__("Your choice, before tax")}</span><strong>${cash(sums.reduce((s, [, v]) => s + v, 0))}</strong>
				<dl>${sums.map(([who, v]) => `<div><dt>${esc(who)}</dt><dd>${cash(v)}</dd></div>`).join("")}</dl>
				${may_order ? `<button type="button" class="btn btn-primary" data-create ${sums.length ? "" : "disabled"}>${orders_label(sums.length || 1)}</button>` : ""}
				<p>${left ? __("{0} items are not chosen and stay on the request.", [left]) : may_order ? __("Saved as drafts. Nothing goes to the supplier until you submit.") : __("You can see prices but not create orders.")}</p></aside></div>`);
		if (focus) this.$el.find(focus).trigger("focus");
	}

	chosen() {
		const out = {};
		for (const row of this.data.rows) {
			const quote = this.picks[row.name];
			if (quote) (out[quote] ||= []).push(row);
		}
		return out;
	}

	async create() {
		const picks = Object.fromEntries(Object.entries(this.chosen()).map(([quote, list]) => [quote, list.map((r) => r.offers[quote].row)]));
		const { message } = await frappe.call({ method: "mhtheme.buying.order_choice", args: { picks }, type: "POST", freeze: true, btn: this.$el.find("[data-create]") });
		if (!message?.length) return;
		if (message.length === 1) return frappe.set_route("Form", "Purchase Order", message[0]);
		frappe.show_alert({ message: __("{0} draft orders are ready to review.", [message.length]), indicator: "blue" });
		frappe.set_route("mh-home", "buy");
	}
}
