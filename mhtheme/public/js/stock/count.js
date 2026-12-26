// Counting a warehouse: walk along the shelves, type what is there, and see at once what differs.
// What was typed stays on this device, so a closed page or a lost connection loses nothing.
import { esc, number } from "../core";
import { picture } from "../icons";
import { items, short_date } from "../words";
import { __ } from "../text";
import { open_draft } from "../flow/actions";
import { crumb, failed, skeleton } from "../flow/parts";

const key_of = (warehouse) => `mhtheme_count:${frappe.boot.sitename}:${frappe.session.user}:${warehouse}`;
const kept = (warehouse) => {
	try {
		return JSON.parse(localStorage.getItem(key_of(warehouse))) || { counted: {} };
	} catch {
		return { counted: {} };
	}
};
const forget = (warehouse) => localStorage.removeItem(key_of(warehouse));

// Once the count is confirmed, the next one starts empty. An older count that is only opened to read changes nothing.
$(document).on("form-refresh", (e, frm) => {
	if (frm.doctype !== "Stock Reconciliation" || frm.doc.docstatus !== 1 || !frm.doc.set_warehouse) return;
	const { at } = kept(frm.doc.set_warehouse);
	if (at && frappe.datetime.str_to_obj(frm.doc.creation) >= frappe.datetime.str_to_obj(at)) forget(frm.doc.set_warehouse);
});

