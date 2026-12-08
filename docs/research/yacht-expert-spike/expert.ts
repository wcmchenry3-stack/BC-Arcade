// Spike #4126: win-aware Expert decision functions, parametrised by the
// P(win) model (exact distributions or normal approximation).
import type { GameState } from "../frontend/src/game/yacht/types";
import type { Category } from "../frontend/src/game/yacht/engine";
import { computeHoldLayer } from "../frontend/src/game/yacht/oracle/microDp";
import { MULTISETS5, indexOfDice } from "../frontend/src/game/yacht/oracle/multisetIndex";
import {
  keyFromGameState,
  legalCategoriesFor,
  successorAfterScore,
} from "../frontend/src/game/yacht/oracle/stateKey";
import { keptToMask, scoreCategories, scoreHolds } from "../frontend/src/game/yacht/ai";
import { dist, holdOptions, meanSd, remainingOf, table } from "./core";

/** Exact pmfs for states with r <= rExact, normal approximation (EV table mean + sd) above. */
export function hybridModel(rExact: number): WinModel {
  type Dist = { kind: "pmf"; pmf: Float64Array } | { kind: "n"; mu: number; sd: number };
  const of = (key: number): Dist =>
    remainingOf(key) <= rExact
      ? { kind: "pmf", pmf: dist(key) }
      : { kind: "n", mu: table[key]!, sd: meanSd(key)[1] };
  const step = (z: number) => (z > 0.25 ? 1 : z < -0.25 ? 0 : 0.5);
  return {
    prepare(opp) {
      const base = opp.total_score;
      const o: Dist = opp.game_over
        ? { kind: "pmf", pmf: new Float64Array([1]) }
        : of(keyFromGameState(opp.scores));
      let winAt: (myFinal: number) => number; // P(opp final < myFinal) + .5 P(=)
      if (o.kind === "pmf") {
        const pmf = o.pmf;
        const L = pmf.length;
        const less = new Float64Array(L + 1);
        for (let i = 0; i < L; i++) less[i + 1] = less[i]! + pmf[i]!;
        winAt = (f) => {
          const s = f - base;
          return s < 0 ? 0 : s >= L ? 1 : less[s]! + 0.5 * pmf[s]!;
        };
      } else {
        const { mu, sd } = o;
        winAt = (f) => (sd < 1e-9 ? step(f - base - mu) : Phi((f - base - mu) / sd));
      }
      const cache = new Map<number, number>();
      return (next, myTotal) => {
        const id = next * 4096 + myTotal;
        let w = cache.get(id);
        if (w !== undefined) return w;
        const m = of(next);
        if (m.kind === "pmf") {
          w = 0;
          for (let x = 0; x < m.pmf.length; x++) if (m.pmf[x]! > 0) w += m.pmf[x]! * winAt(myTotal + x);
        } else if (o.kind === "pmf") {
          w = 0;
          for (let y = 0; y < o.pmf.length; y++)
            if (o.pmf[y]! > 0) {
              const z = myTotal + m.mu - base - y;
              w += o.pmf[y]! * (m.sd < 1e-9 ? step(z) : Phi(z / m.sd));
            }
        } else {
          const v = m.sd ** 2 + o.sd ** 2;
          const z = myTotal + m.mu - base - o.mu;
          w = v < 1e-9 ? step(z) : Phi(z / Math.sqrt(v));
        }
        cache.set(id, w);
        return w;
      };
    },
  };
}

export interface WinModel {
  /** Prepare for a turn against this opponent; returns W(nextKey, myTotalAfter). */
  prepare(opp: GameState): (next: number, myTotal: number) => number;
}

function erf(x: number): number {
  // Abramowitz-Stegun 7.1.26
  const s = Math.sign(x);
  x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return s * y;
}
export const Phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

