import { readFileSync } from "fs";
import path from "path";
/** The newest CHANGELOG sections, for the "What's new" pop-up after an update (web/lib/whats-new.ts). */
export function recentChanges(): string {
	try {
		const text = readFileSync(path.resolve(__dirname, "../../../CHANGELOG.md"), "utf8");
		const at = text.search(/^## \[?\d+\.\d+\.\d+/m);
		if (at < 0) return "";
		// Eight versions is plenty; the rest of a long changelog stays out of the app.
		const parts = text.slice(at).split(/^(?=## )/m).slice(0, 8);
		return parts.join("");
	} catch {
		return "";
	}
}
