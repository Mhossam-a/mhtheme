// Someone stands at the door with goods, coming in or going out. The only question is which order.
import { esc } from "../core";
import { picture } from "../icons";
import { __ } from "../text";
import { act } from "./actions";
import { note } from "./line";
import { comma, crumb, failed, skeleton } from "./parts";

export class Goods {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.goods.name() });
		const { goods } = flow;
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", flow.key))
			.on("click", "[data-order]", (e) => act(this.orders[e.currentTarget.dataset.order].goods_action))
			.on("click", "[data-blank]", () => frappe.new_doc(goods.doctype))
			.on("click", "[data-new]", () => frappe.new_doc(goods.order))
			.on("input", "input", (e) => this.draw_list(e.target.value));
	}

	async open() {
		const { api, goods } = this.flow;
		const { words } = goods;
		this.$el.html(skeleton(3));
		try {
			const { lines, may } = await frappe.xcall(`${api}.board`);
			this.orders = lines.filter((l) => {
				const step = l.steps[goods.step];
				l.goods_action = step.move || step.action;
				return l.doctype === goods.order && step.state === "now" && l.goods_action;
			});
			this.may = may;
		} catch {
			return this.$el.empty().append(failed(() => this.open()));
		}
		const some = this.orders.length;
		this.$el.html(`${crumb(this.flow, goods.name())}<header class="mh-head"><div>
			<h1>${some ? words.which() : words.none()}</h1>
			<p>${some ? __("Choose it, and its items and quantities are filled in.") : words.none_hint()}</p></div></header>
			${some > 5 ? `<label class="mh-filter">${picture("find")}<input type="search" placeholder="${words.find()}"></label>` : ""}
			<div class="mh-orders"></div>
			<p class="mh-start">${!some && this.may[goods.order] ? `<button type="button" class="btn btn-primary" data-new>${__("New order")}</button>` : ""}
			${this.may[goods.doctype] ? `<button type="button" class="btn btn-default" data-blank>${words.blank()}</button>` : ""}</p>`);
		this.draw_list("");
		if (!frappe.is_mobile()) this.$el.find("input").trigger("focus");
	}

	draw_list(text) {
		text = text.trim().toLowerCase();
		const rows = this.orders
			.map((l, i) => {
				if (text && ![l.who, l.name, ...l.items].some((t) => String(t || "").toLowerCase().includes(text))) return "";
				const step = l.steps[this.flow.goods.step];
				return `<button type="button" data-order="${i}"><b>${esc(l.who)}</b><span>${esc(l.items.join(comma()))}</span><span class="mh-code">${esc(l.name)}</span>
					<em><span>${note(l, this.flow.goods.step)}</span></em></button>`;
			})
			.join("");
		this.$el.find(".mh-orders").html(rows || (this.orders.length ? `<p class="mh-dim">${__("No order matches.")}</p>` : ""));
	}
}
