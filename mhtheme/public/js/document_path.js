import { boot, esc, icon, money } from "./core";
import { doctype_icon } from "./shapes";
import { __ } from "./text";

const FLOW = [
	"Quotation", "Sales Order", "Delivery Note", "Sales Invoice", "Payment Entry",
	"Material Request", "Purchase Order", "Purchase Receipt", "Purchase Invoice",
];

export function setup_document_path() {
	if (!boot.show_path) return;
	$(document).on("form-refresh", (e, frm) => render(frm));

	// ERPNext adds its Create buttons after the form is drawn, some of them after a server call.
	const Form = frappe.ui.form.Form;
	const add_custom_button = Form.prototype.add_custom_button;
	const redraw = frappe.utils.debounce((frm) => draw(frm), 150);
	Form.prototype.add_custom_button = function (...args) {
		const button = add_custom_button.apply(this, args);
		if (this.mh_path) redraw(this);
		return button;
	};
}

export const has_path = (doctype) => FLOW.includes(doctype);
export const fetch_path = (doctype, name) => frappe.xcall("mhtheme.document_path.get", { doctype, name });

async function render(frm) {
	if (!has_path(frm.doctype)) return;
	const name = frm.docname;
	if (frm.mh_path?.name !== name) {
		frm.mh_path = null;
		draw(frm);
	}
	if (frm.is_new()) return;
	const stages = await fetch_path(frm.doctype, name).catch(() => null);
	if (frm.docname !== name) return;
	frm.mh_path = { name, stages };
	draw(frm);
}

function draw(frm) {
	const $layout = $(frm.layout.wrapper);
	$layout.children(".mh-path").remove();
	const { name, stages } = frm.mh_path || {};
	if (stages?.length && name === frm.docname) $layout.prepend(path_element(stages, frm));
}

function step_state(stage) {
	if (stage.percent === null) return "empty";
	return stage.percent >= 100 ? "done" : "partial";
}

function step_text(stage, later_exists) {
	if (!stage.docs.length) return later_exists ? __("Skipped") : __("Not yet");
	const drafts = stage.docs.filter((d) => d.docstatus === 0).length;
	if (drafts === stage.docs.length) return __("Draft");
	if (stage.docs.length === 1 && stage.percent >= 100) {
		const doc = stage.docs[0];
		return doc.amount ? money(doc.amount, doc.currency) : frappe.datetime.str_to_user(doc.date);
	}
	if (stage.percent < 100) return __("{0}% done", [stage.percent]);
	return __("{0} documents", [stage.docs.length]);
}

export function path_element(stages, frm) {
	const $path = $(`<nav class="mh-path" aria-label="${__("Document path")}"><ol></ol></nav>`);
	for (const [i, stage] of stages.entries()) {
		const later_exists = stages.slice(i + 1).some((s) => s.docs.length);
		const state = step_state(stage);
		const $step = $(`<li class="mh-step is-${state} ${stage.current ? "is-here" : ""}"
				style="--done:${stage.percent || 0}%">
			<button type="button" ${stage.current ? 'aria-current="step"' : ""}>
				<span class="mh-step-mark">${doctype_icon(stage.doctype)}</span>
				<span class="mh-step-name">${esc(__(stage.doctype))}</span>
				<span class="mh-step-text">${esc(step_text(stage, later_exists))}</span>
			</button></li>`);
		const can_create = !stage.docs.length && frm && makes(frm, stage.doctype);
		if (can_create) {
			$step.addClass("can-create").find(".mh-step-text").html(`${icon("plus")}${__("Create")}`);
		}
		$step.find("button").on("click", (e) => {
			if (can_create) return frm.make_new(stage.doctype);
			const others = stage.docs.filter((d) => !d.current);
			if (stage.docs.length === 1 && others.length) return open(stage.doctype, others[0].name);
			if (stage.docs.length > 1) toggle_list($step, stage);
		});
		if (!stage.docs.length && !can_create) $step.find("button").prop("disabled", true);
		$step.appendTo($path.find("ol"));
	}
	return $path;
}

// Asks ERPNext itself: the step can be created only when the form offers the button for it now.
function makes(frm, doctype) {
	const label = frm.custom_make_buttons?.[doctype];
	// ERPNext names its buttons in its own words, not in the words of the theme.
	return !!(label && frm.custom_buttons[window.__(label)]);
}

const open = (doctype, name) => frappe.set_route("Form", doctype, name);

function toggle_list($step, stage) {
	const was_open = $step.children(".mh-step-list").length;
	$(".mh-step-list").remove();
	if (was_open) return;
	const $list = $('<div class="mh-step-list"></div>');
	for (const doc of stage.docs) {
		$(`<button type="button" ${doc.current ? "disabled" : ""}>
			<bdi>${esc(doc.name)}</bdi>
			<span>${esc(doc.docstatus === 0 ? __("Draft") : doc.amount ? money(doc.amount, doc.currency) : __(doc.status))}</span>
		</button>`)
			.on("click", () => open(stage.doctype, doc.name))
			.appendTo($list);
	}
	$list.appendTo($step);
	setTimeout(() =>
		$(document).one("click", (e) => {
			if (!$.contains($list[0], e.target)) $list.remove();
		})
	);
}
