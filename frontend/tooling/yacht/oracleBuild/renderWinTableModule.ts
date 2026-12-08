/**
 * Renders winTable.generated.ts (build-only, #4126). Used by
 * tools/generators/build-yacht-win-table.ts; the encoding lives in
 * src/game/yacht/oracle/winTableCodec.ts so the runtime decoder can't drift.
 */

import {
  WIN_PMF_MAX_OPEN,
  WIN_PMF_SCALE,
  WIN_SD_MAX_OPEN,
  WIN_SD_SCALE,
  type EncodedWinTables,
} from "../../../src/game/yacht/oracle/winTableCodec";

export interface WinTableBuildInfo {
  readonly builtAt: string;
  readonly statesComputed: number;
  readonly buildSeconds: number;
}

/** @public Used by tools/generators/build-yacht-win-table.ts (outside knip's workspace). */
export function renderWinTableModule(encoded: EncodedWinTables, info: WinTableBuildInfo): string {
  return `/**
 * GENERATED FILE — do not edit by hand.
 * Produced by tools/generators/build-yacht-win-table.ts (#4126) from the EV
 * oracle table. Re-run it after any change to stateKey.ts's rules or to
 * oracleTable.generated.ts.
 *
 * Format (oracle/winTableCodec.ts), all streams in the EV table's Uint16 coding:
 *   WIN_SD_*: sd of the points still to come under the oracle's policy, keys
 *     with <= ${WIN_SD_MAX_OPEN} open boxes in lateStateKeys order, in 1/${WIN_SD_SCALE} point.
 *   WIN_PMF_REFS_*: per key with <= ${WIN_PMF_MAX_OPEN} open boxes, its distribution's index.
 *   WIN_PMF_*: the distinct distributions, [lo, count, mass...] in 1/${WIN_PMF_SCALE}.
 *
 * Built:            ${info.builtAt}
 * States computed:  ${info.statesComputed}
 * Build time:       ${info.buildSeconds.toFixed(1)}s
 */

export const WIN_SD_COUNT = ${encoded.sdCount};
export const WIN_SD_BASE64 =
  "${encoded.sdBase64}";
export const WIN_PMF_REF_COUNT = ${encoded.refCount};
export const WIN_PMF_REFS_BASE64 =
  "${encoded.refsBase64}";
export const WIN_PMF_LENGTH = ${encoded.pmfLength};
export const WIN_PMF_BASE64 =
  "${encoded.pmfBase64}";
`;
}
