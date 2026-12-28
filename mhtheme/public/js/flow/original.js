// The paper beside the form: a supplier's bill, a receipt or an order that somebody types from. ERPNext shows
// a file that is already attached, once the document is saved. Here it can be put there first, read closely
// while the document is written, and it is attached by itself with the first save.
import { esc, money } from "../core";
import { doctype_picture, picture } from "../icons";
import { __ } from "../text";
import { touch } from "../tabs/store";
import { flow_of_form } from "./registry";

// Documents that are usually written from a paper. The others offer it once a file is attached.
const WRITTEN = ["Purchase Invoice", "Purchase Receipt", "Supplier Quotation", "Expense Claim", "Payment Entry", "Journal Entry", "Sales Order", "Asset Repair"];
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];
const KEY = "mh-original-open";

// Files of documents that ERPNext has not saved yet, by the name of the document.
const waiting = new Map();
const files_of = (frm) => waiting.get(`${frm.doctype}/${frm.docname}`) || [];

const read_open = () => {
	try {
		return JSON.parse(localStorage.getItem(KEY)) || {};
	} catch {
		return {};
	}
};
const keeps_open = (doctype) => !!read_open()[doctype];
const remember = (doctype, open) => {
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...read_open(), [doctype]: open }));
	} catch {
		// A browser that keeps nothing starts closed.
	}
};

const title = (frm) => (frm.doctype === "Purchase Invoice" ? __("Supplier's bill") : __("Original document"));
const pane = (frm) => frm.attachments?.attachment_preview;
const is_open = (frm) => !!pane(frm)?.length && !pane(frm).hasClass("hidden");
const may_add = (frm) => frm.is_new() || (frm.has_perm("write") && !frm.attachments.max_reached());

// The latest file comes first.
function papers(frm) {
	const held = files_of(frm).map((f) => ({ ...f, held: true }));
	const saved = frm.is_new() ? [] : frm.attachments.get_attachments().filter((a) => ["image", "pdf"].includes(frm.attachments.get_preview_type(a, frm.attachments.get_file_url(a))));
	return [...held, ...[...saved].sort((a, b) => String(b.creation || "").localeCompare(String(a.creation || "")))];
}
const url_of = (frm, paper) => (paper.held ? paper.file_url : frm.attachments.get_file_url(paper));

