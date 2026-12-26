// A week of hours in one table: the work down the side, the days across. It is kept in one draft timesheet.
import { esc } from "../core";
import { picture } from "../icons";
import { hours, short_date } from "../words";
import { __ } from "../text";
import { comma, crumb, failed, skeleton } from "../flow/parts";

const hours_of = (text) => {
	// 1:30 and 1,5 are how people write it.
	const s = String(text).trim().replace(",", ".").replace("٫", ".").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
	const [, h, m] = s.match(/^(\d{1,2}):(\d{1,2})$/) || [];
	const n = h !== undefined ? Number(h) + Number(m) / 60 : s === "" ? 0 : Number(s);
	return n >= 0 && n <= 24 ? Math.round(n * 100) / 100 : null;
};
// 7.5, not 7.50, the way it was typed.
const plain = (n) => String(Math.round(n * 100) / 100);
const same = (a, b) => ["project", "task", "activity"].every((k) => (a[k] || null) === (b[k] || null)) && !!a.bill === !!b.bill;
const sum = (list) => list.reduce((a, b) => a + (b || 0), 0);

export class Hours {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: __("My hours") });
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", flow.key))
			.on("click", "[data-turn]", (e) => this.turn(Number(e.currentTarget.dataset.turn)))
			.on("click", "[data-this]", () => this.go(null))
			.on("click", "[data-add]", () => this.pick())
			.on("click", "[data-save]", () => this.save())
			.on("click", "[data-confirm]", () => this.confirm())
			.on("click", "[data-sheet]", (e) => frappe.set_route("Form", "Timesheet", e.currentTarget.dataset.sheet))
			.on("focus", ".mh-week input", (e) => e.currentTarget.select())
			.on("input", ".mh-week input", (e) => this.type(e.currentTarget))
			.on("keydown", ".mh-week input", (e) => {
				if (e.key !== "Enter") return;
				e.preventDefault();
				const inputs = this.$el.find(".mh-week input").get();
				(inputs[inputs.indexOf(e.currentTarget) + 1] || e.currentTarget).focus();
			});
		window.addEventListener("beforeunload", (e) => this.changed && this.$el.is(":visible") && e.preventDefault());
	}

	async open([start] = []) {
		// Coming back to the page must not throw away what was typed and not saved.
		if (this.changed && this.data) return;
		return this.load(start);
	}

	async load(start) {
		if (!this.data) this.$el.html(skeleton(4));
		const asked = (this.asked = {});
		try {
			const data = await frappe.xcall("mhtheme.projects.week", { start: start || null });
			if (this.asked !== asked) return;
			// Saving must not move the rows under the hands of the person.
			const before = this.data?.from === data.from ? this.data.rows : [];
			const place = (r) => before.findIndex((b) => same(b, r)) + 1 || 1000;
			data.rows.sort((a, b) => place(a) - place(b));
			this.data = data;
		} catch {
			if (this.asked === asked && !this.data) this.$el.empty().append(failed(() => this.load(start)));
			return;
		}
		this.changed = false;
		this.draw();
	}

	go(start) {
		const leave = () => this.load(start);
		if (!this.changed) return leave();
		frappe.confirm(__("The hours you typed are not saved. Leave them?"), leave);
	}

	turn(n) {
		this.go(frappe.datetime.add_days(this.data.from, n * 7));
	}

	draw() {
		const { days, rows, today, draft, confirmed, mine } = this.data;
		const last = days[6];
		const now = days.includes(today);
		const add = (main) => `<button type="button" class="btn ${main ? "btn-primary" : "btn-default"}" data-add>${__("Add work")}</button>`;
		const cells = (r, n) => days.map((d) => {
			const fixed = r.fixed[d];
			const value = r.hours[d];
			return `<td class="${d === today ? "is-today" : ""}" data-label="${short_date(d, { weekday: "short" })} ${Number(d.slice(8))}">${fixed ? `<span title="${__("On another timesheet")}">${plain(fixed)}</span>` : ""}
				${this.data.may.write ? `<input type="text" inputmode="decimal" data-row="${n}" data-day="${d}" value="${value ? plain(value) : ""}" aria-label="${esc(`${this.name(r)} ${short_date(d)}`)}">` : value ? plain(value) : ""}</td>`;
		}).join("");
		this.$el.html(`${crumb(this.flow, __("My hours"))}<header class="mh-head"><div><h1>${now ? __("Your hours this week") : __("Your hours, {0} to {1}", [short_date(days[0]), short_date(last)])}</h1>
			<p class="mh-week-text"></p></div></header>
			<div class="mh-cal-bar"><div class="mh-turn"><button type="button" class="btn btn-default" data-turn="-1" aria-label="${__("Week before")}">${picture("back")}</button>
				<button type="button" class="btn btn-default" data-this ${now ? "disabled" : ""}>${__("This week")}</button>
				<button type="button" class="btn btn-default" data-turn="1" aria-label="${__("Week after")}">${picture("forward")}</button><strong>${short_date(days[0])} - ${short_date(last)}</strong></div>
				${confirmed.map((s) => `<button type="button" class="mh-link" data-sheet="${esc(s)}">${__("Confirmed: {0}", [esc(s)])}</button>`).join(" ")}</div>
			${rows.length ? `<div class="mh-scroll"><table class="mh-week"><thead><tr><th>${__("Work")}</th>${days.map((d) => `<th class="${d === today ? "is-today" : ""}"><small>${short_date(d, { weekday: "short" })}</small><b>${Number(d.slice(8))}</b></th>`).join("")}<th>${__("Total", null, "stock")}</th></tr></thead>
				<tbody>${rows.map((r, n) => `<tr><th><b>${this.name(r)}</b><span>${this.sub(r)}</span></th>${cells(r, n)}<td class="mh-total" data-sum="${n}"></td></tr>`).join("")}</tbody>
				<tfoot><tr><th>${__("Total", null, "stock")}</th>${days.map((d) => `<td data-of="${d}" class="${d === today ? "is-today" : ""}"></td>`).join("")}<td class="mh-total" data-every></td></tr></tfoot></table></div>` : `<div class="mh-empty"><h2>${__("What did you work on?")}</h2><p>${mine.length ? __("Choose one of your tasks, or anything else you did. Next week it is already here.") : __("Choose a project or a kind of work. Next week it is already here.")}</p>${this.data.may.write ? add(true) : ""}</div>`}
			${this.data.may.write && rows.length ? `<p class="mh-start mh-week-add">${add()}</p>` : ""}
			<footer class="mh-count-foot"><p></p>${draft ? `<button type="button" class="btn mh-quiet" data-sheet="${esc(draft)}">${__("Open the timesheet")}</button>` : ""}<button type="button" class="btn" data-save>${__("Save")}</button>
				${this.data.may.confirm ? `<button type="button" class="btn ${today >= last ? "btn-primary" : "btn-default"}" data-confirm>${__("Confirm the week")}</button>` : ""}</footer>`);
		this.add_up();
	}

	name(r) {
		return esc(r.task_name || r.project_name || window.__(r.activity || "")) || __("Other work");
	}

	sub(r) {
		return [r.task_name ? esc(r.project_name || "") : "", r.task_name || r.project_name ? esc(window.__(r.activity || "")) : "", r.bill ? __("The customer pays") : ""].filter(Boolean).join(comma());
	}

	type(input) {
		const { row, day } = input.dataset;
		const n = hours_of(input.value);
		$(input).toggleClass("is-wrong", n === null);
		if (n === null) return this.add_up();
		this.data.rows[row].hours[day] = n;
		this.changed = true;
		this.add_up();
	}

	add_up() {
		const { rows, days, draft, may } = this.data;
		const at = (r, d) => (r.hours[d] || 0) + (r.fixed[d] || 0);
		rows.forEach((r, n) => this.$el.find(`[data-sum="${n}"]`).text(plain(sum(days.map((d) => at(r, d))) || 0)));
		let full = false;
		for (const d of days) {
			const n = sum(rows.map((r) => at(r, d)));
			full ||= n > 24;
			this.$el.find(`[data-of="${d}"]`).text(n ? plain(n) : "").toggleClass("is-late", n > 24);
		}
		const all = sum(rows.flatMap((r) => days.map((d) => at(r, d))));
		this.$el.find("[data-every]").text(plain(all));
		const wrong = this.$el.find(".is-wrong").length;
		this.$el.find(".mh-week-text").html(all ? hours(all) : __("Nothing is written yet."));
		const text = wrong ? __("Write hours like 2, 1.5 or 1:30.") : full ? __("A day has 24 hours only.") : this.changed ? __("Not saved yet") : draft ? (may.confirm ? __("Saved. Confirm it when the week is over.") : __("Saved. Whoever is in charge confirms it.")) : "";
		const $foot = this.$el.find(".mh-count-foot").toggle(!!(this.changed || draft || wrong));
		$foot.find("p").html(text).toggleClass("is-late", !!(wrong || full));
		$foot.find("[data-save]").prop("disabled", !!wrong || full || !this.changed).toggleClass("btn-primary", this.changed).toggleClass("btn-default", !this.changed);
		$foot.find("[data-confirm]").toggle(!!draft && !this.changed);
	}

	async save() {
		if (this.busy) return;
		this.busy = true;
		this.$el.find("[data-save]").prop("disabled", true);
		const rows = this.data.rows.map(({ project, task, activity, bill, hours }) => ({ project, task, activity, bill, hours }));
		try {
			await frappe.xcall("mhtheme.projects.save_week", { start: this.data.from, rows: JSON.stringify(rows) });
			this.changed = false;
			await this.load(this.data.from);
		} catch {
			// ERPNext says why, and what was typed stays.
			this.add_up();
		} finally {
			this.busy = false;
		}
	}

	confirm() {
		frappe.confirm(__("After this the hours cannot be changed here. Confirm them?"), async () => {
			await frappe.xcall("mhtheme.projects.confirm_week", { name: this.data.draft });
			this.load(this.data.from);
		});
	}

	// ---- one more kind of work

	pick() {
		const { projects, activities, mine, rows } = this.data;
		const taken = new Set(rows.map((r) => r.task).filter(Boolean));
		const tasks = mine.filter((t) => !taken.has(t.task));
		// The kind of work a person did last is most often the next one too.
		const usual = rows[rows.length - 1]?.activity || (activities.includes("Execution") ? "Execution" : activities[0]);
		const dialog = new frappe.ui.Dialog({
			title: __("What did you work on?"),
			fields: [
				{ fieldtype: "HTML", fieldname: "mine" },
				{ fieldtype: "Select", fieldname: "project", label: __("Project"), options: [{ value: "", label: __("Without a project") }, ...projects.map((p) => ({ value: p.name, label: p.what }))], onchange: () => customer() },
				{ fieldtype: "Select", fieldname: "activity", label: __("Kind of work"), reqd: 1, default: usual, options: activities.map((a) => ({ value: a, label: window.__(a) })) },
				{ fieldtype: "Check", fieldname: "bill", label: __("The customer pays for these hours"), hidden: 1 },
			],
			primary_action_label: __("Add"),
			primary_action: ({ project, activity, bill }) => add({ project: project || null, project_name: projects.find((p) => p.name === project)?.what, activity, bill: bill ? 1 : 0 }),
		});
		const customer = () => dialog.set_df_property("bill", "hidden", projects.find((p) => p.name === dialog.get_value("project"))?.customer ? 0 : 1);
		const add = (row) => {
			dialog.hide();
			let n = rows.findIndex((r) => same(r, row));
			if (n < 0) n = rows.push({ hours: {}, fixed: {}, bill: 0, ...row }) - 1;
			this.draw();
			this.$el.find(`.mh-week input[data-row="${n}"]${this.data.days.includes(this.data.today) ? `[data-day="${this.data.today}"]` : ""}`).first().trigger("focus");
		};
		if (tasks.length) {
			$(`<div class="mh-choices"><p class="mh-dim">${__("Your tasks")}</p>${tasks.slice(0, 6).map((t, n) => `<button type="button" data-n="${n}"><b>${esc(t.what)}</b><span class="mh-dim">${esc(t.project_name || "")}</span></button>`).join("")}<p class="mh-dim">${__("Or something else")}</p></div>`)
				.on("click", "[data-n]", (e) => {
					const t = tasks[e.currentTarget.dataset.n];
					add({ task: t.task, task_name: t.what, project: t.project, project_name: t.project_name, activity: dialog.get_value("activity") || usual });
				})
				.appendTo(dialog.fields_dict.mine.$wrapper);
		}
		dialog.show();
	}
}
