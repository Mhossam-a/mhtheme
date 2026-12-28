// The rows of a list. ERPNext draws them; this adds what it leaves out.
import { esc } from "./core";

// What kind of document it is, under its name, when it is not the usual kind.
const KIND = {
	"Journal Entry": (doc) => (doc.voucher_type !== "Journal Entry" ? doc.voucher_type : ""),
};

export function setup_lists() {
	const List = frappe.views.ListView;
	if (!List) return;
	const { render_list } = List.prototype;
	List.prototype.render_list = function (...args) {
		const out = render_list.apply(this, args);
		// A name in the other language is cut at its end and not at its beginning.
		this.$result.find(".list-row .list-subject .level-item.ellipsis, .list-row-col > .ellipsis").attr("dir", "auto");
		const kind = KIND[this.doctype];
		if (kind) {
			const docs = new Map(this.data.map((doc) => [doc.name, doc]));
			this.$result.find(".list-row-container .list-row-checkbox").each((i, box) => {
				const doc = docs.get(decodeURIComponent(box.dataset.name || ""));
				const text = doc && kind(doc);
				if (text) $(box).closest(".list-subject").find(".level-item.ellipsis").addClass("mh-two").append(`<small class="mh-kind">${esc(window.__(text, null, this.doctype))}</small>`);
			});
		}
		return out;
	};
}