export function setup_original() {
	const Attachments = frappe.ui.form.Attachments?.prototype;
	// Older versions of Frappe have no place beside the form for this.
	if (!Attachments?.show_attachment_preview) return;
	const { show_attachment_preview, resize_preview } = Attachments;
	Attachments.show_attachment_preview = function (file, url) {
		const shown = this.attachment_preview.attr("data-file-url") === url && this.attachment_preview.attr("data-docname") === this.frm.docname && !this.attachment_preview.hasClass("hidden");
		show_attachment_preview.call(this, file, url);
		// Escape closes the menus of the fields, and would take the paper away with them.
		$(document).off("keydown.attachment_preview");
		if (!shown) dress(this.frm, url);
	};
	// ERPNext measures from the right edge, and in Arabic the paper stands on the left.
	Attachments.resize_preview = function (event) {
		if (!frappe.utils.is_rtl()) return resize_preview.call(this, event);
		const box = this.frm.page.wrapper.find(".layout-main")[0]?.getBoundingClientRect();
		if (box && this.is_resizing_attachment_preview) this.set_preview_width(((event.clientX - box.left) / box.width) * 100);
	};
	const { setup_file_drop } = frappe.ui.form.Form.prototype;
	frappe.ui.form.Form.prototype.setup_file_drop = function (...args) {
		// ERPNext refuses a file on a document that is not saved. On these it waits for the save.
		this.$wrapper[0].addEventListener(
			"drop",
			(e) => {
				const files = e.dataTransfer?.files;
				if (!files?.length || !offers(this) || !(this.is_new() || e.target.closest(".attachment-preview"))) return;
				e.preventDefault();
				e.stopImmediatePropagation();
				add(this, files);
			},
			true
		);
		return setup_file_drop.apply(this, args);
	};
	document.addEventListener("paste", (e) => {
		const frm = window.cur_frm;
		const files = [...(e.clipboardData?.files || [])].filter((f) => TYPES.includes(f.type));
		if (!files.length || !frm || frappe.get_route()[0] !== "Form" || e.target.closest?.(".modal, .ql-editor") || !offers(frm) || !is_open(frm)) return;
		e.preventDefault();
		add(frm, files);
	});
	$(document)
		.on("form-refresh", (e, frm) => {
			if (!offers(frm)) return frm.mh_paper?.detach();
			frm.add_custom_button(title(frm), () => toggle(frm));
			// On a phone ERPNext keeps such buttons in a menu, and a picture is taken with the phone.
			frm.mh_paper ||= $('<button type="button" class="mh-paper-ask"></button>').on("click", () => toggle(frm));
			frm.mh_paper.html(`${picture(doctype_picture(frm.doctype) || "po")}<span>${title(frm)}</span>`).prependTo(frm.layout.wrapper);
			const some = papers(frm);
			if (!is_open(frm) && keeps_open(frm.doctype) && !frappe.is_mobile() && (some.length || (frm.is_new() && WRITTEN.includes(frm.doctype)))) open(frm);
			else if (is_open(frm)) total(frm);
			mark(frm);
		})
		.on("rename", (e, doctype, old, name) => saved(doctype, old, name))
		// The total stands under the paper, where the two are compared.
		.on("input change", ".form-layout", () => setTimeout(() => window.cur_frm && is_open(cur_frm) && total(cur_frm), 600));
	$(document).ajaxComplete(() => window.cur_frm && is_open(cur_frm) && total(cur_frm));
}

const offers = (frm) => !!frm.attachments?.attachment_preview && !!flow_of_form(frm) && (WRITTEN.includes(frm.doctype) ? !!papers(frm).length || may_add(frm) : !!papers(frm).length);

const mark = (frm) => {
	const count = papers(frm).length;
	const $button = frm.custom_buttons?.[title(frm)];
	$button?.addClass("mh-original");
	$button?.add(frm.mh_paper).attr({ "aria-pressed": is_open(frm), "data-count": count || null });
};

function toggle(frm) {
	if (is_open(frm)) close(frm);
	else {
		remember(frm.doctype, true);
		open(frm);
		// Nothing to show yet, so the next thing is choosing a file.
		if (!papers(frm).length && frappe.is_mobile()) choose(frm);
	}
}

function close(frm) {
	remember(frm.doctype, false);
	frm.attachments.hide_attachment_preview();
	mark(frm);
}

function open(frm, paper = papers(frm)[0]) {
	if (paper) frm.attachments.show_attachment_preview(paper, url_of(frm, paper));
	else empty(frm);
	mark(frm);
}

function empty(frm) {
	const { attachments } = frm;
	attachments.set_preview_width(attachments.attachment_preview_width);
	frm.page.wrapper.addClass("attachment-preview-open");
	pane(frm)
		.removeClass("hidden")
		.attr({ "data-docname": frm.docname, "data-file-url": "" })
		.html(`<div class="attachment-preview-header"><div class="attachment-preview-title">${title(frm)}</div>
			<div class="attachment-preview-actions">${tool("close", "close", __("Close"))}</div></div>
			<div class="attachment-preview-body"><button type="button" class="mh-paper-drop" data-do="choose">
				<span class="mh-paper-sheet">${picture(doctype_picture(frm.doctype) || "po")}</span>
				<b>${frm.doctype === "Purchase Invoice" ? __("Add the supplier's bill") : __("Add the original document")}</b>
				<span>${frappe.is_mobile() ? __("Take a picture or choose a file.") : __("Drop a picture or a PDF here, paste it, or press to choose a file.")}</span>
				${frm.is_new() ? `<span>${__("It is attached when you save.")}</span>` : ""}
			</button></div>`);
	listen(frm);
}

