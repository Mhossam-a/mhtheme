// A customer paid, or a supplier gets paid: which invoices is it for? All of them are chosen to begin with.
import { esc, money } from "../core";
import { late_by, short_date } from "../words";
import { __ } from "../text";
import { open_draft } from "../flow/actions";

export async function settle(way, party) {
	const found = await frappe.xcall("mhtheme.accounts.invoices", { way, party });
	const { invoices, label, loose, currency } = found;
	if (!invoices.length) return frappe.show_alert({ message: __("{0} has no open invoices.", [esc(label)]), indicator: "gray" });
	const go = (names) => open_draft("mhtheme.accounts.pay_draft", { way, names: JSON.stringify(names) });
	if (invoices.length === 1 && !loose) return go([invoices[0].name]);

	const chosen = new Set(invoices.filter((i) => !i.alone).map((i) => i.name));
	if (!chosen.size) chosen.add(invoices[0].name);
	const dialog = new frappe.ui.Dialog({
		title: way === "in" ? __("Which invoices did {0} pay?", [esc(label)]) : __("Which invoices of {0} do we pay?", [esc(label)]),
		primary_action_label: __("Continue"),
		primary_action: () => {
			dialog.hide();
			go(invoices.filter((i) => chosen.has(i.name)).map((i) => i.name));
		},
	});
	const $body = $('<div class="mh-settle"></div>').appendTo(dialog.$body);
	const draw = () => {
		const picked = invoices.filter((i) => chosen.has(i.name));
		$body.html(`${loose > 0 ? `<p class="mh-warn">${__("{0} was paid before and is not matched to an invoice.", [money(loose, currency)])}</p>` : ""}
			${invoices
				.map(
					(i) => `<label><input type="checkbox" value="${esc(i.name)}" ${chosen.has(i.name) ? "checked" : ""}>
						<span><b>${esc(i.bill_no || i.name)}</b><small class="${i.late ? "is-late" : ""}">${i.late ? late_by(i.late) : i.due ? short_date(i.due) : ""}</small>
						${i.alone && invoices.length > 1 ? `<small>${__("Paid on its own")}</small>` : ""}</span>
						<b>${money(i.amount, i.currency)}</b></label>`
				)
				.join("")}
			<p class="mh-sum"><span>${__("Total")}</span><b>${picked.length ? money(picked.reduce((s, i) => s + i.amount, 0), picked[0].currency) : ""}</b></p>`);
		dialog.get_primary_btn().prop("disabled", !picked.length);
	};
	$body.on("change", "input", (e) => {
		const invoice = invoices.find((i) => i.name === e.target.value);
		if (!e.target.checked) chosen.delete(invoice.name);
		else {
			// Parts and other currencies need a payment of their own.
			for (const name of [...chosen]) if (invoice.alone || invoices.find((i) => i.name === name).alone) chosen.delete(name);
			chosen.add(invoice.name);
		}
		draw();
		$body.find(`input[value="${CSS.escape(invoice.name)}"]`).trigger("focus");
	});
	draw();
	dialog.show();
}
