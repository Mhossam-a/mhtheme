// What a piece of work is about, beside the list of all of it: the document as it stands, and what to do with it.
// Nothing is decided here that the document or Frappe HR would not allow.
import { esc } from "../core";
import { picture } from "../icons";
import { has_look, kind_of, read_request, request_foot, request_html } from "../people/request";
import { draw_document, read_document } from "../quick_look";
import { __ } from "../text";
import { comma } from "../flow/parts";

const again = () => $(document).trigger("mh-changed");

export class Pane {
	constructor() {
		this.read = 0;
	}

	// The list is drawn again whenever something arrives, and that must not read the document again.
	put($el, row, place) {
		this.$el = $el;
		if (this.$pane && this.key === row.key) return this.$pane.appendTo($el.empty()).find(".mh-pane-place").text(this.place(place));
		this.key = row.key;
		this.$pane = $(`<section class="mh-pane mh-part" ${row.hue} aria-label="${__("Details")}"><header>
				<i>${picture(row.icon)}</i><b>${esc(window.__(row.doc?.[0] || ""))}</b><span class="mh-pane-place">${this.place(place)}</span>
				<button type="button" data-step-to="-1" aria-label="${__("Previous")}">${picture("up")}</button>
				<button type="button" data-step-to="1" aria-label="${__("Next")}">${picture("down")}</button>
			</header><div class="mh-panel-body" aria-live="polite"><div class="mh-wait"><div><i></i></div><div><i></i></div><div><i></i></div></div></div><footer></footer></section>`).appendTo($el.empty());
		this.fill(row);
	}

	place = ({ at, of }) => __("{0} of {1}", [at, of]);

	// The next time it is shown it is read again.
	forget() {
		this.key = null;
	}

	clear() {
		this.read++;
		this.key = this.$pane = null;
	}

	async fill(row) {
		const mine = ++this.read;
		const $body = this.$pane.find(".mh-panel-body");
		const $foot = this.$pane.find("footer");
		const live = () => mine === this.read;
		this.foot($foot, row);
		// Whoever walks through the list with the arrow keys reads only where they stop.
		await new Promise((resolve) => setTimeout(resolve, 120));
		if (!live()) return;
		try {
			if (!row.doc) return this.plain($body, row);
			if (has_look(row.doc[0])) {
				const [doctype, name] = row.doc;
				const r = await read_request({ doctype, name }, true);
				if (!live()) return;
				$body.html(`<header><h2 dir="auto">${esc(r.who)}</h2><p>${kind_of(r)}${comma()}<bdi>${esc(name)}</bdi></p></header>${request_html(r)}`);
				if (r.answer) $foot.html(request_foot(r, { open: row.open, done: again }));
				return;
			}
			const found = await read_document(...row.doc, true);
			if (live()) draw_document($body, row.doc[0], ...found);
		} catch {
			// What the list says is still true, and the button still works.
			if (live()) this.plain($body, row);
		}
	}

	plain($body, row) {
		$body.html(`<header><h2 dir="auto">${row.title}</h2><p>${row.said}</p></header>`);
	}

	foot($foot, row) {
		const opens = row.doc && row.act?.[0] !== __("Open");
		$foot.html(`<div class="mh-ask-foot">${opens ? `<button type="button" class="btn mh-quiet" data-pane="open">${__("Open the document")}</button>` : ""}
			<button type="button" class="btn btn-primary" data-pane="act">${row.act ? row.act[2] || row.act[0] : __("Open")}</button></div>`);
		$foot.on("click", "[data-pane=open]", () => row.open()).on("click", "[data-pane=act]", () => (row.act ? row.act[1]() : row.open()));
	}
}