export class Count {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: __("Count stock") });
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", flow.key))
			.on("click", "[data-warehouse]", (e) => frappe.set_route("mh-home", flow.key, "count", e.currentTarget.dataset.warehouse))
			.on("click", "[data-places]", () => frappe.set_route("mh-home", flow.key, "count"))
			.on("click", "[data-form]", () => frappe.new_doc("Stock Reconciliation", { purpose: "Stock Reconciliation", set_warehouse: this.data?.warehouse }))
			.on("click", "[data-over]", () => {
				forget(this.data.warehouse);
				this.counted = {};
				this.draw_rows();
			})
			.on("click", "[data-make]", () => this.make())
			.on("input", ".mh-count input", (e) => this.type(e.currentTarget))
			.on("keydown", ".mh-count input", (e) => {
				if (e.key !== "Enter") return;
				e.preventDefault();
				const inputs = this.$el.find(".mh-count input").get();
				(inputs[inputs.indexOf(e.currentTarget) + 1] || e.currentTarget).focus();
			})
			.on("input", ".mh-filter input", (e) => {
				this.text = e.target.value;
				this.draw_rows();
			})
			// A scanner types the code and presses Enter, and the next thing to type is the quantity.
			.on("keydown", ".mh-filter input", (e) => {
				if (e.key !== "Enter") return;
				e.preventDefault();
				if (this.found().length) this.$el.find(".mh-count input").first().trigger("focus").trigger("select");
				else this.add_unlisted(e.target.value.trim());
			});
	}

	async open([warehouse, item]) {
		this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall(...(warehouse ? ["mhtheme.stock.count", { warehouse }] : ["mhtheme.stock.to_count"]));
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked) this.$el.empty().append(failed(() => this.open([warehouse, item])));
			return;
		}
		if (!warehouse) return this.draw_places();
		this.counted = kept(warehouse).counted;
		this.text = item ? this.data.rows.find((r) => r.item === item)?.name || item : "";
		// Items counted before that the system does not expect here.
		const known = new Set(this.data.rows.map((r) => r.item));
		await Promise.all(Object.keys(this.counted).filter((code) => !known.has(code)).map((code) => this.fetch(code)));
		if (this.asked === asked) this.draw();
	}

	draw_places() {
		const { places, may } = this.data;
		if (!may) {
			return this.$el.html(`${crumb(this.flow, __("Count stock"))}<header class="mh-head"><div><h1>${__("You do not have permission to count stock")}</h1>
				<p>${__("Ask the stock manager to give you access.")}</p></div></header>`);
		}
		const some = places.some((p) => p.items);
		this.$el.html(`${crumb(this.flow, __("Count stock"))}<header class="mh-head"><div><h1>${__("Which warehouse are you counting?")}</h1>
			<p>${__("The one that waited longest is on top. You do not have to count all of it at once.")}</p></div></header>
			<div class="mh-orders">${places
				.map((p) => {
					const last = p.last ? __("Counted {0}", [short_date(p.last)]) : p.items ? __("Never counted") : "";
					const left = Object.keys(kept(p.name).counted).length;
					return `<button type="button" data-warehouse="${esc(p.name)}"><b>${esc(p.label)}</b><span>${p.items ? items(p.items) : __("Empty")}</span>
						<em><span>${last}</span>${left ? `<span class="is-now">${__("Count not finished")}</span>` : ""}</em></button>`;
				})
				.join("")}</div>
			${some ? "" : `<p class="mh-dim">${__("Nothing is recorded in any warehouse yet.")}</p>`}`);
	}

	draw() {
		const { label, numbered, left_out, rows } = this.data;
		this.$el.html(`<nav class="mh-crumb"><button type="button" data-home>${this.flow.title()}</button> / <button type="button" data-places>${__("Count stock")}</button> / ${esc(label)}</nav>
			<header class="mh-head"><div><h1>${__("Type what you count in {0}", [esc(label)])}</h1>
				<p>${__("Nothing changes until you confirm the count. Items you leave empty stay as they are.")}</p></div></header>
			${numbered ? `<p class="mh-note-line">${__("{0} items have batches or serial numbers and are not in this list.", [numbered])} <button type="button" class="mh-link" data-form>${__("Count them on the form")}</button></p>` : ""}
			${left_out ? `<p class="mh-warn">${__("This warehouse holds {0} more items than one count can take. Confirm this count, then count the rest on the form.", [left_out])}</p>` : ""}
			<label class="mh-filter">${picture("find")}<input type="search" value="${esc(this.text)}" placeholder="${__("Item name, code or barcode")}"></label>
			<div class="mh-count"></div><footer class="mh-count-foot"></footer>`);
		this.$el.find(".mh-count").toggleClass("is-empty", !rows.length);
		this.draw_rows();
		if (!frappe.is_mobile()) this.$el.find(this.text ? ".mh-count input" : ".mh-filter input").first().trigger("focus");
	}

	found() {
		const text = this.text.trim().toLowerCase();
		if (!text) return this.data.rows;
		return this.data.rows.filter((r) => [r.item, r.name, r.group].some((t) => String(t || "").toLowerCase().includes(text)) || r.barcodes.includes(this.text.trim()));
	}

	draw_rows() {
		const rows = this.found();
		const body = rows
			.map((r) => {
				const value = this.counted[r.item];
				return `<label data-code="${esc(r.item)}"><span><b>${esc(r.name)}</b><span class="mh-code">${r.name === r.item ? "" : esc(r.item)}</span></span>
					<span class="mh-dim">${__("{0} recorded", [number(r.qty)])}</span>
					<span class="mh-counted"><input type="number" inputmode="decimal" min="0" step="any" value="${value ?? ""}" aria-label="${esc(r.name)}"><i>${esc(__(r.uom))}</i></span>
					<span class="mh-diff">${difference(r, value)}</span></label>`;
			})
			.join("");
		const none = this.text
			? `<p class="mh-dim mh-none">${__("It is not recorded in this warehouse. If it is there, press Enter to add it.")}</p>`
			: `<p class="mh-dim mh-none">${__("Nothing is recorded here. Search for what you find, then press Enter to add it.")}</p>`;
		this.$el.find(".mh-count").html(body || none);
		this.draw_foot();
	}

	type(input) {
		const row = this.data.rows.find((r) => r.item === input.closest("[data-code]").dataset.code);
		const value = input.value.trim();
		if (value === "" || !(Number(value) >= 0)) delete this.counted[row.item];
		else this.counted[row.item] = Number(value);
		$(input).closest("label").find(".mh-diff").html(difference(row, this.counted[row.item]));
		const some = Object.keys(this.counted).length;
		if (some) localStorage.setItem(key_of(this.data.warehouse), JSON.stringify({ at: frappe.datetime.now_datetime(), counted: this.counted }));
		else forget(this.data.warehouse);
		this.draw_foot();
	}

	draw_foot() {
		const { rows } = this.data;
		const done = rows.filter((r) => r.item in this.counted);
		const differ = done.filter((r) => flt(this.counted[r.item] - r.qty, 6)).length;
		const $foot = this.$el.find(".mh-count-foot").toggle(done.length > 0);
		$foot.html(`<p><b>${__("{0} of {1} counted", [number(done.length), number(rows.length)])}</b>
			<span>${differ ? __("{0} differ from what is recorded", [number(differ)]) : __("All of them match. There is nothing to correct.")}</span></p>
			<button type="button" class="btn mh-quiet" data-over>${__("Start over")}</button>
			${differ ? `<button type="button" class="btn btn-primary" data-make>${__("Review the differences")}</button>` : ""}`);
	}

	async fetch(item) {
		const found = await frappe.xcall("mhtheme.stock.count", { warehouse: this.data.warehouse, item }).catch(() => null);
		const row = found?.rows[0];
		if (row && !this.data.rows.some((r) => r.item === row.item)) this.data.rows.push(row);
		return row || (found?.numbered ? "numbered" : null);
	}

	// Something is on the shelf that the system does not expect here.
	async add_unlisted(text) {
		if (!text) return;
		const found = await frappe.xcall("mhtheme.stock.find_items", { text }).catch(() => []);
		const add = async (code) => {
			const row = await this.fetch(code);
			if (row === "numbered") return frappe.show_alert({ message: __("This item has batches or serial numbers. Count it on the form."), indicator: "orange" });
			if (!row) return;
			this.text = row.name;
			this.$el.find(".mh-filter input").val(row.name);
			this.draw_rows();
			this.$el.find(".mh-count input").first().trigger("focus");
		};
		if (!found.length) return frappe.show_alert({ message: __("No item matches."), indicator: "orange" });
		if (found.length === 1) return add(found[0].item);
		const dialog = new frappe.ui.Dialog({ title: __("Which item is it?") });
		const $list = $('<div class="mh-choices"></div>').appendTo(dialog.$body);
		for (const { item, name } of found) {
			$(`<button type="button">${esc(name)} <span class="mh-code">${esc(item)}</span></button>`)
				.on("click", () => {
					dialog.hide();
					add(item);
				})
				.appendTo($list);
		}
		dialog.show();
	}

	async make() {
		const { warehouse } = this.data;
		const opened = await open_draft("mhtheme.stock.count_draft", { warehouse, counted: JSON.stringify(this.counted) });
		// Someone moved the goods meanwhile, and now the numbers agree.
		if (!opened) this.open([warehouse]);
	}
}

function difference(row, value) {
	if (value === undefined) return "";
	const left = flt(value - row.qty, 6);
	if (!left) return `<span class="is-same">${picture("tick")}${__("Matches")}</span>`;
	const size = number(Math.abs(left));
	return left < 0 ? `<span class="is-late">${__("{0} missing", [size])}</span>` : `<span>${__("{0} extra", [size])}</span>`;
}