const tool = (what, icon, words) => `<button type="button" class="mh-paper-tool" data-do="${what}" title="${esc(words)}" aria-label="${esc(words)}">${picture(icon)}</button>`;

// What ERPNext draws, with what reading a paper needs.
function dress(frm, url) {
	const $pane = pane(frm);
	const all = papers(frm);
	const at = all.findIndex((p) => url_of(frm, p) === url);
	const paper = all[at];
	const $actions = $pane.find(".attachment-preview-actions");
	if (all.length > 1 && at >= 0) {
		$actions.before(`<div class="mh-paper-pages">${tool("previous", "before", __("Previous file"))}<span dir="ltr">${at + 1} / ${all.length}</span>${tool("next", "after", __("Next file"))}</div>`);
	}
	if (paper?.held) {
		$actions.find(".attachment-preview-copy-link").remove();
		if (paper.failed) $pane.find(".attachment-preview-body").before(`<div class="mh-paper-note is-failed"><span>${__("The file is not attached yet.")} ${esc(paper.failed)}</span><button type="button" class="mh-link" data-do="retry">${__("Try again")}</button></div>`);
		else if (frm.is_new()) $pane.find(".attachment-preview-body").before(`<div class="mh-paper-note"><span>${__("It is attached when you save.")}</span><button type="button" class="mh-link" data-do="remove">${__("Remove")}</button></div>`);
	}
	if (offers(frm) && may_add(frm)) $actions.prepend(tool("choose", "plus", __("Add another file")));
	const img = $pane.find(".attachment-preview-body > img")[0];
	if (img) zoom(img, $pane);
	$pane.append('<div class="mh-paper-total" aria-live="polite"></div>');
	total(frm);
	listen(frm);
	mark(frm);
}

function listen(frm) {
	const step = (by) => {
		const all = papers(frm);
		const at = all.findIndex((p) => url_of(frm, p) === pane(frm).attr("data-file-url"));
		open(frm, all[(at + by + all.length) % all.length]);
	};
	const does = {
		choose: () => choose(frm),
		close: () => close(frm),
		previous: () => step(-1),
		next: () => step(1),
		remove: () => drop_held(frm),
		retry: () => attach(frm.doctype, frm.docname),
	};
	const $pane = pane(frm).off(".mh").on("click.mh", "[data-do]", (e) => does[e.currentTarget.dataset.do]?.());
	$pane.find(".attachment-preview-close").on("click", () => {
		remember(frm.doctype, false);
		mark(frm);
	});
}

function total(frm) {
	const { doc } = frm;
	const amount = flt(doc.disable_rounded_total ? 0 : doc.rounded_total) || flt(doc.grand_total) || flt(doc.paid_amount) || flt(doc.total_claimed_amount) || flt(doc.total_debit);
	const currency = doc.currency || doc.paid_from_account_currency || frappe.get_doc(":Company", doc.company)?.default_currency;
	const html = amount ? `<span>${__("Total in the document")}</span><b>${esc(money(amount, currency))}</b>` : "";
	const $total = pane(frm).find(".mh-paper-total");
	if ($total.length && $total.data("html") !== html) $total.html(html).data("html", html);
}

// ---- reading a picture

