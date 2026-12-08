/**
 * Offline build for the Yacht win-chance tables (#4126).
 *
 * Node/tsx only — NEVER run on-device. For every late scorecard key (at most
 * 5 open boxes, ~220K keys) it works out the points still to come when the
 * player follows the EV oracle's policy: the standard deviation for all of
 * them, the exact distribution for keys with at most 2 open boxes. Writes
 * frontend/src/game/yacht/oracle/winTable.generated.ts.
 *
 * Takes about 20 minutes on typical dev hardware.
 *
 * Usage: npx --prefix frontend tsx tools/generators/build-yacht-win-table.ts
 */

import { writeFileSync } from "node:fs";
import {
  getHoldOptions,
  getOracleTable,
} from "../../frontend/src/game/yacht/oracle/oracle";
import { keysWithOpenBoxes } from "../../frontend/src/game/yacht/oracle/lateStates";
import {
  WIN_PMF_MAX_OPEN,
  WIN_SD_MAX_OPEN,
  encodeWinTables,
} from "../../frontend/src/game/yacht/oracle/winTableCodec";
import {
  WinStats,
  isReachableKey,
} from "../../frontend/tooling/yacht/oracleBuild/winStats";
import { renderWinTableModule } from "../../frontend/tooling/yacht/oracleBuild/renderWinTableModule";

const OUTPUT_PATH = "frontend/src/game/yacht/oracle/winTable.generated.ts";

const start = Date.now();
const stats = new WinStats(getOracleTable(), getHoldOptions());
let statesComputed = 0;
// Fewest open boxes first, so every key's successors are already solved.
for (let open = 1; open <= WIN_SD_MAX_OPEN; open++) {
  for (const key of keysWithOpenBoxes(open)) {
    if (!isReachableKey(key)) continue;
    stats.moments(key);
    if (open <= WIN_PMF_MAX_OPEN) stats.pmf(key);
    statesComputed++;
  }
  console.log(
    `  open=${open} statesSoFar=${statesComputed} elapsedSec=${((Date.now() - start) / 1000).toFixed(1)}`,
  );
}

const encoded = encodeWinTables(
  (key) => stats.sd(key),
  (key) => stats.pmf(key),
  isReachableKey,
);
const content = renderWinTableModule(encoded, {
  builtAt: new Date().toISOString(),
  statesComputed,
  buildSeconds: (Date.now() - start) / 1000,
});
writeFileSync(OUTPUT_PATH, content);
const payload =
  encoded.sdBase64.length +
  encoded.refsBase64.length +
  encoded.pmfBase64.length;
console.log(
  `Wrote ${OUTPUT_PATH}: ${content.length} B of source, ${payload} B of base64 payload`,
);
