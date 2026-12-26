// Two tones of one colour: the quiet shape behind, the telling part in front.
const PICTURES = {
	plus: '<path d="M10.8 4h2.4v6.8H20v2.4h-6.8V20h-2.4v-6.8H4v-2.4h6.8z"/>',
	tick: '<path d="M9.4 18.6 3 12.2l2.4-2.4 4 4L18.6 4.6 21 7z"/>',
	find: '<path d="M10.5 3a7.5 7.5 0 0 1 6 12l4.6 4.6-1.6 1.6-4.6-4.6A7.5 7.5 0 1 1 10.5 3zm0 2.2a5.3 5.3 0 1 0 0 10.6 5.3 5.3 0 0 0 0-10.6z"/>',
	home: '<path class="a" d="M3 5h18v14H3z"/><path d="M5 8h4v3H5zm6 0h8v2h-8zM5 13h4v3H5zm6 0h8v2h-8z"/>',
	req: '<path class="a" d="M5 4h14v17H5z"/><path d="M9 2h6v4H9zM8 10h8v2H8zm0 4h5v2H8z"/>',
	rfq: '<path class="a" d="M2 5h20v14H2z"/><path d="M2 5h20v3l-10 6L2 8z"/>',
	sq: '<path class="a" d="M3 3h9l9 9-9 9-9-9z"/><path d="M7.5 5.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM12 21l9-9-3-3-9 9z"/>',
	po: '<path class="a" d="M4 9h16l-2 11H6z"/><path d="M2 8h20v3H2zM8.5 2.5l1.9 1.1L7.5 8H5zM15.5 2.5l-1.9 1.1L16.5 8H19zM8 13h2v5H8zm6 0h2v5h-2z"/>',
	pr: '<path class="a" d="M3 9h18v12H3z"/><path d="M10.8 2h2.4v8H17l-5 6-5-6h3.8zM3 18h18v3H3z"/>',
	pi: '<path class="a" d="M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M8 6h8v2H8zm0 4h8v2H8zm0 4h4v2H8z"/>',
	pay: '<path class="a" d="M2 6h20v12H2z"/><path d="M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM2 6h4a4 4 0 0 1-4 4zm20 0h-4a4 4 0 0 0 4 4zM2 18h4a4 4 0 0 0-4-4zm20 0h-4a4 4 0 0 1 4-4z"/>',
	sup: '<path class="a" d="M4 11h16v10H4z"/><path d="M4 3h16l2 6a3 3 0 0 1-5 2 3.2 3.2 0 0 1-5 0 3.2 3.2 0 0 1-5 0 3 3 0 0 1-5-2zM10 15h4v6h-4z"/>',
	item: '<path class="a" d="M3 7l9 5v10l-9-5z"/><path d="M12 2l9 5-9 5-9-5zM21 7v10l-9 5V12z"/>',
	rep: '<path class="a" d="M3 3h18v18H3z"/><path d="M7 12h2.5v6H7zm4-5h2.5v11H11zm4 3h2.5v8H15z"/>',
	sell: '<path class="a" d="M4 7h16v14H4z"/><path d="M8 7a4 4 0 0 1 8 0h-2a2 2 0 0 0-4 0zM9 11h6l-3 6z"/>',
	stock: '<path class="a" d="M2 9l10-6 10 6v12H2z"/><path d="M6 12h12v3H6zm0 5h12v4H6z"/>',
	acc: '<path class="a" d="M5 2h14v20H5z"/><path d="M8 5h8v4H8zM8 12h2v2H8zm3 0h2v2h-2zm3 0h2v6h-2zM8 16h2v2H8zm3 0h2v2h-2z"/>',
	hr: '<path class="a" d="M3 21c0-5 4-8 9-8s9 3 9 8z"/><path d="M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z"/>',
	proj: '<path class="a" d="M3 4h18v16H3z"/><path d="M5 7h8v2.5H5zm4 4h8v2.5H9zm3 4h7v2.5h-7z"/>',
	mfg: '<path class="a" d="M2 21V9l6 4V9l6 4V9l8 5v7z"/><path d="M16 2h4l1 11-6-3zM5 16h3v3H5zm5 0h3v3h-3z"/>',
	more: '<path d="M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z"/>',
	close: '<path d="M6.4 4.6 12 10.2l5.6-5.6 1.8 1.8L13.8 12l5.6 5.6-1.8 1.8L12 13.8l-5.6 5.6-1.8-1.8L10.2 12 4.6 6.4z"/>',
	up: '<path d="m12 7 7 7-1.8 1.8L12 10.6l-5.2 5.2L5 14z"/>',
	down: '<path d="m12 17-7-7 1.8-1.8L12 13.4l5.2-5.2L19 10z"/>',
	look: '<path class="a" d="M12 5C6 5 2.5 9.5 1 12c1.5 2.5 5 7 11 7s9.5-4.5 11-7c-1.5-2.5-5-7-11-7z"/><path d="M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z"/>',
	price: '<path class="a" d="M4 2h16v20H4z"/><path d="M7 6h10v2H7zm0 4h10v2H7zm0 6h6v2H7z"/>',
	asset: '<path class="a" d="M3 9h18v12H3z"/><path d="M8 3h8v6h-2V5h-4v4H8zM3 13h7v2h4v-2h7v2H3z"/>',
	crm: '<path class="a" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20z"/><path d="M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10z"/>',
	support: '<path class="a" d="M4 11a8 8 0 0 1 16 0v3H4z"/><path d="M2 11h5v8H4a2 2 0 0 1-2-2zm15 0h5v6a2 2 0 0 1-2 2h-3zm-4 9h6v2h-6z"/>',
	quality: '<path class="a" d="M12 1l9 4v7c0 5-4 9-9 11-5-2-9-6-9-11V5z"/><path d="M10.8 16.2 6.6 12l1.9-1.9 2.3 2.3 4.9-4.9 1.9 1.9z"/>',
	settings: '<path class="a" d="M3 5h18v3H3zm0 6h18v3H3zm0 6h18v3H3z"/><path d="M7 3h3v7H7zm7 6h3v7h-3zm-6 6h3v7H8z"/>',
};

export const picture = (name) => `<svg class="mh-pic" viewBox="0 0 24 24" aria-hidden="true">${PICTURES[name]}</svg>`;

const OF_DOCTYPE = {
	"Material Request": "req",
	"Request for Quotation": "rfq",
	"Supplier Quotation": "sq",
	"Purchase Order": "po",
	"Purchase Receipt": "pr",
	"Purchase Invoice": "pi",
	"Payment Entry": "pay",
	Supplier: "sup",
	Item: "item",
	"Price List": "price",
};
export const doctype_picture = (doctype) => OF_DOCTYPE[doctype];

// The names are those of the sidebars ERPNext 16 and Frappe HR ship.
const OF_MODULE = {
	Buying: "po",
	Selling: "sell",
	Stock: "stock",
	Invoicing: "pi",
	Payments: "pay",
	"Financial Reports": "acc",
	Manufacturing: "mfg",
	Projects: "proj",
	Assets: "asset",
	CRM: "crm",
	Support: "support",
	Quality: "quality",
	"ERPNext Settings": "settings",
	Home: "home",
	"HR Setup": "hr",
	Payroll: "pay",
};
export const module_picture = (module) => OF_MODULE[module];
