/**
 * The shipped win-chance tables (#4126): the committed
 * winTable.generated.ts decodes to what the offline builder computes
 * (spot checks re-run the builder's DP on a sample of keys), and its
 * contents are pinned like the EV table's (pinnedEV.test.ts).
 */

import * as mod from "../../../../src/game/yacht/oracle/winTable.generated";
import { decodeUint16Stream } from "../../../../src/game/yacht/oracle/tableCodec";
import { keysWithOpenBoxes } from "../../../../src/game/yacht/oracle/lateStates";
import { getHoldOptions, getOracleTable } from "../../../../src/game/yacht/oracle/oracle";
import {
  WIN_SD_SCALE,
  decodeWinTables,
  quantisePmf,
} from "../../../../src/game/yacht/oracle/winTableCodec";
import { WinStats, isReachableKey } from "../winStats";

const tables = decodeWinTables(mod);
const stats = new WinStats(getOracleTable(), getHoldOptions());

function fnv(values: ArrayLike<number>, hash = 0x811c9dc5): number {
  for (let i = 0; i < values.length; i++) {
    hash = Math.imul(hash ^ (values[i]! & 0xff), 0x01000193);
    hash = Math.imul(hash ^ (values[i]! >>> 8), 0x01000193);
  }
  return hash;
}

/** Every `step`-th reachable key with this many open boxes. */
function sample(open: number, step: number): number[] {
  return keysWithOpenBoxes(open)
    .filter((_, i) => i % step === 0)
    .filter(isReachableKey);
}

describe("winTable.generated.ts matches the builder", () => {
  it("stores the exact distribution of keys with 1-2 open boxes", () => {
    for (const key of [...sample(1, 7), ...sample(2, 61)]) {
      const shipped = tables.pmf(key)!;
      const masses = [...shipped.p].map((p) => Math.round(p * 1023));
      expect([shipped.lo, masses.length, ...masses]).toEqual(quantisePmf(stats.pmf(key)));
    }
  });

  it("stores the sd of keys with 3-5 open boxes to 1/WIN_SD_SCALE point", () => {
    // A 5-open key needs a few hundred successor states: a sparse sample.
    for (const key of [...sample(3, 2003), ...sample(4, 20011), ...sample(5, 40009)]) {
      expect(Math.abs(tables.sd(key)! - stats.sd(key))).toBeLessThanOrEqual(0.5 / WIN_SD_SCALE);
    }
  });

  it("covers every reachable key with up to 5 open boxes and none beyond", () => {
    for (const open of [1, 2, 3, 4, 5]) {
      for (const key of sample(open, 101)) expect(tables.sd(key)).toBeDefined();
    }
    for (const key of sample(6, 1009)) expect(tables.sd(key)).toBeUndefined();
  });
});

describe("winTable.generated.ts contents — pinned checksum", () => {
  // A codec change that alters any value, or a rebuild that should have
  // updated this pin alongside it, fails here.
  it("decodes to the 2026-12-08 build", () => {
    const sd = decodeUint16Stream(mod.WIN_SD_BASE64, mod.WIN_SD_COUNT);
    const refs = decodeUint16Stream(mod.WIN_PMF_REFS_BASE64, mod.WIN_PMF_REF_COUNT);
    const pmf = decodeUint16Stream(mod.WIN_PMF_BASE64, mod.WIN_PMF_LENGTH);
    const hash = fnv(pmf, fnv(refs, fnv(sd)));
    expect([mod.WIN_SD_COUNT, mod.WIN_PMF_REF_COUNT, mod.WIN_PMF_LENGTH]).toEqual([
      220_702, 7_675, 225_133,
    ]);
    expect((hash >>> 0).toString(16)).toBe("2a4b6107");
  });
});
