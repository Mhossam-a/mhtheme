// What the company owns: first what needs a hand, then where everything is and who has it.
import { esc, money, number, prefs, save_prefs } from "../core";
import { picture } from "../icons";
import { assets_to_see, days, short_date, things, when } from "../words";
import { __ } from "../text";
import { open_draft } from "../flow/actions";
import { lane, lane_row, lanes, open_row } from "../flow/lanes";
import { failed, skeleton } from "../flow/parts";

const GROUPS = { place: () => __("By place"), who: () => __("By person"), kind: () => __("By kind") };
const SHOWN = 8;

export class AssetsHome {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title(), opened: new Set(), text: "" });
		$el.on("click", "[data-doctype]", open_row)
			.on("click", "[data-asset]", (e) => this.ask(this.data.assets.find((a) => a.name === e.currentTarget.dataset.asset)))
			.on("click", "[data-serviced]", (e) => this.serviced(this.data.services[e.currentTarget.dataset.serviced]))
			.on("click", "[data-reports]", () => frappe.set_route("mh-home", flow.key, "reports"))
			// A purchase makes its own asset, so what is added by hand is something the company had before.
			.on("click", "[data-new]", () => frappe.new_doc("Asset", { asset_type: "Existing Asset", company: this.data.company }))
			.on("click", "[data-by]", (e) => {
				save_prefs({ assets_by: e.currentTarget.dataset.by });
				this.draw_all();
			})
			.on("click", "[data-rest]", (e) => {
				this.opened.add(e.currentTarget.dataset.rest);
				this.draw();
			})
			.on("input", ".mh-filter input", (e) => {
				this.text = e.currentTarget.value.trim().toLowerCase();
				this.draw_all();
			});
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.assets.board");
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		this.draw();
	}

	draw() {
		const { assets, repairs, services, insurance, unposted, drafts, may, sees, capped } = this.data;
		const late = services.filter((s) => frappe.datetime.get_day_diff(s.due, frappe.datetime.get_today()) < 0).length;
		const n = repairs.length + late;
		const title = n ? assets_to_see(n) : assets.length ? __("Everything works") : sees ? __("No assets yet") : __("Nothing to repair or service");
		const hint = assets.length ? __("Press anything to move it, hand it over or report a fault.") : sees ? __("An asset is something the company keeps and uses, like a car or a laptop.") : __("Repairs and services show here when they come up.");
		const add = `<button type="button" class="btn btn-primary" data-new="Asset">${__("Add an asset")}</button>`;
		const soft = [...unposted.map((u) => ({ ...u, note: `<i class="is-late">${__("Its depreciation was not posted")}</i>` })), ...insurance.map((i) => ({ ...i, note: __("Insurance ends {0}", [short_date(i.due)]) })), ...drafts.map((d) => ({ ...d, note: __("Draft, not confirmed yet") }))];
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${hint}</p></div><div class="mh-start">
			<button type="button" class="btn mh-quiet" data-reports>${__("Reports")}</button>${may.Asset && assets.length ? add : ""}</div></header>
			${!assets.length && may.Asset ? `<div class="mh-empty"><h2>${__("Where do you start?")}</h2><p>${__("Add what the company owns: what it is, where it is and what it cost. Purchases of assets come here by themselves.")}</p>${add}</div>` : ""}
			${lanes([
				lane("repairs", __("Broken"), repairs, (r) => lane_row({ doctype: "Asset Repair", name: r.name, title: esc(r.what), notes: [`<b class="is-late">${r.days ? __("For {0}", [days(r.days)], "time") : __("Since today")}</b>`, esc(r.text), esc(r.place || "")] }), this.opened),
				lane("services", __("Due for service"), services, (s, i) => lane_row({
					doctype: "Asset Maintenance Log", name: s.name, title: `${esc(s.task || __("Service"))}`,
					notes: [`<b class="${frappe.datetime.get_day_diff(s.due, frappe.datetime.get_today()) < 0 ? "is-late" : ""}">${when(s.due)}</b>`, esc(s.what), s.who && esc(s.who)],
					button: may.service ? `<button type="button" class="mh-do" data-serviced="${i}">${__("Done")}</button>` : "",
				}), this.opened),
				lane("soft", __("To check"), soft, (r) => lane_row({ doctype: "Asset", name: r.name, title: esc(r.what), notes: [r.note] }), this.opened),
			])}
			${assets.length ? `<div class="mh-shelf-head mh-where"><h2>${__("Where everything is")}</h2><div class="mh-by">${Object.entries(GROUPS).map(([k, label]) => `<button type="button" data-by="${k}">${label()}</button>`).join("")}</div>
				${assets.length > 8 ? `<label class="mh-filter">${picture("find")}<input type="search" value="${esc(this.text)}" placeholder="${__("Find a thing, a person or a place")}"></label>` : ""}</div>
				${capped ? `<p class="mh-warn">${__("There are more assets than this page shows.")}</p>` : ""}<div class="mh-places mh-owned"></div>` : ""}`);
		this.draw_all();
	}

	draw_all() {
		const by = GROUPS[prefs.assets_by] ? prefs.assets_by : "place";
		const { assets, currency } = this.data;
		this.$el.find("[data-by]").each((i, b) => b.setAttribute("aria-pressed", b.dataset.by === by));
		const hits = assets.filter((a) => !this.text || [a.what, a.who, a.place, a.kind, a.name].some((t) => (t || "").toLowerCase().includes(this.text)));
		const groups = new Map();
		for (const a of hits) groups.set(a[by] || "", [...(groups.get(a[by] || "") || []), a]);
		const none = { place: __("No place"), who: __("With nobody"), kind: __("Without a kind") }[by];
		const sorted = [...groups].sort(([a], [b]) => (a === "") - (b === "") || a.localeCompare(b));
		const state = { broken: `<i class="is-late">${__("Broken")}</i>`, service: `<i class="is-late">${__("Service is late")}</i>`, draft: __("Draft") };
		this.$el.find(".mh-owned").html(sorted.map(([name, rows]) => {
			const key = `at-${by}-${name}`;
			const shown = this.text || this.opened.has(key) || rows.length <= SHOWN + 1 ? rows : rows.slice(0, SHOWN);
			const worth = rows.reduce((s, a) => s + a.value, 0);
			return `<section><h2>${esc(name) || none} <b>${rows.length}</b>${worth ? `<small>${money(worth, currency)}</small>` : ""}</h2><ul>${shown.map((a) => `<li><button type="button" class="mh-who" data-asset="${esc(a.name)}"><b>${esc(a.what)}${a.qty > 1 ? ` <bdi>× ${number(a.qty)}</bdi>` : ""}</b>
				<span>${[state[a.state], by !== "who" && (a.who ? esc(a.who) : __("With nobody")), by !== "place" && esc(a.place || "")].filter(Boolean).join(frappe.utils.is_rtl() ? "، " : ", ")}</span></button></li>`).join("")}</ul>
				${shown.length < rows.length ? `<button type="button" class="mh-rest" data-rest="${esc(key)}">${__("Show {0} more", [rows.length - shown.length])}</button>` : ""}</section>`;
		}).join("") || `<p class="mh-dim">${__("Nothing matches.")}</p>`);
		this.$el.find(".mh-where h2").text(this.text ? things(hits.length) : __("Where everything is"));
	}

	// ---- one thing, and what can be done with it

	ask(asset) {
		const { may, currency } = this.data;
		if (asset.state === "draft") return frappe.set_route("Form", "Asset", asset.name);
		const dialog = new frappe.ui.Dialog({ title: esc(asset.what) });
		const go = (run) => () => {
			dialog.hide();
			run();
		};
		const broken = this.data.repairs.find((r) => r.asset === asset.name);
		const choices = [
			may.move && [__("Move it or hand it over"), () => this.move(asset)],
			broken ? [__("Open its repair"), () => frappe.set_route("Form", "Asset Repair", broken.name)] : may.repair && [__("Report a fault"), () => this.fault(asset)],
			may.plan && [__("Plan its service"), () => this.plan(asset)],
			[__("Open the document"), () => frappe.set_route("Form", "Asset", asset.name)],
		].filter(Boolean);
		$(`<div class="mh-spot"><p>${[esc(asset.place || ""), asset.who ? __("With {0}", [esc(asset.who)], "asset") : __("With nobody"), asset.value ? __("Worth {0}", [money(asset.value, currency)]) : ""].filter(Boolean).join("<br>")}</p><div class="mh-choices"></div></div>`).appendTo(dialog.$body);
		for (const [label, run] of choices) $(`<button type="button">${label}</button>`).on("click", go(run)).appendTo(dialog.$body.find(".mh-choices"));
		dialog.show();
	}

	move(asset) {
		const dialog = new frappe.ui.Dialog({
			title: __("Where does it go?"),
			fields: [
				{ fieldtype: "Link", options: "Location", fieldname: "place", label: __("Location"), default: asset.place, reqd: 1, filters: { is_group: 0 } },
				{ fieldtype: "Link", options: "Employee", fieldname: "employee", label: __("Who has it"), default: asset.employee, description: __("Empty when nobody has it."), filters: { status: "Active", company: asset.company } },
			],
			primary_action_label: __("Prepare the move"),
			primary_action: async ({ place, employee }) => {
				if (await open_draft("mhtheme.assets.move_draft", { asset: asset.name, place, employee: employee || null })) dialog.hide();
			},
		});
		dialog.show();
	}

	async fault(asset) {
		const doc = await frappe.xcall("erpnext.assets.doctype.asset.asset.create_asset_repair", { company: asset.company, asset: asset.name, asset_name: asset.what });
		doc.failure_date = frappe.datetime.now_datetime();
		const [made] = frappe.model.sync(doc);
		frappe.set_route("Form", made.doctype, made.name);
	}

	async plan(asset) {
		const have = await frappe.db.get_value("Asset Maintenance", { asset_name: asset.name }, "name");
		if (have.message?.name) return frappe.set_route("Form", "Asset Maintenance", have.message.name);
		frappe.new_doc("Asset Maintenance", { asset_name: asset.name, company: asset.company });
	}

	serviced(service) {
		const dialog = new frappe.ui.Dialog({
			title: esc(service.task || __("Service")),
			fields: [
				{ fieldtype: "HTML", options: `<p>${__("{0} was serviced today.", [esc(service.what)])}</p>` },
				{ fieldtype: "Small Text", fieldname: "note", label: __("What was done"), description: __("Can stay empty.") },
			],
			primary_action_label: __("Confirm it"),
			primary_action: async ({ note }) => {
				dialog.disable_primary_action();
				try {
					const next = await frappe.xcall("mhtheme.assets.serviced", { name: service.name, note });
					dialog.hide();
					frappe.show_alert({ message: next ? __("The next one is on {0}.", [short_date(next)]) : __("Done"), indicator: "gray" });
					this.open();
				} catch {
					dialog.enable_primary_action();
				}
			},
		});
		dialog.show();
	}
}
