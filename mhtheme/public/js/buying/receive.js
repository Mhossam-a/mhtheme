// Someone stands at the door with goods and a paper from the supplier. The only question is which order.
import { esc } from "../core";
import { picture } from "../icons";
import { when } from "../words";
import { __ } from "../text";
import { act } from "./actions";
import { progress } from "./line";
import { crumb, failed, skeleton } from "./index";

export class Receive {
	constructor($el) {
		Object.assign(this, { $el, title: __("Receive goods") });
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", "buy"))
			.on("click", "[data-order]", (e) => act(this.orders[e.currentTarget.dataset.order].steps.receipt.action))
			.on("click", "[data-blank]", () => frappe.new_doc("Purchase Receipt"))
			.on("click", "[data-new]", () => frappe.new_doc("Purchase Order"))
			.on("input", "input", (e) => this.draw_list(e.target.value));
	}

	async open() {
		this.$el.html(skeleton(3));
		try {
			const { lines, may } = await frappe.xcall("mhtheme.buying.board");
			this.orders = lines.filter((l) => l.doctype === "Purchase Order" && l.steps.receipt.action);
			this.may = may;
		} catch {
			return this.$el.empty().append(failed(() => this.open()));
		}
		const some = this.orders.length;
		this.$el.html(`${crumb(__("Receive goods"))}<header class="mh-head"><div>
			<h1>${some ? __("Which order do these goods belong to?") : __("No order is waiting for goods")}</h1>
			<p>${some ? __("Choose it, and its items and quantities are filled in.") : __("Create the order first, or record goods that came without one.")}</p></div></header>
			${some > 5 ? `<label class="mh-filter">${picture("find")}<input type="search" placeholder="${__("Supplier, item or order number")}"></label>` : ""}
			<div class="mh-orders"></div>
			<p class="mh-start">${!some && this.may["Purchase Order"] ? `<button type="button" class="btn btn-primary" data-new>${__("New order")}</button>` : ""}
			${this.may["Purchase Receipt"] ? `<button type="button" class="btn btn-default" data-blank>${__("Goods without an order")}</button>` : ""}</p>`);
		this.draw_list("");
		if (!frappe.is_mobile()) this.$el.find("input").trigger("focus");
	}

	draw_list(text) {
		text = text.trim().toLowerCase();
		const comma = frappe.utils.is_rtl() ? "، " : ", ";
		const rows = this.orders
			.map((l, i) => {
				if (text && ![l.who, l.name, ...l.items].some((t) => String(t || "").toLowerCase().includes(text))) return "";
				const step = l.steps.receipt;
				return `<button type="button" data-order="${i}"><b>${esc(l.who)}</b><span>${esc(l.items.join(comma))}</span><span class="mh-code">${esc(l.name)}</span>
					<em>${step.part ? `<span>${progress(step.part)}</span>` : ""}<span class="${step.late ? "is-late" : ""}">${step.due ? when(step.due) : ""}</span></em></button>`;
			})
			.join("");
		this.$el.find(".mh-orders").html(rows || (this.orders.length ? `<p class="mh-dim">${__("No order matches.")}</p>` : ""));
	}
}
