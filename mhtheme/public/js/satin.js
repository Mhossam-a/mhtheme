// The finish of the ribbons: a soft change of tone along each one, and a line of light on its upper part.
// Silver is what is done or on time. Colour is what still needs someone.
let serial = 0;

const stops = (names) =>
	names.map((name, i) => `<stop offset="${i / (names.length - 1)}" style="stop-color: var(--mh-${name})"/>`).join("");

export function satin(width) {
	// Several drawings can be on one page, and each needs names of its own.
	const id = `mh-satin-${++serial}`;
	const tone = (name, colors) =>
		`<linearGradient id="${id}-${name}" gradientUnits="userSpaceOnUse" x1="0" x2="${width}">${stops(colors)}</linearGradient>`;
	return {
		defs: `<defs>${tone("colour", ["hue-end", "hue"])}${tone("silver", ["silver-light", "silver"])}</defs>`,
		ribbon: ({ d, spine, t, colour, className = "" }) =>
			`<g class="mh-ribbon ${className}"><path class="mh-strand ${colour ? "is-late" : ""}" style="fill: url(#${id}-${colour ? "colour" : "silver"})" d="${d}"/>${sheen(spine, t)}</g>`,
	};
}

// A thin ribbon has no room for a light: it would only look striped.
const sheen = (d, t) =>
	t < 9 ? "" : `<path class="mh-sheen" stroke-width="${(t * 0.34).toFixed(1)}" style="filter: blur(${(t * 0.09).toFixed(1)}px)" d="${d}"/>`;