function zoom(img, $pane) {
	const body = img.parentElement;
	body.classList.add("mh-paper-body");
	// ERPNext turns left and right around in the styles of an Arabic page. A picture has no such direction.
	body.dir = "ltr";
	const sheet = document.createElement("div");
	sheet.className = "mh-paper-picture";
	img.before(sheet);
	sheet.append(img);
	let scale = 1;
	let turn = 0;
	const lay = () => {
		if (!img.naturalWidth) return;
		const side = turn % 180 !== 0;
		const [w, h] = side ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight];
		// At rest the paper is as wide as its place, so its words are as large as they can be.
		const width = Math.max(80, (body.clientWidth - 24) * scale);
		const height = (width * h) / w;
		Object.assign(sheet.style, { width: `${width}px`, height: `${height}px` });
		Object.assign(img.style, { top: "50%", left: "50%", width: `${side ? height : width}px`, height: `${side ? width : height}px`, transform: `translate(-50%, -50%) rotate(${turn}deg)` });
		$bar.find("[data-zoom=out]").prop("disabled", scale <= 0.5);
		$bar.find("[data-zoom=in]").prop("disabled", scale >= 5);
	};
	const to = (next, x = body.clientWidth / 2, y = body.clientHeight / 2) => {
		const before = [sheet.offsetWidth, sheet.offsetHeight];
		const box = sheet.getBoundingClientRect();
		const place = body.getBoundingClientRect();
		const point = [(x + place.left - box.left) / before[0], (y + place.top - box.top) / before[1]];
		scale = Math.min(5, Math.max(0.5, next));
		lay();
		const now = sheet.getBoundingClientRect();
		// What was under the pointer stays under it.
		body.scrollLeft += now.left + point[0] * now.width - (x + place.left);
		body.scrollTop += now.top + point[1] * now.height - (y + place.top);
	};
	const button = (what, icon, words) => `<button type="button" class="mh-paper-tool" data-zoom="${what}" title="${esc(words)}" aria-label="${esc(words)}">${picture(icon)}</button>`;
	const $bar = $(`<div class="mh-paper-bar">${button("out", "minus", __("Zoom out"))}${button("in", "plus", __("Zoom in"))}${button("fit", "fit", __("Fit the width"))}${button("turn", "turn", __("Rotate"))}</div>`);
	$bar.on("click", "[data-zoom]", (e) => {
		const what = e.currentTarget.dataset.zoom;
		if (what === "in") to(scale * 1.35);
		if (what === "out") to(scale / 1.35);
		if (what === "fit") to(1);
		if (what === "turn") {
			turn = (turn + 90) % 360;
			lay();
		}
	});
	$pane.append($bar);
	body.tabIndex = 0;
	body.setAttribute("role", "group");
	body.setAttribute("aria-label", img.alt);
	body.addEventListener("wheel", (e) => {
		if (!e.ctrlKey && !e.metaKey) return;
		e.preventDefault();
		const place = body.getBoundingClientRect();
		to(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - place.left, e.clientY - place.top);
	}, { passive: false });
	body.addEventListener("dblclick", (e) => {
		const place = body.getBoundingClientRect();
		to(scale > 1.05 ? 1 : 2.2, e.clientX - place.left, e.clientY - place.top);
	});
	body.addEventListener("pointerdown", (e) => {
		// A finger scrolls by itself, and the edge of the box is its scroll bar.
		if (e.pointerType !== "mouse" || e.button || !e.target.closest(".mh-paper-picture")) return;
		e.preventDefault();
		body.focus({ preventScroll: true });
		const from = [e.clientX + body.scrollLeft, e.clientY + body.scrollTop];
		const move = (m) => body.scrollTo(from[0] - m.clientX, from[1] - m.clientY);
		const end = () => {
			body.classList.remove("is-held");
			window.removeEventListener("pointermove", move);
		};
		body.classList.add("is-held");
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", end, { once: true });
		window.addEventListener("pointercancel", end, { once: true });
	});
	img.draggable = false;
	img.addEventListener("load", lay);
	new ResizeObserver(lay).observe(body);
	lay();
}

// ---- adding a file

function choose(frm) {
	const input = Object.assign(document.createElement("input"), { type: "file", accept: TYPES.join(","), multiple: true });
	input.addEventListener("change", () => input.files.length && add(frm, input.files));
	input.click();
}

