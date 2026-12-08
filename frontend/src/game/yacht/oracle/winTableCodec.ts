/**
 * Encoding of the Yacht win-chance tables (#4126), shared by the offline
 * build (`tools/generators/build-yacht-win-table.ts`, encode) and the
 * runtime (`../winChance.ts`, decode) so the two can't drift.
 *
 * Two tables describe the points a player still scores under the EV
 * oracle's policy, for late keys only (`lateStates.ts`):
 *
 * - **sd**: the standard deviation, for every key with at most
 *   `WIN_SD_MAX_OPEN` open boxes, in `lateStateKeys` order, stored in steps
 *   of 1/`WIN_SD_SCALE` point. With the oracle's mean it gives a normal
 *   approximation of the final score.
 * - **pmf**: the exact distribution for keys with at most `WIN_PMF_MAX_OPEN`
 *   open boxes, where a normal curve fits worst (one or two lumpy boxes
 *   left). Each distinct distribution is stored once, as
 *   `[lowest points, count, mass…]` with masses in 1/`WIN_PMF_SCALE` (they
 *   sum to it exactly); `refs` gives each key's distribution, in
 *   `lateStateKeys` order.
 *
 * All three streams use the EV table's Uint16 coding (`tableCodec.ts`).
 * Keys no game can reach carry the previous key's value (it compresses to
 * almost nothing and is never read).
 */

import { decodeUint16Stream, encodeUint16Stream } from "./tableCodec";
import { lateStateKeys } from "./lateStates";
import { TABLE_SIZE } from "./stateKey";

export const WIN_SD_MAX_OPEN = 5;
export const WIN_PMF_MAX_OPEN = 2;
export const WIN_SD_SCALE = 4;
export const WIN_PMF_SCALE = 1023;

/** No sd stored for this key (more than `WIN_SD_MAX_OPEN` open boxes). */
const NO_SD = 0xffff;

/** A distribution of points still to come: `p[i]` is the chance of `lo + i`. */
export interface PointsPmf {
  readonly lo: number;
  readonly p: Float64Array;
}

export interface WinTableModule {
  readonly WIN_SD_COUNT: number;
  readonly WIN_SD_BASE64: string;
  readonly WIN_PMF_REF_COUNT: number;
  readonly WIN_PMF_REFS_BASE64: string;
  readonly WIN_PMF_LENGTH: number;
  readonly WIN_PMF_BASE64: string;
}

export interface WinTables {
  /** Standard deviation of the points still to come, or undefined past `WIN_SD_MAX_OPEN` open boxes. */
  sd(key: number): number | undefined;
  /** Exact distribution of the points still to come, or undefined past `WIN_PMF_MAX_OPEN` open boxes. */
  pmf(key: number): PointsPmf | undefined;
}

/** Quantise a distribution (index = points) to masses summing to `WIN_PMF_SCALE`. */
export function quantisePmf(pmf: ArrayLike<number>): number[] {
  let lo = 0;
  let cdf = 0;
  let prev = 0;
  const masses: number[] = [];
  for (let x = 0; x < pmf.length; x++) {
    cdf += pmf[x]!;
    const q = Math.min(WIN_PMF_SCALE, Math.round(cdf * WIN_PMF_SCALE));
    if (masses.length === 0 && q === 0) {
      lo = x + 1;
      continue;
    }
    masses.push(q - prev);
    prev = q;
    if (q === WIN_PMF_SCALE) break;
  }
  if (prev !== WIN_PMF_SCALE) {
    throw new Error(`quantisePmf: masses sum to ${prev}, not ${WIN_PMF_SCALE}`);
  }
  return [lo, masses.length, ...masses];
}

export interface EncodedWinTables {
  readonly sdCount: number;
  readonly sdBase64: string;
  readonly refCount: number;
  readonly refsBase64: string;
  readonly pmfLength: number;
  readonly pmfBase64: string;
}

