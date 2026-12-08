// Spike #4126 sim: paired blocks like tooling/yacht/harness.ts, but policies see the opponent.
// usage: tsx sim.ts <A> <B> <blockFrom> <blockTo> [seed]
import { holdStrategy, scoreStrategy, scoreHolds, scoreCategories, keptToMask } from "../frontend/src/game/yacht/ai";
import { getRng, newGame, roll, score, setRng, type Category } from "../frontend/src/game/yacht/engine";
import type { GameState } from "../frontend/src/game/yacht/types";
import { deriveSeed, turnDiceTable, turnNoiseStream } from "../frontend/tooling/yacht/streams";
import { exactModel, hybridModel, makeExpert, normalModel } from "./expert";
import { distCacheSize, outcomeCacheSize } from "./core";

interface Pol {
  hold(me: GameState, opp: GameState): boolean[];
  category(me: GameState, opp: GameState): Category;
}
const hard: Pol = { hold: (s) => holdStrategy(s, "hard"), category: (s) => scoreStrategy(s, "hard") };
const ev0: Pol = {
  hold: (s) => {
    const h = scoreHolds(s, 1);
    let bi = -1;
    for (let i = 0; i < h.length; i++) if (!h[i]!.dominated && (bi < 0 || h[i]!.value > h[bi]!.value)) bi = i;
    return keptToMask(s.dice, h[bi]!.kept);
  },
  category: (s) => {
    const o = scoreCategories(s, 1);
    let bi = 0;
    for (let i = 1; i < o.length; i++) if (o[i]!.value > o[bi]!.value) bi = i;
    return o[bi]!.category;
  },
};
const fromRound = Number(process.env.FROM ?? 9);
const policies: Record<string, () => Pol> = {
  hard: () => hard,
  ev0: () => ev0,
  exact: () => makeExpert(exactModel, fromRound),
  normal: () => makeExpert(normalModel(), fromRound),
  hyb1: () => makeExpert(hybridModel(1), fromRound),
  hyb2: () => makeExpert(hybridModel(2), fromRound),
  hyb3: () => makeExpert(hybridModel(3), fromRound),
};
const extra = (globalThis as unknown as { EXTRA?: Record<string, () => Pol> }).EXTRA;
if (extra) Object.assign(policies, extra);

const NO = [false, false, false, false, false];
function turn(s: GameState, pol: Pol, seed: number, opp: GameState): GameState {
  const tbl = turnDiceTable(seed, s.round);
  setRng(turnNoiseStream(seed, s.round));
  s = roll(s, NO, { dice: tbl[0]! });
  while (s.rolls_used < 3) {
    const h = pol.hold(s, opp);
    if (h.every((x) => x)) break;
    s = roll(s, h, { dice: tbl[s.rolls_used]! });
  }
  return score(s, pol.category(s, opp));
}
function game(p0: Pol, s0: number, p1: Pol, s1: number): [number, number] {
  const prev = getRng();
  let a = newGame(),
    b = newGame();
  for (let r = 0; r < 13; r++) {
    a = turn(a, p0, s0, b);
    b = turn(b, p1, s1, a);
  }
  setRng(prev);
  return [a.total_score, b.total_score];
}

export function runBlocks(A: Pol, B: Pol, from: number, to: number, seed: number) {
  const out: { block: number; wins: number[]; scoresA: number[]; scoresB: number[] }[] = [];
  for (let blk = from; blk < to; blk++) {
    const x = deriveSeed(seed, blk, 0),
      y = deriveSeed(seed, blk, 1);
    const wins: number[] = [],
      sa: number[] = [],
      sb: number[] = [];
    for (const [aFirst, aX] of [
      [true, true],
      [true, false],
      [false, true],
      [false, false],
    ] as const) {
      const aSeed = aX ? x : y,
        bSeed = aX ? y : x;
      let as: number, bs: number;
      if (aFirst) [as, bs] = game(A, aSeed, B, bSeed);
      else [bs, as] = game(B, bSeed, A, aSeed);
      wins.push(as > bs ? 1 : as === bs ? 0.5 : 0);
      sa.push(as);
      sb.push(bs);
    }
    out.push({ block: blk, wins, scoresA: sa, scoresB: sb });
  }
  return out;
}

if (process.argv[1]?.endsWith("sim.ts")) {
  const [A, B, f, t, sd] = process.argv.slice(2);
  const t0 = Date.now();
  const res = runBlocks(policies[A!]!(), policies[B!]!(), Number(f), Number(t), Number(sd ?? 4126));
  const w = res.flatMap((r) => r.wins);
  console.error(`${A} vs ${B} blocks ${f}-${t}: win ${(w.reduce((a, b) => a + b, 0) / w.length).toFixed(4)} in ${((Date.now() - t0) / 1000).toFixed(0)}s cache=${distCacheSize()} outc=${outcomeCacheSize()}`);
  console.log(JSON.stringify(res));
}