export const exactModel: WinModel = {
  prepare(opp) {
    // opponent final-score pmf
    let pmf: Float64Array;
    let base = opp.total_score;
    if (opp.game_over) pmf = new Float64Array([1]);
    else pmf = dist(keyFromGameState(opp.scores));
    // cdfLess[s] = P(OppFinal < base+s) , for s in 0..len
    const L = pmf.length;
    const less = new Float64Array(L + 1);
    for (let i = 0; i < L; i++) less[i + 1] = less[i]! + pmf[i]!;
    const winAt = (myFinal: number) => {
      const s = myFinal - base;
      if (s < 0) return 0;
      if (s >= L) return 1;
      return less[s]! + 0.5 * pmf[s]!;
    };
    const cache = new Map<number, number>();
    return (next, myTotal) => {
      const id = next * 4096 + myTotal;
      let w = cache.get(id);
      if (w !== undefined) return w;
      const d = dist(next);
      w = 0;
      for (let x = 0; x < d.length; x++) if (d[x]! > 0) w += d[x]! * winAt(myTotal + x);
      cache.set(id, w);
      return w;
    };
  },
};

export function normalModel(sdOf: (key: number) => number = (k) => meanSd(k)[1]): WinModel {
  return {
    prepare(opp) {
      const oppMean = opp.game_over ? opp.total_score : opp.total_score + table[keyFromGameState(opp.scores)]!;
      const oppVar = opp.game_over ? 0 : sdOf(keyFromGameState(opp.scores)) ** 2;
      return (next, myTotal) => {
        const mu = myTotal + table[next]! - oppMean;
        const v = sdOf(next) ** 2 + oppVar;
        if (v < 1e-9) return mu > 0.25 ? 1 : mu < -0.25 ? 0 : 0.5;
        return Phi(mu / Math.sqrt(v));
      };
    },
  };
}

const EPS = 1e-6; // EV tie-break weight (points -> probability units)

interface PLayers {
  bank: Float64Array;
  one: Float64Array;
}

export function makeExpert(model: WinModel, fromRound = 9) {
  let cacheId = "";
  let cached: PLayers | null = null;
  let catVal: ((dice: readonly number[]) => { c: Category; v: number }[]) | null = null;

  function layers(me: GameState, opp: GameState): PLayers {
    const key = keyFromGameState(me.scores);
    const id = `${key}|${me.total_score}|${keyFromGameState(opp.scores)}|${opp.total_score}|${opp.game_over}`;
    if (id === cacheId && cached) return cached;
    const W = model.prepare(opp);
    const values = (dice: readonly number[]) =>
      legalCategoriesFor(key, dice).map((c) => {
        const { scoreDelta, nextKey } = successorAfterScore(key, c, dice);
        return { c, v: W(nextKey, me.total_score + scoreDelta) + EPS * (scoreDelta + table[nextKey]!) };
      });
    const bank = new Float64Array(252);
    for (let m = 0; m < 252; m++) {
      let b = -Infinity;
      for (const o of values(MULTISETS5.values[m]!)) if (o.v > b) b = o.v;
      bank[m] = b;
    }
    cached = { bank, one: computeHoldLayer(bank, holdOptions) };
    catVal = values;
    cacheId = id;
    return cached;
  }

  function hold(me: GameState, opp: GameState): boolean[] {
    if (me.round < fromRound) {
      const holds = scoreHolds(me, 1);
      let bi = -1;
      for (let i = 0; i < holds.length; i++)
        if (!holds[i]!.dominated && (bi < 0 || holds[i]!.value > holds[bi]!.value)) bi = i;
      return keptToMask(me.dice, holds[bi]!.kept);
    }
    const { bank, one } = layers(me, opp);
    const src = me.rolls_used === 2 ? bank : one;
    const di = indexOfDice(me.dice)!;
    let bv = -Infinity,
      bk: readonly number[] = [];
    for (const o of holdOptions[di]!) {
      let v: number;
      if (o.keptSize === 5) v = bank[di]!;
      else {
        v = 0;
        for (const t of o.transitions) v += t.weight * src[t.targetIndex]!;
      }
      if (v > bv + 1e-12) {
        bv = v;
        bk = o.keptValues;
      }
    }
    return keptToMask(me.dice, bk);
  }

  function category(me: GameState, opp: GameState): Category {
    if (me.round < fromRound) {
      const o = scoreCategories(me, 1);
      let bi = 0;
      for (let i = 1; i < o.length; i++) if (o[i]!.value > o[bi]!.value) bi = i;
      return o[bi]!.category;
    }
    layers(me, opp);
    const o = catVal!(me.dice);
    let bi = 0;
    for (let i = 1; i < o.length; i++) if (o[i]!.v > o[bi]!.v) bi = i;
    return o[bi]!.c;
  }
  return { hold, category };
}
