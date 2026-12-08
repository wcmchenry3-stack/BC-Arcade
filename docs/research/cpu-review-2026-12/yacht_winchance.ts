// Win-chance study: at the CPU's late-game decisions, compare the EV-optimal
// option with the alternatives by *probability of winning*, estimated with
// Monte Carlo rollouts in which both players then play EV-optimally (common
// random numbers across options). Run on the recorded dev games
// (`live`) or on fresh simulated games (`sim N`).
import { writeFileSync } from "node:fs";
import {
  CATEGORIES,
  newGame,
  roll,
  score,
  type Category,
} from "../../../frontend/src/game/yacht/engine";
import type { GameState } from "../../../frontend/src/game/yacht/types";
import {
  getHoldOptions,
  getOracleTable,
} from "../../../frontend/src/game/yacht/oracle/oracle";
import {
  computeArr0,
  computeHoldLayer,
} from "../../../frontend/src/game/yacht/oracle/microDp";
import { indexOfDice } from "../../../frontend/src/game/yacht/oracle/multisetIndex";
import {
  keyFromGameState,
  legalCategoriesFor,
  successorAfterScore,
} from "../../../frontend/src/game/yacht/oracle/stateKey";
import {
  keptToMask,
  scoreHolds,
  TIERS,
  chooseOption,
} from "../../../frontend/src/game/yacht/ai";
import { parseGames } from "./yacht_regret";

const SCRATCH = process.env.CPU_REVIEW_DATA ?? "."; // where the exported games are, and results go
const table = getOracleTable();
const holdOptions = getHoldOptions();
type Layers = { bank: Float64Array; one: Float64Array };
const cache = new Map<number, Layers>();
function layers(key: number): Layers {
  let l = cache.get(key);
  if (!l) {
    const bank = computeArr0(key, (n) => table[n]!);
    l = { bank, one: computeHoldLayer(bank, holdOptions) };
    cache.set(key, l);
  }
  return l;
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rng = () => number;
const die = (r: Rng) => 1 + Math.floor(r() * 6);
const ALL5 = [true, true, true, true, true];
const NONE = [false, false, false, false, false];

function rollWith(s: GameState, held: boolean[], r: Rng): GameState {
  const dice = [0, 1, 2, 3, 4].map((i) =>
    s.rolls_used > 0 && held[i] ? s.dice[i]! : die(r),
  );
  return roll(s, s.rolls_used === 0 ? NONE : held, { dice });
}

/** EV-optimal hold values for the state's current dice (rolls_used 1 or 2). */
function holdValues(s: GameState) {
  const key = keyFromGameState(s.scores);
  const { bank, one } = layers(key);
  const src = s.rolls_used === 2 ? bank : one;
  const di = indexOfDice(s.dice)!;
  return holdOptions[di]!.map((o) => {
    if (o.keptSize === 5) return { kept: o.keptValues, value: bank[di]! };
    let v = 0;
    for (const t of o.transitions) v += t.weight * src[t.targetIndex]!;
    return { kept: o.keptValues, value: v };
  });
}
function bestCategory(s: GameState): Category {
  const key = keyFromGameState(s.scores);
  let best: Category | null = null,
    bv = -Infinity;
  for (const c of legalCategoriesFor(key, s.dice)) {
    const { scoreDelta, nextKey } = successorAfterScore(key, c, s.dice);
    const v = scoreDelta + table[nextKey]!;
    if (v > bv) {
      bv = v;
      best = c;
    }
  }
  return best!;
}
/** Finish the current turn EV-optimally from any point (rolls_used 0..3). */
function finishTurn(s: GameState, r: Rng): GameState {
  if (s.rolls_used === 0) s = rollWith(s, NONE, r);
  while (s.rolls_used < 3) {
    const hv = holdValues(s);
    let bi = 0;
    for (let i = 1; i < hv.length; i++)
      if (hv[i]!.value > hv[bi]!.value) bi = i;
    if (hv[bi]!.kept.length === 5) break;
    s = rollWith(s, keptToMask(s.dice, hv[bi]!.kept), r);
  }
  return score(s, bestCategory(s));
}
/** Play out the game; `next` is the seat to move. Returns 1 CPU win, .5 tie, 0 loss. */
function finishGame(h: GameState, c: GameState, next: 0 | 1, r: Rng): number {
  while (!(h.game_over && c.game_over)) {
    if (next === 0) {
      if (!h.game_over) h = finishTurn(h, r);
      next = 1;
    } else {
      if (!c.game_over) c = finishTurn(c, r);
      next = 0;
    }
  }
  return c.total_score > h.total_score
    ? 1
    : c.total_score === h.total_score
      ? 0.5
      : 0;
}

interface Option {
  label: string;
  ev: number;
  apply: (s: GameState, r: Rng) => GameState;
}
export interface WinRow {
  src: string;
  game: number;
  round: number;
  type: "hold" | "category";
  rollNo: number;
  dice: string;
  cpuTotal: number;
  humTotal: number;
  evBest: string;
  pBest: number;
  pAlt: string;
  pMax: number;
  dEv: number;
  dP: number;
  se: number;
}

function evaluate(
  h: GameState,
  c: GameState,
  opts: Option[],
  N: number,
  seed: number,
) {
  const res = opts.map(() => new Float64Array(N));
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < opts.length; k++) {
      const r = mulberry32(seed * 100003 + i);
      const c1 = opts[k]!.apply(c, r);
      res[k]![i] = finishGame(h, c1, 0, r);
    }
  }
  const p = res.map((a) => a.reduce((x, y) => x + y, 0) / N);
  let bi = 0;
  for (let k = 1; k < p.length; k++) if (p[k]! > p[bi]!) bi = k;
  // paired SE of (best-by-P minus EV-best[0])
  const d = res[bi]!.map((v, i) => v - res[0]![i]!);
  const md = d.reduce((x, y) => x + y, 0) / N;
  const se = Math.sqrt(d.reduce((x, y) => x + (y - md) ** 2, 0) / (N - 1) / N);
  return { p, bi, se };
}

