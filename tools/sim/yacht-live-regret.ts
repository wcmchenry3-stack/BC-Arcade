/**
 * Grade the Yacht computer's live decisions per difficulty against the exact
 * oracle (#4127). Offline tooling over frontend/tooling/yacht/liveRegret.ts.
 *
 * Usage (from the repo root):
 *   npx --prefix frontend tsx tools/sim/yacht-live-regret.ts games.txt
 *   npx --prefix frontend tsx tools/sim/yacht-live-regret.ts games.txt --difficulty hard
 *
 * games.txt is the compact export (SQL in docs/TESTING.md): one game per line,
 * `n|outcome|difficulty|turns`. A three-field line (no difficulty) takes
 * --difficulty (default hard). Exit code 1 when any decision loses more than
 * its tier's maxLoss against the tier's own values (a bug, not a slip).
 */

import { readFileSync } from "node:fs";
import {
  DIFFICULTIES,
  buildReport,
  errorCount,
  formatReport,
  parseExport,
} from "../../frontend/tooling/yacht/liveRegret";
import type { AiDifficulty } from "../../frontend/src/game/yacht/types";

const args = process.argv.slice(2);
const di = args.indexOf("--difficulty");
const difficulty = (di >= 0 ? args[di + 1] : "hard") as AiDifficulty;
const file = args.find(
  (a, i) => !a.startsWith("--") && (di < 0 || i !== di + 1),
);
if (!file || !DIFFICULTIES.includes(difficulty)) {
  console.error(
    "usage: yacht-live-regret.ts <games.txt> [--difficulty easy|medium|hard]",
  );
  process.exit(2);
}
const report = buildReport(parseExport(readFileSync(file, "utf8"), difficulty));
console.log(formatReport(report));
const errors = errorCount(report);
if (errors > 0) {
  console.error(`\n${errors} decision(s) above the tier's maxLoss`);
  process.exit(1);
}
