// Decision latency: Hard vs hybrid Expert, per turn (all decisions of one turn), tables warm.
import { holdStrategy, scoreStrategy } from "../frontend/src/game/yacht/ai";
import { newGame, roll, score, setRng } from "../frontend/src/game/yacht/engine";
import type { GameState } from "../frontend/src/game/yacht/types";
import { deriveSeed, turnDiceTable, turnNoiseStream } from "../frontend/tooling/yacht/streams";
import { hybridModel, makeExpert } from "./expert";

const R = Number(process.argv[2] ?? 2);
const GAMES = Number(process.argv[3] ?? 30);
const NO = [false, false, false, false, false];
type Pol = { hold(me: GameState, opp: GameState): boolean[]; category(me: GameState, opp: GameState): string };
const hard: Pol = { hold: (s) => holdStrategy(s, "hard"), category: (s) => scoreStrategy(s, "hard") };

function play(p: Pol, timed: boolean, perRound: number[][]) {
  for (let g = 0; g < GAMES; g++) {
    let a = newGame(),
      b = newGame();
    for (let rd = 1; rd <= 13; rd++) {
      for (const who of [0, 1]) {
        const seed = deriveSeed(5, g, who);
        let s = who === 0 ? a : b;
        const opp = who === 0 ? b : a;
        const tbl = turnDiceTable(seed, rd);
        setRng(turnNoiseStream(seed, rd));
        s = roll(s, NO, { dice: tbl[0]! });
        let spent = 0;
        while (s.rolls_used < 3) {
          const t = performance.now();
          const h = p.hold(s, opp);
          spent += performance.now() - t;
          if (h.every((x) => x)) break;
          s = roll(s, h, { dice: tbl[s.rolls_used]! });
        }
        const t = performance.now();
        const c = p.category(s, opp);
        spent += performance.now() - t;
        if (timed) perRound[rd]!.push(spent);
        s = score(s, c as never);
        if (who === 0) a = s;
        else b = s;
      }
    }
  }
}
function report(name: string, p: Pol) {
  const per: number[][] = Array.from({ length: 14 }, () => []);
  play(p, false, per); // warm (fills the spike's memo tables, standing in for shipped tables)
  play(p, true, per);
  const line = per
    .slice(1)
    .map((xs, i) => {
      xs.sort((x, y) => x - y);
      const mean = xs.reduce((x, y) => x + y, 0) / xs.length;
      return `r${i + 1} ${mean.toFixed(1)}/${xs[Math.floor(xs.length * 0.95)]!.toFixed(1)}`;
    })
    .join("  ");
  const all = per.flat().sort((x, y) => x - y);
  console.log(`${name} ms per turn (mean/p95): ${line}\n  overall max ${all[all.length - 1]!.toFixed(1)} p95 ${all[Math.floor(all.length * 0.95)]!.toFixed(1)}`);
}
report("hard", hard);
report(`expert(hyb${R})`, makeExpert(hybridModel(R)));
