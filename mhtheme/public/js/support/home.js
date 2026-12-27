// Support as a conversation: those who wait for us at the side, the longest first, and what they wrote beside it.
import { esc } from "../core";
import { picture } from "../icons";
import { ago, days, waiting_customers, when } from "../words";
import { __ } from "../text";
import { lane, lane_row, lanes, open_row } from "../flow/lanes";
import { comma, failed, skeleton } from "../flow/parts";

const TURNS = { ours: () => __("Waiting for us"), theirs: () => __("Waiting for them"), held: () => __("On hold") };
const wide = () => window.matchMedia("(min-width: 992px)").matches;

export class SupportHome {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: flow.title(), opened: new Set(), text: "" });
		$el.on("click", "[data-doctype]", open_row)
			.on("click", "[data-issue]", (e) => this.show(e.currentTarget.dataset.issue, true))
			.on("click", "[data-list]", () => this.$el.find(".mh-mail").removeClass("is-reading"))
			.on("click", "[data-settle]", (e) => this.settle(e.currentTarget.dataset.settle))
			.on("click", "[data-answer]", () => this.answer())
			.on("click", "[data-take]", () => this.take())
			.on("click", "[data-reports]", () => frappe.set_route("mh-home", flow.key, "reports"))
			.on("click", "[data-new]", (e) => frappe.new_doc(e.currentTarget.dataset.new))
			.on("click", "[data-rest]", (e) => {
				this.opened.add(e.currentTarget.dataset.rest);
				this.draw();
			})
			.on("input", ".mh-filter input", (e) => {
				this.text = e.currentTarget.value.trim().toLowerCase();
				this.draw_list();
			});
	}

	async open() {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.support.board");
			if (this.asked !== asked) return;
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.open()));
			return;
		}
		const reading = this.$el.find(".mh-mail").hasClass("is-reading");
		this.draw();
		const { issues } = this.data;
		const first = issues.find((i) => i.name === this.at) || issues.find((i) => i.turn === "ours") || issues[0];
		if (first && (wide() || reading)) this.show(first.name, reading);
	}

	draw() {
		const { issues, claims, visits, may } = this.data;
		const ours = issues.filter((i) => i.turn === "ours").length;
		const title = ours ? waiting_customers(ours) : issues.length ? __("Every customer has an answer") : may.answer ? __("No open issues") : __("Warranty claims");
		const hint = ours ? __("Who waits longest comes first, after what is urgent or late.") : issues.length ? __("The open issues below wait for the customers.") : may.answer ? __("What customers write or call about shows here until it is solved.") : __("What customers claim under warranty, the oldest first.");
		const add = `<button type="button" class="btn btn-primary" data-new="Issue">${__("New issue")}</button>`;
		this.$el.html(`<header class="mh-head"><div><h1>${title}</h1><p>${hint}</p></div><div class="mh-start">
			${may.answer ? `<button type="button" class="btn mh-quiet" data-reports>${__("Reports")}</button>` : ""}
			${may["Warranty Claim"] ? `<button type="button" class="btn btn-default" data-new="Warranty Claim">${__("New warranty claim")}</button>` : ""}
			${may.Issue && issues.length ? add : ""}</div></header>
			${issues.length ? `<div class="mh-mail"><nav aria-label="${__("Open issues")}">${issues.length > 8 ? `<label class="mh-filter">${picture("find")}<input type="search" value="${esc(this.text)}" placeholder="${__("Find a customer or an issue")}"></label>` : ""}<div class="mh-turns"></div></nav><article></article></div>`
				: may.Issue ? `<div class="mh-empty"><h2>${__("Where do you start?")}</h2><p>${__("Write down what a customer asks for. With an email account in ERPNext, their mails come here by themselves.")}</p>${add}</div>` : ""}
			${lanes([
				lane("claims", __("Warranty claims"), claims, (c) => lane_row({ doctype: "Warranty Claim", name: c.name, title: esc(c.what || c.item), notes: [c.days ? __("For {0}", [days(c.days)], "time") : __("Since today"), esc(c.customer), esc(c.item), c.state ? (c.covered ? __("Under warranty") : `<i class="is-late">${esc(window.__(c.state))}</i>`) : "", c.started ? __("Being worked on") : ""] }), this.opened),
				lane("visits", __("Visits that are planned"), visits, (v) => lane_row({ doctype: "Maintenance Schedule", name: v.plan, title: esc(v.customer), notes: [`<b class="${frappe.datetime.get_day_diff(v.due, frappe.datetime.get_today()) < 0 ? "is-late" : ""}">${when(v.due)}</b>`, esc(v.item)] }), this.opened),
			])}`);
		this.draw_list();
	}

	draw_list() {
		const hits = this.data.issues.filter((i) => !this.text || [i.what, i.customer, i.name].some((t) => (t || "").toLowerCase().includes(this.text)));
		const part = (turn) => {
			const rows = hits.filter((i) => i.turn === turn);
			if (!rows.length) return "";
			return `<h2>${TURNS[turn]()} <b>${rows.length}</b></h2><ul>${rows.map((i) => `<li><button type="button" data-issue="${esc(i.name)}" ${i.name === this.at ? 'aria-current="true"' : ""}>
				<span><b>${esc(i.customer) || __("Unknown sender")}</b><time class="${i.late ? "is-late" : ""}">${ago(i.minutes)}</time></span><em>${esc(i.what)}</em>
				<small>${[["Urgent", "High"].includes(i.priority) ? `<i>${esc(window.__(i.priority))}</i>` : "", i.late ? `<i class="is-late">${__("Past its time")}</i>` : "", i.mine ? __("With you") : i.who.length ? __("With {0}", [i.who.map(esc).join(comma())]) : ""].filter(Boolean).join(comma())}</small></button></li>`).join("")}</ul>`;
		};
		this.$el.find(".mh-turns").html(["ours", "theirs", "held"].map(part).join("") || `<p class="mh-dim mh-none">${__("Nothing matches.")}</p>`);
	}

	async show(name, pressed) {
		if (this.at !== name || !this.issue) this.$el.find("article").html(skeleton(3));
		this.at = name;
		this.$el.find(".mh-mail").toggleClass("is-reading", !!pressed);
		this.$el.find("[data-issue]").each((i, b) => b.toggleAttribute("aria-current", b.dataset.issue === name));
		let issue;
		try {
			issue = await frappe.xcall("mhtheme.support.read", { name });
		} catch {
			if (this.at === name) this.$el.find("article").empty().append(failed(() => this.show(name, pressed)));
			return;
		}
		if (this.at !== name) return;
		this.issue = issue;
		this.draw_issue();
		if (pressed && !wide()) this.$el.find("article")[0]?.scrollIntoView({ block: "start" });
	}

	draw_issue() {
		const i = this.issue;
		const said = i.talk.map((t) => `<li class="${t.ours ? "is-ours" : ""}"><header><b>${t.ours ? esc(t.who) : esc(t.who) || esc(i.customer)}</b><time title="${esc(frappe.datetime.str_to_user(t.at))}">${frappe.datetime.comment_when ? frappe.datetime.prettyDate(t.at) : ""}</time></header><p dir="auto">${esc(t.text) || __("No text")}</p>${t.files ? `<small>${__("With attachments, see the document")}</small>` : ""}</li>`).join("");
		const button = (attr, label, main) => `<button type="button" class="btn ${main ? "btn-primary" : "btn-default"}" ${attr}>${label}</button>`;
		this.$el.find("article").html(`<button type="button" class="mh-link mh-to-list" data-list>${__("Back to the list")}</button>
			<header><h2>${esc(i.what)}</h2><p>${[esc(i.customer), i.who.length ? __("With {0}", [i.who.map(esc).join(comma())]) : "", i.due ? `<b class="${i.late ? "is-late" : ""}">${__("Answer by {0}", [frappe.datetime.str_to_user(i.due)])}</b>` : ""].filter(Boolean).join(comma())}</p></header>
			<ol class="mh-talk">${said || `<li><p>${__("Nothing was written yet.")}</p></li>`}</ol>
			${i.may ? `<footer>${this.data.may.email ? button("data-answer", __("Answer"), true) : ""}${button('data-settle="Resolved"', __("It is solved"))}
				${i.status === "On Hold" ? button('data-settle="Open"', __("Go on with it")) : button('data-settle="On Hold"', __("Put on hold"))}${i.mine ? "" : button("data-take", __("I take it"))}
				<button type="button" class="btn mh-quiet" data-doctype="Issue" data-name="${esc(i.name)}">${__("Open the document")}</button></footer>` : ""}
			${i.others.length ? `<section><h3>${__("Also from this customer")}</h3><ul>${i.others.map((o) => `<li><button type="button" class="mh-link" data-doctype="Issue" data-name="${esc(o.name)}">${esc(o.what)}</button> <span class="mh-dim">${o.open ? __("Not solved yet") : __("Solved")}</span></li>`).join("")}</ul></section>` : ""}`);
	}

	// ERPNext's own mail window, so its templates, signatures and accounts all work.
	answer() {
		const { name, what, to } = this.issue;
		const composer = new frappe.views.CommunicationComposer({
			doc: { doctype: "Issue", name },
			subject: `Re: ${what} (#${name})`,
			recipients: to && to.includes("@") ? to : "",
			is_a_reply: true,
		});
		composer.dialog?.$wrapper.one("hidden.bs.modal", () => setTimeout(() => this.$el.is(":visible") && this.open(), 800));
	}

	async settle(status) {
		const { name, what } = this.issue;
		this.$el.find("article .btn").prop("disabled", true);
		try {
			await frappe.xcall("mhtheme.support.settle", { name, status });
			if (status === "Resolved") {
				frappe.show_alert({ message: __("Solved: {0}", [esc(what)]), indicator: "gray" });
				// The next one who waits comes up by itself.
				this.at = this.issue = null;
				this.$el.find(".mh-mail").removeClass("is-reading");
			}
			await this.open();
		} catch {
			this.$el.find("article .btn").prop("disabled", false);
		}
	}

	async take() {
		await frappe.xcall("mhtheme.support.take", { name: this.issue.name });
		this.open();
	}
}
