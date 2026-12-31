// The icons of the desktop are ERPNext's own, on tiles in the colours of the theme. What has none gets a drawing of the
// same kind: a thin line, and one light shape behind it.
import { esc } from "../core";
import { doctype_picture } from "../icons";
import { DRAWINGS } from "./drawings";

// By the name that Frappe, ERPNext and Frappe HR give the section.
const OF_SECTION = {
	Accounts: "bank", Selling: "storefront", Buying: "shopping-cart-simple", Stock: "warehouse", Manufacturing: "factory", Projects: "kanban",
	Assets: "buildings", Quality: "seal-check", Support: "headset", CRM: "handshake", Setup: "sliders-horizontal", "ERPNext Settings": "sliders-horizontal",
	"HR Setup": "identification-card", "Shift & Attendance": "clock", Leaves: "calendar-check", Expenses: "receipt", Payroll: "money",
	Performance: "chart-line-up", Tenure: "path", Recruitment: "user-plus", "Tax & Benefits": "percent",
	Users: "users", Printing: "printer", Email: "envelope-simple", Workflow: "tree-structure", Data: "database", Website: "globe-simple",
	Integrations: "plugs-connected", Contacts: "address-book", Automation: "lightning", Build: "code", Studio: "layout", Flow: "flow-arrow", System: "desktop", Geo: "map-pin",
	// Single subjects that ERPNext gives an icon of their own when people arrange the desktop.
	Accounting: "bank", Banking: "bank", Invoicing: "receipt", Payments: "money", "Financial Reports": "chart-line-up", Taxes: "percent", Budget: "money",
	"Accounts Setup": "tree-structure", "Share Management": "chart-line-up", Subscription: "calendar-blank", Subcontracting: "arrows-left-right", Organization: "tree-structure", Home: "desktop",
};
// By the picture that the theme gives a document elsewhere.
const OF_PICTURE = {
	pi: "receipt", po: "shopping-cart-simple", sell: "storefront", pay: "money", move: "arrows-left-right", hr: "identification-card", truck: "truck", pr: "truck",
	item: "package", crm: "handshake", talk: "handshake", book: "book-open", stock: "warehouse", count: "clipboard-text", tree: "tree-structure", price: "tag", sq: "tag",
	mfg: "factory", days: "calendar-blank", proj: "kanban", asset: "buildings", support: "headset", quality: "seal-check", settings: "wrench", sup: "storefront", req: "clipboard-text", rfq: "envelope-simple",
};

const draw = (name) => `<svg class="mh-fine" viewBox="0 0 256 256" aria-hidden="true">${DRAWINGS[name]}</svg>`;

export const doctype_drawing = (doctype) => draw(OF_PICTURE[doctype_picture(doctype)] || "file-text");

// Sections whose icon has another name than they have.
const FILE = { accounts: "banking", setup: "erpnext_settings" };
function own_icon(section) {
	const name = frappe.scrub(section || "");
	const files = Object.values(frappe.boot.desktop_icon_urls || {}).flatMap((of) => of.solid || []);
	return files.find((url) => url.endsWith(`/${name}.svg`)) || files.find((url) => url.endsWith(`/${FILE[name]}.svg`));
}

// The picture is white on a colour of its app. Only the white is kept (css/_desktop.scss), so the tile can have ours.
const tile = (tone, inside) => `<span class="mh-ico ${tone}">${inside}</span>`;
export const today_icon = () => tile("is-today", draw("list-checks"));
export function section_icon(section, tone) {
	const url = own_icon(section);
	if (url) return tile(tone, `<img src="/${esc(encodeURI(url))}" alt="" width="64" height="64">`);
	return OF_SECTION[section] && tile(tone, draw(OF_SECTION[section]));
}

// The icons that people arrange themselves are images, so the drawing goes in as one, on a tile.
export function section_image(label) {
	const name = OF_SECTION[label];
	if (!name) return null;
	const color = getComputedStyle(document.documentElement).getPropertyValue("--mh-ico-work").trim() || "#1f4bd8";
	const shape = DRAWINGS[name].replaceAll('class="a"', 'opacity=".3"');
	return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 54 54"><rect width="54" height="54" rx="15.4" fill="${color}"/><g fill="#fff" transform="translate(12 12) scale(.1172)">${shape}</g></svg>`)}`;
}
