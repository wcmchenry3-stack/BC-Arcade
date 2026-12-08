/**
 * Win chance for the Expert computer (#4126).
 *
 * Expert values a late move by the chance it goes on to win, not by its
 * expected points. After this turn both players are assumed to play the EV
 * oracle's policy (Hard at temperature 0), and their points still to come
 * are independent, so for a move that banks `points` and leaves key `next`:
 *
 *     P(win) = P(myTotal + points + X(next) > oppTotal + Y(oppKey))
 *
 * with a tie counting half. X and Y come from the win-chance tables
 * (`oracle/winTable.generated.ts`): the exact distribution with one or two
 * boxes open, otherwise a normal curve with the oracle's mean and the
 * table's standard deviation. The exact case matches Monte-Carlo rollouts
 * within noise; the normal case can be off by 4–10 percentage points in
 * rounds 9–10, because the real distributions are lumpy (docs/games/yacht.md).
 *
 * The tables are `require()`d lazily, like the EV table (`oracle/oracle.ts`):
 * nothing is decoded until an Expert game needs them.
 */

import type { GameState } from "./types";
import { getOracleTable } from "./oracle/oracle";
import { isTerminalKey, keyFromGameState } from "./oracle/stateKey";
import { openBoxes } from "./oracle/lateStates";
import {
  WIN_SD_MAX_OPEN,
  decodeWinTables,
  type PointsPmf,
  type WinTableModule,
  type WinTables,
} from "./oracle/winTableCodec";

let tables: WinTables | null = null;
/** Set once a decode has failed: Expert then plays as Hard at T = 0 instead of retrying every turn. */
let decodeFailed = false;

/** The decoded win-chance tables, decoding them on first call. */
export function getWinTables(): WinTables {
  if (!tables) {
    if (decodeFailed) throw new Error("win-chance tables failed to decode");
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy require: defer decode until an Expert game needs it (see oracle.ts)
      const mod = require("./oracle/winTable.generated") as WinTableModule;
      tables = decodeWinTables(mod);
    } catch (e) {
      decodeFailed = true;
      throw e;
    }
  }
  return tables;
}

/** Decode the tables ahead of an Expert game's first late turn (a macrotask later). */
export function preloadWinTables(): Promise<void> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        getWinTables();
        resolve();
      } catch (e) {
        reject(e);
      }
    }, 0);
  });
}

type Future =
  | { readonly kind: "pmf"; readonly pmf: PointsPmf }
  | { readonly kind: "normal"; readonly mean: number; readonly sd: number };

const GAME_OVER: Future = { kind: "pmf", pmf: { lo: 0, p: new Float64Array([1]) } };

/** The points still to come from `key`, or null past the tables' range. */
function futureOf(key: number, t: WinTables): Future | null {
  if (isTerminalKey(key)) return GAME_OVER;
  const pmf = t.pmf(key);
  if (pmf) return { kind: "pmf", pmf };
  const sd = t.sd(key);
  if (sd === undefined) return null;
  return { kind: "normal", mean: getOracleTable()[key]!, sd };
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/**
 * P(a normal with this mean and sd is > 0), scores being whole points: a
 * zero sd (nothing left to roll) is a certain win, loss or tie.
 */
function normalAbove(mean: number, sd: number): number {
  if (sd < 1e-9) return mean > 0.25 ? 1 : mean < -0.25 ? 0 : 0.5;
  return normalCdf(mean / sd);
}

/**
 * True when Expert can value this turn by win chance: there is an opponent
 * and both scorecards are inside the tables' range.
 */
export function winChanceCovers(me: GameState, opponent: GameState): boolean {
  if (decodeFailed) return false;
  if (opponent.game_over) return openBoxes(keyFromGameState(me.scores)) <= WIN_SD_MAX_OPEN;
  return (
    openBoxes(keyFromGameState(me.scores)) <= WIN_SD_MAX_OPEN &&
    openBoxes(keyFromGameState(opponent.scores)) <= WIN_SD_MAX_OPEN
  );
}

/**
 * The win-chance function for a turn against `opponent`:
 * `(next, myTotal) => P(win)` for a move that leaves key `next` with
 * `myTotal` banked. Call only when `winChanceCovers` holds (`next` then has
 * fewer open boxes than the current key). Memoised per call.
 */
export function winChanceAgainst(opponent: GameState): (next: number, myTotal: number) => number {
  const t = getWinTables();
  const base = opponent.total_score;
  const opp = opponent.game_over ? GAME_OVER : futureOf(keyFromGameState(opponent.scores), t);
  if (!opp) throw new Error("winChanceAgainst: opponent outside the win-chance tables");

  // P(opponent's final < f) + ½ P(=), for my final total f.
  let winAt: (f: number) => number;
  if (opp.kind === "pmf") {
    const { lo, p } = opp.pmf;
    const below = new Float64Array(p.length + 1);
    for (let i = 0; i < p.length; i++) below[i + 1] = below[i]! + p[i]!;
    winAt = (f) => {
      const i = f - base - lo;
      if (i < 0) return 0;
      if (i >= p.length) return 1;
      return below[i]! + 0.5 * p[i]!;
    };
  } else {
    const { mean, sd } = opp;
    winAt = (f) => normalAbove(f - base - mean, sd);
  }

  const memo = new Map<number, number>();
  return (next, myTotal) => {
    // Totals stay below 2,048 (the board's ceiling is 1,575).
    const id = next * 2048 + myTotal;
    const hit = memo.get(id);
    if (hit !== undefined) return hit;
    const mine = futureOf(next, t);
    if (!mine) throw new Error("winChanceAgainst: move outside the win-chance tables");
    let w = 0;
    if (mine.kind === "pmf") {
      const { lo, p } = mine.pmf;
      for (let i = 0; i < p.length; i++) if (p[i]! > 0) w += p[i]! * winAt(myTotal + lo + i);
    } else if (opp.kind === "pmf") {
      const { lo, p } = opp.pmf;
      for (let i = 0; i < p.length; i++) {
        if (p[i]! > 0) w += p[i]! * normalAbove(myTotal + mine.mean - base - lo - i, mine.sd);
      }
    } else {
      w = normalAbove(myTotal + mine.mean - base - opp.mean, Math.hypot(mine.sd, opp.sd));
    }
    memo.set(id, w);
    return w;
  };
}
