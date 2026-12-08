// Spike #4126: distributions of future score under EV-optimal play.
import { getHoldOptions, getOracleTable } from "../frontend/src/game/yacht/oracle/oracle";
import { computeArr0, computeHoldLayer } from "../frontend/src/game/yacht/oracle/microDp";
import { MULTISETS5 } from "../frontend/src/game/yacht/oracle/multisetIndex";
import {
  decodeKey,
  isTerminalKey,
  legalCategoriesFor,
  successorAfterScore,
  YACHT_OPEN,
} from "../frontend/src/game/yacht/oracle/stateKey";

export const table = getOracleTable();
export const holdOptions = getHoldOptions();
const N = 252;

export function remainingOf(key: number): number {
  const { mask, yachtStatus } = decodeKey(key);
  let c = 0;
  for (let i = 0; i < 12; i++) if (!(mask & (1 << i))) c++;
  return c + (yachtStatus === YACHT_OPEN ? 1 : 0);
}

function bestHoldIdx(m: number, src: Float64Array): number {
  const opts = holdOptions[m]!;
  let bi = 0,
    bv = -Infinity;
  for (let i = 0; i < opts.length; i++) {
    let ev = 0;
    for (const t of opts[i]!.transitions) ev += t.weight * src[t.targetIndex]!;
    if (ev > bv + 1e-12) {
      bv = ev;
      bi = i;
    }
  }
  return bi;
}

export interface Outcome {
  next: number;
  delta: number;
  prob: number;
}
/** One turn of EV-optimal play from `key`: distribution over (nextKey, delta). */
export function turnOutcomes(key: number): Outcome[] {
  const arr0 = computeArr0(key, (n) => table[n]!);
  const arr1 = computeHoldLayer(arr0, holdOptions);
  let p = Float64Array.from(MULTISETS5.prob);
  for (const src of [arr1, arr0]) {
    const q = new Float64Array(N);
    for (let m = 0; m < N; m++) {
      if (p[m]! <= 0) continue;
      for (const t of holdOptions[m]![bestHoldIdx(m, src)]!.transitions)
        q[t.targetIndex] += p[m]! * t.weight;
    }
    p = q;
  }
  const agg = new Map<string, Outcome>();
  for (let m = 0; m < N; m++) {
    if (p[m]! <= 0) continue;
    const dice = MULTISETS5.values[m]!;
    let best: { nextKey: number; scoreDelta: number } | null = null,
      bv = -Infinity;
    for (const c of legalCategoriesFor(key, dice)) {
      const s = successorAfterScore(key, c, dice);
      const v = s.scoreDelta + table[s.nextKey]!;
      if (v > bv) {
        bv = v;
        best = s;
      }
    }
    const id = `${best!.nextKey}:${best!.scoreDelta}`;
    const o = agg.get(id);
    if (o) o.prob += p[m]!;
    else agg.set(id, { next: best!.nextKey, delta: best!.scoreDelta, prob: p[m]! });
  }
  return [...agg.values()];
}

const outcomeCache = new Map<number, Outcome[]>();
export function outcomes(key: number): Outcome[] {
  let o = outcomeCache.get(key);
  if (!o) {
    o = turnOutcomes(key);
    outcomeCache.set(key, o);
  }
  return o;
}

/** Exact distribution of future points from key (index = points). */
const distCache = new Map<number, Float64Array>();
export function dist(key: number): Float64Array {
  if (isTerminalKey(key)) return new Float64Array([1]);
  let d = distCache.get(key);
  if (d) return d;
  const outs = outcomes(key);
  let len = 1;
  const subs = outs.map((o) => {
    const s = dist(o.next);
    len = Math.max(len, s.length + o.delta);
    return s;
  });
  d = new Float64Array(len);
  outs.forEach((o, i) => {
    const s = subs[i]!;
    for (let j = 0; j < s.length; j++) d![j + o.delta] += o.prob * s[j]!;
  });
  distCache.set(key, d);
  return d;
}
export function distCacheSize() {
  return distCache.size;
}
export function outcomeCacheSize() {
  return outcomeCache.size;
}

/** mean & second moment of future points (memoised moment recursion) */
const momCache = new Map<number, [number, number]>();
export function moments(key: number): [number, number] {
  if (isTerminalKey(key)) return [0, 0];
  let r = momCache.get(key);
  if (r) return r;
  let m1 = 0,
    m2 = 0;
  for (const o of outcomes(key)) {
    const [a, b] = moments(o.next);
    m1 += o.prob * (o.delta + a);
    m2 += o.prob * (o.delta * o.delta + 2 * o.delta * a + b);
  }
  r = [m1, m2];
  momCache.set(key, r);
  return r;
}
export function meanSd(key: number): [number, number] {
  const [a, b] = moments(key);
  return [a, Math.sqrt(Math.max(0, b - a * a))];
}
