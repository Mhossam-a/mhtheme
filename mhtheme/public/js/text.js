// Every phrase of the theme is translated under its own context, so the theme never changes a word that
// ERPNext uses somewhere else. A name the theme does not translate falls back to ERPNext's own word.
const CONTEXT = "Mhtheme";

export const __ = (text, values, form) => window.__(text, values, form ? `${CONTEXT} ${form}` : CONTEXT);
