/**
 * winStats.ts (#4126): the future-points distribution under the EV oracle's
 * policy, on hand-checkable endgames and against the oracle's own values.
 */

import { getHoldOptions, getOracleTable } from "../../../../src/game/yacht/oracle/oracle";
import {
  encodeKey,
  NON_YACHT_CATEGORIES,
  YACHT_FILLED_0,
  YACHT_FILLED_50,
  YACHT_OPEN,
} from "../../../../src/game/yacht/oracle/stateKey";
import { keysWithOpenBoxes } from "../../../../src/game/yacht/oracle/lateStates";
import { WinStats, isReachableKey } from "../winStats";

const ALL = (1 << NON_YACHT_CATEGORIES.length) - 1;
const bit = (c: string) => 1 << NON_YACHT_CATEGORIES.indexOf(c as never);
const stats = new WinStats(getOracleTable(), getHoldOptions());

function binomial(n: number, p: number): number[] {
  const out: number[] = [];
  let c = 1;
  for (let k = 0; k <= n; k++) {
    out.push(c * p ** k * (1 - p) ** (n - k));
    c = (c * (n - k)) / (k + 1);
  }
  return out;
}

describe("WinStats — closed-form endgames", () => {
  it("only Ones open: the count of ones is Binomial(5, 1 - (5/6)^3)", () => {
    // Optimal play rerolls every non-one; each die gets three tries.
    const key = encodeKey(ALL & ~bit("ones"), YACHT_FILLED_0, 0);
    const p = 1 - (5 / 6) ** 3;
    const pmf = stats.pmf(key);
    binomial(5, p).forEach((q, k) => expect(pmf[k]).toBeCloseTo(q, 12));
    expect(stats.sd(key)).toBeCloseTo(Math.sqrt(5 * p * (1 - p)), 10);
  });

  it("only Yacht open: 50 with the chance of rolling a yacht in three rolls, else 0", () => {
    const key = encodeKey(ALL, YACHT_OPEN, 0);
    const pmf = stats.pmf(key);
    expect(pmf.length).toBe(51);
    expect(pmf[0]! + pmf[50]!).toBeCloseTo(1, 12);
    // Published: P(yacht within three rolls, keeping the most common face) ≈ 0.04603.
    expect(pmf[50]).toBeCloseTo(0.046029, 5);
  });
});

describe("WinStats — consistency with the EV oracle", () => {
  const table = getOracleTable();
  const sample = [
    ...keysWithOpenBoxes(2).filter(isReachableKey).slice(0, 40),
    ...keysWithOpenBoxes(3)
      .filter(isReachableKey)
      .filter((_, i) => i % 997 === 0),
  ];

  it("each distribution sums to 1 and its mean is the oracle's value to go", () => {
    for (const key of sample) {
      const pmf = stats.pmf(key);
      let total = 0;
      let mean = 0;
      pmf.forEach((p, x) => {
        total += p;
        mean += p * x;
      });
      expect(total).toBeCloseTo(1, 9);
      // The table is rounded to 0.01 point; the policy matches the oracle's.
      expect(Math.abs(mean - table[key]!)).toBeLessThan(0.02);
      expect(stats.moments(key)[0]).toBeCloseTo(mean, 9);
    }
  });

  it("the sd from the moment recursion matches the exact distribution's", () => {
    for (const key of sample) {
      const pmf = stats.pmf(key);
      const [m1] = stats.moments(key);
      let v = 0;
      pmf.forEach((p, x) => (v += p * (x - m1) ** 2));
      expect(stats.sd(key)).toBeCloseTo(Math.sqrt(v), 6);
    }
  });
});

describe("isReachableKey", () => {
  it("accepts upper subtotals the filled boxes can make and rejects the rest", () => {
    // Only Sixes filled: 0, 6, …, 30.
    const sixesOnly = bit("sixes");
    expect(isReachableKey(encodeKey(sixesOnly, YACHT_OPEN, 18))).toBe(true);
    expect(isReachableKey(encodeKey(sixesOnly, YACHT_OPEN, 17))).toBe(false);
    // All upper filled: the key always normalises the subtotal to 0.
    expect(isReachableKey(encodeKey(0b111111, YACHT_FILLED_50, 0))).toBe(true);
    expect(isReachableKey(encodeKey(0b111111, YACHT_FILLED_50, 5))).toBe(false);
  });
});
