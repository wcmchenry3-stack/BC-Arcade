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
 * its tier's maxLoss against the tier's own values (a bug, not a slip); 2 on
 * usage, an unreadable file or a bad export.
 */

import { runCli } from "../../frontend/tooling/yacht/cli";

process.exitCode = runCli(process.argv.slice(2), {
  out: (s) => console.log(s),
  err: (s) => console.error(s),
});
