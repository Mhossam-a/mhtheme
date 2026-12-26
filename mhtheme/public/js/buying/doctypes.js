import { boot } from "../core";

const DOCTYPES = ["Material Request", "Request for Quotation", "Supplier Quotation", "Purchase Order", "Purchase Receipt", "Purchase Invoice"];
export const in_buying = (doctype) => !!boot.buying && DOCTYPES.includes(doctype);
