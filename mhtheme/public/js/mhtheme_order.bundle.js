import { lanes, strip } from "./threads";
import { satin } from "./satin";

// The ribbons of the customer's page: silver is what they have, colour is what is still coming.
const box = document.querySelector(".strands");
const strands = JSON.parse(box.dataset.strands);
const stages = JSON.parse(box.dataset.stages);
const HEAD = 44;
const NAME = 34;
const GAP = 14;

function draw() {
	const width = box.clientWidth;
	const rtl = document.documentElement.dir === "rtl";
	const most = Math.max(...strands.map((s) => s.value), 1);
	const thick = Math.min(64, 220 / strands.length + 14);
	// The first stage is far enough in for its name, and the last one leaves room for its own.
	const [first, last] = [width * 0.56, 28];
	const xs = stages.map((s, i) => first - ((first - last) * i) / Math.max(stages.length - 1, 1));
	const { defs, ribbon } = satin(width);
	const parts = [];
	const span = (className, text, x, y) => {
		const el = document.createElement("span");
		el.className = className;
		el.textContent = text;
		el.style.insetInlineStart = `${x}px`;
		el.style.top = `${y}px`;
		return el;
	};
	const texts = [];
	let y = HEAD;
	for (const s of strands) {
		const t = Math.max((s.value / most) * thick, 6);
		texts.push(span("name", s.name, 24, y));
		for (const lane of lanes({ steps: s.steps, thick: t, top: y + NAME })) {
			const colour = lane.stage < stages.length - 1;
			parts.push(ribbon({ ...strip({ from: width, to: xs[lane.stage], y: lane.y, t: lane.t }), t: lane.t, colour, className: colour ? "is-coming" : "is-here" }));
		}
		y += NAME + t + GAP;
	}
	const height = y + 14;
	stages.forEach((text, i) => {
		const el = span("stage", text, width - xs[i], 10);
		texts.push(el);
	});
	const lines = xs.map((x) => `<path class="line" d="M${x} 0V${height}"/>`).join("");
	box.style.height = `${height}px`;
	box.innerHTML = `<svg width="${width}" height="${height}" ${rtl ? "" : 'style="transform: scaleX(-1)"'}>${defs}${lines}${parts.join("")}</svg>`;
	box.append(...texts);
}

draw();
let timer;
window.addEventListener("resize", () => {
	clearTimeout(timer);
	timer = setTimeout(draw, 100);
});
