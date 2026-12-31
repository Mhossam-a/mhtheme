// ERPNext draws a chart in a box of its own, and in dark mode that box sets its colours again. This lets
// the colours of the theme through. A chart reads its colours once, while it is drawn, so the rule has to
// be in the box as soon as the box is there.
const numbered = (name, count) => Array.from({ length: count }, (_, n) => `--chart-${name}-${n + 1}: inherit;`);
const RULE = `.frappe-island-root[data-theme] { ${[...numbered("categorical", 10), ...numbered("sequential", 9)].join(" ")} } text { font-family: var(--font-stack) !important; }`;

function let_colours_in(el) {
	el.querySelectorAll(".frappe-island").forEach(({ shadowRoot }) => {
		if (!shadowRoot || shadowRoot.querySelector("style.mh-colours")) return;
		const style = document.createElement("style");
		style.className = "mh-colours";
		style.textContent = RULE;
		shadowRoot.prepend(style);
	});
}

export function setup_charts() {
	const draw = frappe.ui.chart;
	if (!draw) return;
	const drawn = function (el, config) {
		const target = el?.jquery ? el[0] : el;
		if (!target?.querySelectorAll) return draw.call(this, el, config);
		const watch = new MutationObserver(() => let_colours_in(target));
		watch.observe(target, { childList: true, subtree: true });
		const stop = () => watch.disconnect();
		let chart;
		try {
			chart = draw.call(this, el, config);
		} finally {
			if (chart?.ready?.then) chart.ready.then(stop, stop);
			else stop();
		}
		return chart;
	};
	frappe.ui.chart = Object.assign(drawn, draw);
}
