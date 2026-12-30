// What waits for this person, read from the board of every module. The page of the day lists it and the desktop
// counts it, so both read the same answers and a server is asked once.
import { flow_of_key } from "../flow/registry";
import { SOURCES, rows_of } from "./waits";

const AT_ONCE = 3; // A small server has few workers, and other people need them too.
const PATIENCE = 1500; // After this, what is there is shown while the rest comes.
const FRESH = 30 * 1000;

class Work {
	constructor() {
		Object.assign(this, { data: {}, failed: new Set(), at: 0, waiting: 0 });
		// Nothing of one company may stand beside what is read for another.
		$(document).on("mh-company", () => this.forget());
		$(document).on("mh-changed", () => this.changed());
	}

	forget() {
		Object.assign(this, { data: {}, at: 0, asked: null, running: null });
		this.failed.clear();
	}

	// What is being read now is already old.
	changed() {
		this.running = this.asked = null;
		if (this.at) this.at = 1;
	}

	is_fresh() {
		return this.at && Date.now() - this.at < FRESH;
	}

	sources() {
		return SOURCES.filter((s) => s.key === "given" || flow_of_key(s.key));
	}

	// `tell` hears of what has come, as it comes. What was read last stays while the new answers come.
	load(tell, patience = PATIENCE) {
		Object.assign(this, { tell, patience });
		return (this.running ||= this.read());
	}

	async read() {
		const asked = (this.asked = {});
		const queue = this.sources();
		const began = Date.now();
		this.waiting = queue.length;
		const timer = setTimeout(() => this.asked === asked && this.tell(), this.patience);
		const worker = async () => {
			for (let source = queue.shift(); source; source = queue.shift()) {
				// One module that does not answer must not take the others with it.
				await frappe.xcall(source.method, {}, "POST", { silent: true }).then(
					(data) => {
						if (this.asked !== asked) return;
						this.data[source.key] = data;
						this.failed.delete(source.key);
					},
					() => this.asked === asked && this.failed.add(source.key)
				);
				if (this.asked !== asked) return;
				this.waiting--;
				if (Date.now() - began >= this.patience) this.tell();
			}
		};
		await Promise.all(Array.from({ length: AT_ONCE }, worker));
		clearTimeout(timer);
		if (this.asked !== asked) return;
		Object.assign(this, { at: Date.now(), running: null });
		this.tell();
	}

	groups() {
		const seen = new Set();
		// What somebody asked of this person comes first, and its module does not repeat it.
		const groups = {};
		for (const source of this.sources()) {
			if (!this.data[source.key]) continue;
			let rows = [];
			try {
				rows = rows_of(source, this.data[source.key]);
			} catch (e) {
				console.error(e);
				this.failed.add(source.key);
			}
			groups[source.key] = rows.filter((r) => !seen.has(r.key) && seen.add(r.key));
		}
		return this.sources().map((source) => ({ source, flow: flow_of_key(source.key), rows: groups[source.key] })).filter((g) => g.rows);
	}
}

let one;
export const work = () => (one ||= new Work());