/**
 * Encode the tables (build-time only). `sdOf` and `pmfOf` are asked for
 * every key `isReachable` accepts; the others get the previous value.
 * @internal Exported for tests and offline tooling only; no production caller (knip --production, #3126).
 */
export function encodeWinTables(
  sdOf: (key: number) => number,
  pmfOf: (key: number) => ArrayLike<number>,
  isReachable: (key: number) => boolean
): EncodedWinTables {
  const sdKeys = lateStateKeys(WIN_SD_MAX_OPEN);
  const sd = new Uint16Array(sdKeys.length);
  let prev = 0;
  sdKeys.forEach((key, i) => {
    if (isReachable(key)) {
      prev = Math.round(sdOf(key) * WIN_SD_SCALE);
      if (prev >= NO_SD) throw new Error(`encodeWinTables: sd ${sdOf(key)} too large`);
    }
    sd[i] = prev;
  });

  const pmfKeys = lateStateKeys(WIN_PMF_MAX_OPEN);
  const refs = new Uint16Array(pmfKeys.length);
  const blob: number[] = [];
  const indexOf = new Map<string, number>();
  let prevRef = 0;
  pmfKeys.forEach((key, i) => {
    if (isReachable(key)) {
      const q = quantisePmf(pmfOf(key));
      const id = q.join(",");
      let ref = indexOf.get(id);
      if (ref === undefined) {
        ref = indexOf.size;
        indexOf.set(id, ref);
        for (const v of q) blob.push(v);
      }
      prevRef = ref;
    }
    refs[i] = prevRef;
  });

  return {
    sdCount: sd.length,
    sdBase64: encodeUint16Stream(sd),
    refCount: refs.length,
    refsBase64: encodeUint16Stream(refs),
    pmfLength: blob.length,
    pmfBase64: encodeUint16Stream(blob),
  };
}

/** Decode the generated module's tables. */
export function decodeWinTables(mod: WinTableModule): WinTables {
  const sdKeys = lateStateKeys(WIN_SD_MAX_OPEN);
  if (sdKeys.length !== mod.WIN_SD_COUNT) {
    throw new Error(`decodeWinTables: ${mod.WIN_SD_COUNT} sd values for ${sdKeys.length} keys`);
  }
  const sdStream = decodeUint16Stream(mod.WIN_SD_BASE64, mod.WIN_SD_COUNT);
  const sdByKey = new Uint16Array(TABLE_SIZE).fill(NO_SD);
  sdKeys.forEach((key, i) => (sdByKey[key] = sdStream[i]!));

  const pmfKeys = lateStateKeys(WIN_PMF_MAX_OPEN);
  if (pmfKeys.length !== mod.WIN_PMF_REF_COUNT) {
    throw new Error(
      `decodeWinTables: ${mod.WIN_PMF_REF_COUNT} pmf refs for ${pmfKeys.length} keys`
    );
  }
  const refs = decodeUint16Stream(mod.WIN_PMF_REFS_BASE64, mod.WIN_PMF_REF_COUNT);
  const blob = decodeUint16Stream(mod.WIN_PMF_BASE64, mod.WIN_PMF_LENGTH);
  const pmfs: PointsPmf[] = [];
  for (let at = 0; at < blob.length;) {
    const lo = blob[at]!;
    const count = blob[at + 1]!;
    const p = new Float64Array(count);
    for (let i = 0; i < count; i++) p[i] = blob[at + 2 + i]! / WIN_PMF_SCALE;
    pmfs.push({ lo, p });
    at += 2 + count;
  }
  const pmfByKey = new Map<number, PointsPmf>();
  pmfKeys.forEach((key, i) => {
    const pmf = pmfs[refs[i]!];
    if (!pmf) throw new Error(`decodeWinTables: key ${key} refers to missing pmf ${refs[i]}`);
    pmfByKey.set(key, pmf);
  });

  return {
    sd: (key) => {
      const v = sdByKey[key];
      return v === undefined || v === NO_SD ? undefined : v / WIN_SD_SCALE;
    },
    pmf: (key) => pmfByKey.get(key),
  };
}
