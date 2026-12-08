/**
 * Yacht win-chance build (#4126): the distribution of a player's points
 * still to come when they play the EV oracle's optimal policy (Hard at
 * temperature 0), per scorecard key.
 *
 * BUILD-ONLY. `tools/generators/build-yacht-win-table.ts` runs it over every
 * late key (at most 5 open boxes) and writes `winTable.generated.ts`. The
 * Expert computer (`src/game/yacht/winChance.ts`) reads that table; it never
 * runs this DP on-device (a round-9 position needs hundreds of states, ~4 ms
 * each here; see docs/games/yacht.md).
 *
 * One turn of the policy, from key k: roll, hold the EV-best dice twice
 * (`computeHoldLayer` over the oracle's own value layers, ties to the first
 * hold as in `ai.ts`), score the EV-best category. That gives a distribution
 * over (next key, points this turn). The future-points distribution of k is
 * the mixture of the next keys' distributions shifted by those points;
 * its mean equals the oracle's value-to-go (checked in winStats.test.ts).
 */

import { computeArr0, computeHoldLayer } from "../../../src/game/yacht/oracle/microDp";
import { MULTISETS5, type HoldOption } from "../../../src/game/yacht/oracle/multisetIndex";
import {
  decodeKey,
  isAllUpperFilled,
  isTerminalKey,
  legalCategoriesFor,
  successorAfterScore,
  UPPER_CAP,
} from "../../../src/game/yacht/oracle/stateKey";

export interface TurnOutcome {
  readonly next: number;
  readonly points: number;
  readonly prob: number;
}

/**
 * True when a game can reach `key`: its capped upper subtotal is a sum the
 * filled upper boxes can make (each scores 0-5 times its face).
 */
export function isReachableKey(key: number): boolean {
  const { mask, upperCapped } = decodeKey(key);
  if (isAllUpperFilled(mask)) return upperCapped === 0;
  let sums = new Set([0]);
  for (let face = 1; face <= 6; face++) {
    if (!(mask & (1 << (face - 1)))) continue;
    const next = new Set<number>();
    for (const s of sums) for (let k = 0; k <= 5; k++) next.add(Math.min(UPPER_CAP, s + k * face));
    sums = next;
  }
  return sums.has(upperCapped);
}

export class WinStats {
  private readonly outcomeCache = new Map<number, readonly TurnOutcome[]>();
  private readonly momentCache = new Map<number, readonly [number, number]>();
  private readonly pmfCache = new Map<number, Float64Array>();

  constructor(
    private readonly evTable: ArrayLike<number>,
    private readonly holdOptions: readonly (readonly HoldOption[])[]
  ) {}

  /**
   * The hold `ai.ts` plays at temperature 0 (`scoreHolds` + `chooseOption`):
   * keeping all five banks now, a hold whose best result can't beat banking
   * is excluded, and ties go to the first option.
   */
  private bestHold(m: number, source: Float64Array, bank: Float64Array): HoldOption {
    const banked = bank[m]!;
    let best: HoldOption | null = null;
    let bestValue = -Infinity;
    for (const option of this.holdOptions[m]!) {
      let v = 0;
      if (option.keptSize === 5) v = banked;
      else {
        let top = -Infinity;
        for (const t of option.transitions) {
          const s = source[t.targetIndex]!;
          v += t.weight * s;
          if (s > top) top = s;
        }
        if (top <= banked) continue;
      }
      if (best === null || v > bestValue) {
        bestValue = v;
        best = option;
      }
    }
    return best!;
  }

  /** One EV-optimal turn from `key`: its (next key, points) outcomes. */
  turnOutcomes(key: number): readonly TurnOutcome[] {
    const cached = this.outcomeCache.get(key);
    if (cached) return cached;
    const table = this.evTable;
    const bank = computeArr0(key, (next) => table[next]!);
    const oneReroll = computeHoldLayer(bank, this.holdOptions);
    const n = MULTISETS5.values.length;
    let p = Float64Array.from(MULTISETS5.prob);
    // Dice the player stopped rolling on (kept all five) before the last roll.
    const stopped = new Float64Array(n);
    // After roll 1 the hold is valued with one reroll still to come, after roll 2 by banking.
    for (const source of [oneReroll, bank]) {
      const q = new Float64Array(n);
      for (let m = 0; m < n; m++) {
        if (p[m]! === 0) continue;
        const hold = this.bestHold(m, source, bank);
        if (hold.keptSize === 5) {
          stopped[m] = stopped[m]! + p[m]!;
          continue;
        }
        for (const t of hold.transitions) q[t.targetIndex] = q[t.targetIndex]! + p[m]! * t.weight;
      }
      p = q;
    }
    for (let m = 0; m < n; m++) p[m] = p[m]! + stopped[m]!;
    const byOutcome = new Map<string, { next: number; points: number; prob: number }>();
    for (let m = 0; m < n; m++) {
      if (p[m]! === 0) continue;
      const dice = MULTISETS5.values[m]!;
      let next = -1;
      let points = 0;
      let bestValue = -Infinity;
      for (const category of legalCategoriesFor(key, dice)) {
        const s = successorAfterScore(key, category, dice);
        const v = s.scoreDelta + table[s.nextKey]!;
        if (v > bestValue) {
          bestValue = v;
          next = s.nextKey;
          points = s.scoreDelta;
        }
      }
      const id = `${next}:${points}`;
      const o = byOutcome.get(id);
      if (o) o.prob += p[m]!;
      else byOutcome.set(id, { next, points, prob: p[m]! });
    }
    const outcomes = [...byOutcome.values()];
    this.outcomeCache.set(key, outcomes);
    return outcomes;
  }

  /** [mean, second moment] of the points still to come from `key`. */
  moments(key: number): readonly [number, number] {
    if (isTerminalKey(key)) return [0, 0];
    const cached = this.momentCache.get(key);
    if (cached) return cached;
    let m1 = 0;
    let m2 = 0;
    for (const o of this.turnOutcomes(key)) {
      const [a, b] = this.moments(o.next);
      m1 += o.prob * (o.points + a);
      m2 += o.prob * (o.points * o.points + 2 * o.points * a + b);
    }
    const result = [m1, m2] as const;
    this.momentCache.set(key, result);
    return result;
  }

  /** Standard deviation of the points still to come from `key`. */
  sd(key: number): number {
    const [m1, m2] = this.moments(key);
    return Math.sqrt(Math.max(0, m2 - m1 * m1));
  }

  /** Exact distribution of the points still to come (index = points). Late keys only: it recurses. */
  pmf(key: number): Float64Array {
    if (isTerminalKey(key)) return new Float64Array([1]);
    const cached = this.pmfCache.get(key);
    if (cached) return cached;
    const outcomes = this.turnOutcomes(key);
    const subs = outcomes.map((o) => this.pmf(o.next));
    let length = 1;
    outcomes.forEach((o, i) => (length = Math.max(length, subs[i]!.length + o.points)));
    const out = new Float64Array(length);
    outcomes.forEach((o, i) => {
      const sub = subs[i]!;
      for (let x = 0; x < sub.length; x++)
        out[x + o.points] = out[x + o.points]! + o.prob * sub[x]!;
    });
    this.pmfCache.set(key, out);
    return out;
  }

  /** Drops the cached turn outcomes (the build frees them once a level is done). */
  forgetOutcomes(): void {
    this.outcomeCache.clear();
  }
}