function add(frm, list) {
	const limit = cint(frappe.boot.max_file_size) || 25 * 1024 * 1024;
	const key = `${frm.doctype}/${frm.docname}`;
	const room = frm.meta.max_attachments ? frm.meta.max_attachments - files_of(frm).length - (frm.is_new() ? 0 : frm.attachments.get_attachments().length) : Infinity;
	const good = [];
	for (const file of list) {
		if (!TYPES.includes(file.type)) frappe.show_alert({ message: __("{0} is not a picture or a PDF.", [esc(file.name)]), indicator: "orange" });
		else if (file.size > limit) frappe.show_alert({ message: __("{0} is larger than {1} MB.", [esc(file.name), Math.floor(limit / 1048576)]), indicator: "orange" });
		else if (good.length >= room) frappe.show_alert({ message: __("This document cannot take more files."), indicator: "orange" });
		else good.push({ file, file_name: file.name, file_type: file.type, file_url: URL.createObjectURL(file) });
	}
	if (!good.length) return;
	waiting.set(key, [...good, ...files_of(frm)]);
	remember(frm.doctype, true);
	touch(frm.docname);
	open(frm);
	if (!frm.is_new()) attach(frm.doctype, frm.docname);
}

function drop_held(frm) {
	const url = pane(frm).attr("data-file-url");
	URL.revokeObjectURL(url);
	waiting.set(`${frm.doctype}/${frm.docname}`, files_of(frm).filter((f) => f.file_url !== url));
	open(frm);
}

function saved(doctype, old, name) {
	const held = waiting.get(`${doctype}/${old}`);
	if (!held?.length) return waiting.delete(`${doctype}/${old}`);
	waiting.delete(`${doctype}/${old}`);
	waiting.set(`${doctype}/${name}`, held);
	// The paper stays where it is while its document gets its number.
	const frm = frappe.views.formview?.[doctype]?.frm || window.cur_frm;
	if (frm?.doctype === doctype && pane(frm)?.attr("data-docname") === old) pane(frm).attr("data-docname", name);
	attach(doctype, name);
}

const busy = new Set();

async function attach(doctype, name) {
	const key = `${doctype}/${name}`;
	if (busy.has(key)) return;
	busy.add(key);
	const here = () => (window.cur_frm?.doctype === doctype && cur_frm.docname === name ? cur_frm : null);
	try {
		for (const held of [...(waiting.get(key) || [])].reverse()) {
			held.failed = "";
			try {
				const file = await upload(doctype, name, held.file);
				waiting.set(key, waiting.get(key).filter((f) => f !== held));
				const frm = here();
				if (!frm) continue;
				frm.attachments.attachment_uploaded(file);
				if (pane(frm).attr("data-file-url") === held.file_url && is_open(frm)) open(frm, file);
				frappe.show_alert({ message: __("{0} is attached.", [esc(file.file_name)]), indicator: "blue" });
			} catch (error) {
				held.failed = error.message;
				const frm = here();
				if (frm) {
					pane(frm).attr("data-file-url", "");
					open(frm, papers(frm).find((p) => p.file === held.file));
				} else frappe.show_alert({ message: `${__("The file is not attached yet.")} ${esc(name)}`, indicator: "red" }, 15);
			}
		}
	} finally {
		busy.delete(key);
		if (!waiting.get(key)?.length) waiting.delete(key);
		const frm = here();
		if (frm && offers(frm)) mark(frm);
	}
}

// ERPNext's own way in, with its own checks of size, type and permission.
async function upload(doctype, docname, file) {
	const body = new FormData();
	const open_to_all = frappe.get_meta(doctype)?.make_attachments_public;
	for (const [key, value] of Object.entries({ is_private: open_to_all ? 0 : 1, folder: "Home/Attachments", doctype, docname })) body.append(key, value);
	body.append("file", file, file.name);
	const answer = await fetch("/api/method/upload_file", { method: "POST", headers: { Accept: "application/json", "X-Frappe-CSRF-Token": frappe.csrf_token }, body }).catch(() => null);
	const data = await answer?.json().catch(() => null);
	if (answer?.ok && data?.message?.name) return data.message;
	let words = "";
	try {
		words = JSON.parse(data._server_messages).map((m) => strip_html(JSON.parse(m).message)).join(" ");
	} catch {
		// The server said nothing that can be read.
	}
	throw new Error(words);
}
