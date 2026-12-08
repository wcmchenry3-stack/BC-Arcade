// Accuracy of P(win) models on sampled late positions (Hard vs Hard games):
// for each CPU category decision from round 9 on, P(win) of every legal option under
// the exact model, the normal model, and Monte-Carlo rollouts (both players EV-optimal).
import { newGame, roll, score, setRng } from "../frontend/src/game/yacht/engine";
import type { GameState } from "../frontend/src/game/yacht/types";
import { holdStrategy, scoreStrategy, scoreHolds, scoreCategories, keptToMask } from "../frontend/src/game/yacht/ai";
import { keyFromGameState, legalCategoriesFor, successorAfterScore } from "../frontend/src/game/yacht/oracle/stateKey";
import { deriveSeed, turnDiceTable, turnNoiseStream, createStream } from "../frontend/tooling/yacht/streams";
import { exactModel, hybridModel, normalModel } from "./expert";

const normal = process.env.HYB ? hybridModel(Number(process.env.HYB)) : normalModel();
const NO = [false, false, false, false, false];
const games = Number(process.argv[2] ?? 40);
const ROLL = Number(process.argv[3] ?? 0); // rollouts per option (0 = skip)

function evTurn(s: GameState, r: () => number): GameState {
  const d = () => 1 + Math.floor(r() * 6);
  s = roll(s, NO, { dice: [d(), d(), d(), d(), d()] });
  while (s.rolls_used < 3) {
    const h = scoreHolds(s, 1);
    let bi = -1;
    for (let i = 0; i < h.length; i++) if (!h[i]!.dominated && (bi < 0 || h[i]!.value > h[bi]!.value)) bi = i;
    if (h[bi]!.kept.length === 5) break;
    const m = keptToMask(s.dice, h[bi]!.kept);
    s = roll(s, m, { dice: s.dice.map((x, i) => (m[i] ? x : d())) });
  }
  const o = scoreCategories(s, 1);
  let bi = 0;
  for (let i = 1; i < o.length; i++) if (o[i]!.value > o[bi]!.value) bi = i;
  return score(s, o[bi]!.category);
}

let n = 0,
  sumAbsN = 0,
  maxAbsN = 0,
  agree = 0,
  decisions = 0,
  lossN = 0,
  sumAbsMC = 0,
  nMC = 0;
for (let g = 0; g < games; g++) {
  const sx = deriveSeed(99, g, 0),
    sy = deriveSeed(99, g, 1);
  let a = newGame(),
    b = newGame();
  for (let rd = 1; rd <= 13; rd++) {
    for (const who of [0, 1]) {
      let s = who === 0 ? a : b;
      const opp = who === 0 ? b : a;
      const seed = who === 0 ? sx : sy;
      const tbl = turnDiceTable(seed, rd);
      setRng(turnNoiseStream(seed, rd));
      s = roll(s, NO, { dice: tbl[0]! });
      while (s.rolls_used < 3) {
        const h = holdStrategy(s, "hard");
        if (h.every((x) => x)) break;
        s = roll(s, h, { dice: tbl[s.rolls_used]! });
      }
      if (rd >= 9) {
        const key = keyFromGameState(s.scores);
        const We = exactModel.prepare(opp),
          Wn = normal.prepare(opp);
        const opts = legalCategoriesFor(key, s.dice).map((c) => {
          const { nextKey, scoreDelta } = successorAfterScore(key, c, s.dice);
          return { c, e: We(nextKey, s.total_score + scoreDelta), nn: Wn(nextKey, s.total_score + scoreDelta) };
        });
        let be = 0,
          bn = 0;
        opts.forEach((o, i) => {
          const d = Math.abs(o.e - o.nn);
          sumAbsN += d;
          maxAbsN = Math.max(maxAbsN, d);
          n++;
          if (o.e > opts[be]!.e) be = i;
          if (o.nn > opts[bn]!.nn) bn = i;
          if (ROLL > 0 && i < 3) {
            // rollouts: score o.c then both play EV-optimally to the end
            const rng = createStream(deriveSeed(7, g * 100 + rd * 2 + who, i));
            let w = 0;
            for (let k = 0; k < ROLL; k++) {
              let me = score(s, o.c),
                op = opp;
              // opponent moves next if who===0 (it has not moved this round), else me
              let turnOpp = who === 0;
              while (!(me.game_over && op.game_over)) {
                if (turnOpp) {
                  if (!op.game_over) op = evTurn(op, rng);
                } else if (!me.game_over) me = evTurn(me, rng);
                turnOpp = !turnOpp;
              }
              w += me.total_score > op.total_score ? 1 : me.total_score === op.total_score ? 0.5 : 0;
            }
            sumAbsMC += Math.abs(w / ROLL - o.e);
            nMC++;
          }
        });
        decisions++;
        if (be === bn) agree++;
        lossN += opts[be]!.e - opts[bn]!.e;
      }
      s = score(s, scoreStrategy(s, "hard"));
      if (who === 0) a = s;
      else b = s;
    }
  }
}
console.log(
  `options=${n} mean|exact-normal|=${(sumAbsN / n).toFixed(4)} max=${maxAbsN.toFixed(3)}; decisions=${decisions} same pick=${agree} (${((100 * agree) / decisions).toFixed(1)}%), exact P(win) lost by normal picks: ${(lossN / decisions).toFixed(5)}/decision` +
    (nMC ? `; mean|MC-exact| over ${nMC} options (N=${ROLL}) = ${(sumAbsMC / nMC).toFixed(4)} (MC SE ~${(0.5 / Math.sqrt(ROLL)).toFixed(3)})` : "")
);