function categoryOptions(s: GameState, K: number, window: number): Option[] {
  const key = keyFromGameState(s.scores);
  const opts = legalCategoriesFor(key, s.dice)
    .map((c) => {
      const { scoreDelta, nextKey } = successorAfterScore(key, c, s.dice);
      return {
        label: c,
        ev: scoreDelta + table[nextKey]!,
        apply: (st: GameState) => score(st, c),
      };
    })
    .sort((a, b) => b.ev - a.ev);
  return opts.filter((o) => opts[0]!.ev - o.ev <= window).slice(0, K);
}
function holdOptionsFor(s: GameState, K: number, window: number): Option[] {
  const hv = holdValues(s).sort((a, b) => b.value - a.value);
  return hv
    .filter((o) => hv[0]!.value - o.value <= window)
    .slice(0, K)
    .map((o) => ({
      label: o.kept.length === 5 ? "stop" : o.kept.join("") || "none",
      ev: o.value,
      apply: (st: GameState, r: Rng) => {
        if (o.kept.length === 5) return score(st, bestCategory(st));
        return finishTurn(rollWith(st, keptToMask(st.dice, o.kept), r), r);
      },
    }));
}

const N = Number(process.env.N ?? 400);
const K = 5,
  WINDOW = 25;
const rows: WinRow[] = [];
function consider(
  src: string,
  game: number,
  h: GameState,
  c: GameState,
  type: "hold" | "category",
  rollNo: number,
  seed: number,
) {
  const opts =
    type === "category"
      ? categoryOptions(c, K, WINDOW)
      : holdOptionsFor(c, K, WINDOW);
  if (opts.length < 2) return;
  const { p, bi, se } = evaluate(h, c, opts, N, seed);
  rows.push({
    src,
    game,
    round: c.round,
    type,
    rollNo,
    dice: c.dice.join(""),
    cpuTotal: c.total_score,
    humTotal: h.total_score,
    evBest: opts[0]!.label,
    pBest: p[0]!,
    pAlt: opts[bi]!.label,
    pMax: p[bi]!,
    dEv: opts[0]!.ev - opts[bi]!.ev,
    dP: p[bi]! - p[0]!,
    se,
  });
}

