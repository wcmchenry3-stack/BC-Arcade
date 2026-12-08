/**
 * Per-turn decision time of a Yacht difficulty against a Hard opponent
 * (#4126): every hold and the category of one computer turn, tables warm.
 * Development tool, not part of any gate.
 *
 *   npx --prefix frontend tsx frontend/tooling/yacht/benchTurns.ts [games]
 */

import { holdStrategy, scoreStrategy } from "../../src/game/yacht/ai";
import { newGame, roll, score, setRng } from "../../src/game/yacht/engine";
import { getHoldOptions, getOracleTable } from "../../src/game/yacht/oracle/oracle";
import type { AiDifficulty, GameState } from "../../src/game/yacht/types";
import { getWinTables } from "../../src/game/yacht/winChance";
import { deriveSeed, turnDiceTable, turnNoiseStream } from "./streams";

const GAMES = Number(process.argv[2] ?? 40);
const NO_HOLDS = [false, false, false, false, false];

function playTurn(
  s: GameState,
  difficulty: AiDifficulty,
  opponent: GameState,
  seed: number,
  timings: number[][] | null
): GameState {
  const table = turnDiceTable(seed, s.round);
  setRng(turnNoiseStream(seed, s.round));
  const round = s.round;
  s = roll(s, NO_HOLDS, { dice: table[0]! });
  let spent = 0;
  while (s.rolls_used < 3) {
    const t = performance.now();
    const holds = holdStrategy(s, difficulty, opponent);
    spent += performance.now() - t;
    if (holds.every(Boolean)) break;
    s = roll(s, holds, { dice: table[s.rolls_used]! });
  }
  const t = performance.now();
  const category = scoreStrategy(s, difficulty, opponent);
  spent += performance.now() - t;
  timings?.[round]!.push(spent);
  return score(s, category);
}

function bench(difficulty: AiDifficulty): number[][] {
  const timings: number[][] = Array.from({ length: 14 }, () => []);
  for (let g = 0; g < GAMES; g++) {
    let me = newGame();
    let hard = newGame();
    for (let r = 0; r < 13; r++) {
      hard = playTurn(hard, "hard", me, deriveSeed(4126, g, 1), null);
      me = playTurn(me, difficulty, hard, deriveSeed(4126, g, 0), timings);
    }
  }
  return timings;
}

getOracleTable();
getHoldOptions();
let t = performance.now();
getWinTables();
console.log(`win-table decode: ${(performance.now() - t).toFixed(1)} ms`);
t = performance.now();
bench("hard"); // warm-up (JIT)
console.log(`warm-up ${(performance.now() - t).toFixed(0)} ms`);

for (const difficulty of ["hard", "expert"] as const) {
  const timings = bench(difficulty);
  const cells = timings.slice(1).map((xs, i) => {
    const sorted = [...xs].sort((a, b) => a - b);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    return `r${i + 1} ${mean.toFixed(1)}/${sorted[Math.floor(sorted.length * 0.95)]!.toFixed(1)}`;
  });
  const all = timings.flat().sort((a, b) => a - b);
  console.log(`${difficulty} ms per turn (mean/p95): ${cells.join("  ")}`);
  console.log(
    `  all turns: mean ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(2)}, p95 ${all[Math.floor(all.length * 0.95)]!.toFixed(1)}, max ${all[all.length - 1]!.toFixed(1)}`
  );
}