const mode = process.argv[2] ?? "live";
const FROM_ROUND = Number(process.env.FROM ?? 9);
const HOLD_FROM = Number(process.env.HOLD_FROM ?? 11);
const t0 = Date.now();
if (mode === "live") {
  const maskToHeld = (m: number) =>
    [0, 1, 2, 3, 4].map((i) => ((m >> i) & 1) === 1);
  for (const g of parseGames()) {
    if (g.n === 22) continue; // resumed mid-game, earlier turns missing
    let h = newGame(),
      c = newGame();
    for (const t of g.turns) {
      if (t.seat === 0) {
        h = score(
          roll(h, NONE, { dice: t.rolls[t.rolls.length - 1]!.dice }),
          CATEGORIES[t.cat]!,
        );
        continue;
      }
      let s = c;
      for (let k = 0; k < t.rolls.length; k++) {
        if (k > 0 && t.round >= HOLD_FROM)
          consider("live", g.n, h, s, "hold", k, g.n * 1000 + t.round * 10 + k);
        s = roll(s, k === 0 ? NONE : maskToHeld(t.rolls[k]!.mask), {
          dice: t.rolls[k]!.dice,
        });
      }
      if (t.rolls.length < 3 && t.round >= HOLD_FROM)
        consider(
          "live",
          g.n,
          h,
          s,
          "hold",
          t.rolls.length,
          g.n * 1000 + t.round * 10 + 9,
        );
      if (t.round >= FROM_ROUND)
        consider(
          "live",
          g.n,
          h,
          s,
          "category",
          t.rolls.length,
          g.n * 1000 + t.round * 10,
        );
      c = score(s, CATEGORIES[t.cat]!);
    }
    process.stderr.write(`g${g.n} ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
  }
} else {
  // Fresh games: human seat = Hard AI, CPU seat = Hard AI, evaluate CPU's late decisions.
  const games = Number(process.argv[3] ?? 100);
  const hard = TIERS.hard;
  const hardTurn = (
    s: GameState,
    r: Rng,
    onDecision?: (s: GameState, type: "hold" | "category", k: number) => void,
  ) => {
    s = rollWith(s, NONE, r);
    while (s.rolls_used < 3) {
      onDecision?.(s, "hold", s.rolls_used);
      const holds = scoreHolds(s, hard.foresight);
      const pick = chooseOption(
        holds.map((x) => x.value),
        hard,
        (i) => holds[i]!.dominated,
        r,
      );
      if (holds[pick]!.kept.length === 5) break;
      s = rollWith(s, keptToMask(s.dice, holds[pick]!.kept), r);
    }
    onDecision?.(s, "category", s.rolls_used);
    const key = keyFromGameState(s.scores);
    const cats = legalCategoriesFor(key, s.dice);
    const vals = cats.map((cc) => {
      const { scoreDelta, nextKey } = successorAfterScore(key, cc, s.dice);
      return scoreDelta + table[nextKey]!;
    });
    return score(s, cats[chooseOption(vals, hard, () => false, r)]!);
  };
  for (let g = 1; g <= games; g++) {
    const r = mulberry32(777 + g);
    let h = newGame(),
      c = newGame();
    while (!c.game_over) {
      h = hardTurn(h, r);
      const hh = h;
      c = hardTurn(c, r, (s, type, k) => {
        if (
          (type === "hold" && s.round >= HOLD_FROM) ||
          (type === "category" && s.round >= FROM_ROUND)
        )
          consider("sim", g, hh, s, type, k, g * 1000 + s.round * 10 + k);
      });
    }
    if (g % 10 === 0)
      process.stderr.write(
        `sim g${g} ${((Date.now() - t0) / 1000).toFixed(0)}s\n`,
      );
  }
}
writeFileSync(`${SCRATCH}/yacht_winchance_${mode}.json`, JSON.stringify(rows));
const sig = rows.filter((x) => x.dP > 2 * x.se && x.dP > 0.01);
const games = new Set(rows.map((x) => x.game)).size;
console.log(
  `${mode}: decisions=${rows.length} games=${games} EV-best is also P-best: ${rows.filter((x) => x.dP <= 0).length}; significant switches=${sig.length}; sum dP (significant)=${sig.reduce((a, x) => a + x.dP, 0).toFixed(3)} => +${((100 * sig.reduce((a, x) => a + x.dP, 0)) / games).toFixed(2)} pp win chance per game (first-order)`,
);
for (const x of sig.sort((a, b) => b.dP - a.dP).slice(0, 25))
  console.log(
    JSON.stringify({
      ...x,
      pBest: +x.pBest.toFixed(3),
      pMax: +x.pMax.toFixed(3),
      dP: +x.dP.toFixed(3),
      se: +x.se.toFixed(3),
      dEv: +x.dEv.toFixed(2),
    }),
  );
console.log(`time ${((Date.now() - t0) / 1000).toFixed(0)}s`);
