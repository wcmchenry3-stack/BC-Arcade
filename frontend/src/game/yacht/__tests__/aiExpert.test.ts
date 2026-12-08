/**
 * The Expert computer (#4126): Hard with no slips that, from round 9 of a VS
 * game, plays each hold and category for its chance of beating the
 * opponent's scorecard.
 */

import {
  EXPERT_WIN_AWARE_FROM_ROUND,
  TIERS,
  holdStrategy,
  scoreCategories,
  scoreHolds,
  scoreStrategy,
} from "../ai";
import {
  CATEGORIES,
  computeDerived,
  newGame,
  roll,
  score,
  setRng,
  createSeededRng,
} from "../engine";
import type { Category } from "../engine";
import type { GameState } from "../types";
import { AI_DIFFICULTIES } from "../types";
import { keyFromGameState, successorAfterScore } from "../oracle/stateKey";
import { winChanceAgainst } from "../winChance";

afterEach(() => setRng(Math.random));

function state(
  dice: number[],
  rollsUsed: number,
  filled: Partial<Record<Category, number>>,
  round = 1 + Object.keys(filled).length
): GameState {
  const base = newGame();
  return computeDerived({
    ...base,
    dice,
    rolls_used: rollsUsed,
    round,
    scores: { ...base.scores, ...filled },
  });
}

/** Every category but `open` filled with these scores (game order). */
function allBut(open: readonly Category[], values: Partial<Record<Category, number>> = {}) {
  const filled: Partial<Record<Category, number>> = {};
  for (const c of CATEGORIES) if (!open.includes(c)) filled[c] = values[c] ?? 0;
  return filled;
}

function kept(s: GameState, mask: readonly boolean[]): number[] {
  return s.dice.filter((_, i) => mask[i]).sort((a, b) => a - b);
}

/** Hard's choice with its slips switched off: the EV-best option. */
function hardT0Hold(s: GameState): number[] {
  const holds = scoreHolds(s, 1);
  let best = -1;
  holds.forEach((h, i) => {
    if (!h.dominated && (best < 0 || h.value > holds[best]!.value)) best = i;
  });
  return [...holds[best]!.kept];
}
function hardT0Category(s: GameState): Category {
  const options = scoreCategories(s, 1);
  let best = 0;
  options.forEach((o, i) => {
    if (o.value > options[best]!.value) best = i;
  });
  return options[best]!.category;
}

/** A finished opponent scorecard with this total (all boxes filled). */
function finishedOpponent(total: number): GameState {
  // Chance carries the total; no upper bonus, no Yacht.
  const s = state([1, 1, 1, 1, 1], 0, allBut([], { chance: total }), 14);
  return { ...s, game_over: true };
}

describe("Expert tier", () => {
  it("is offered after Hard and has no slips", () => {
    expect(AI_DIFFICULTIES).toEqual(["easy", "medium", "hard", "expert"]);
    expect(TIERS.expert).toEqual({ foresight: 1, temperature: 0, maxLoss: 0 });
    expect(EXPERT_WIN_AWARE_FROM_ROUND).toBe(9);
  });
});

describe("Expert without win-awareness plays Hard at temperature 0", () => {
  // Seeded games: every decision, compared with the EV-best option.
  function decisions(rounds: number, withOpponent: GameState | null) {
    const out: { s: GameState; holds?: boolean[]; category?: Category }[] = [];
    setRng(createSeededRng(4126));
    let s = newGame();
    for (let r = 0; r < rounds; r++) {
      s = roll(s, [false, false, false, false, false]);
      while (s.rolls_used < 3) {
        const h = holdStrategy(s, "expert", withOpponent);
        out.push({ s, holds: h });
        if (h.every(Boolean)) break;
        s = roll(s, h);
      }
      const c = scoreStrategy(s, "expert", withOpponent);
      out.push({ s, category: c });
      s = score(s, c);
    }
    return out;
  }

  it("in solo (no opponent), for a whole game", () => {
    for (const d of decisions(13, null)) {
      if (d.holds) expect(kept(d.s, d.holds)).toEqual(hardT0Hold(d.s));
      else expect(d.category).toBe(hardT0Category(d.s));
    }
  });

  it("in rounds 1-8 of a VS game, whatever the opponent's score", () => {
    const farAhead = { ...newGame(), round: 9, total_score: 400 };
    for (const d of decisions(8, farAhead)) {
      expect(d.s.round).toBeLessThan(EXPERT_WIN_AWARE_FROM_ROUND);
      if (d.holds) expect(kept(d.s, d.holds)).toEqual(hardT0Hold(d.s));
      else expect(d.category).toBe(hardT0Category(d.s));
    }
  });
});

describe("Expert plays for the win from round 9", () => {
  it("goes for the straight that wins instead of the Joker Yacht worth more points (issue example)", () => {
    // Round 13, only Large Straight open, Yacht already scored 50. The
    // opponent has finished 37 ahead, so any 40 wins. Expected points chase a
    // 140-point Joker Yacht with the three fives; keeping 3-4-5 for the
    // straight wins more often.
    const me = state([3, 4, 5, 5, 5], 1, allBut(["large_straight"], { yacht: 50, chance: 20 }), 13);
    const opponent = finishedOpponent(me.total_score + 37);
    expect(hardT0Hold(me)).toEqual([5, 5, 5]);
    expect(kept(me, holdStrategy(me, "expert", opponent))).toEqual([3, 4, 5]);
  });

  it("scores the category with the best win chance", () => {
    // Round 12, Chance and Yacht open, 25 behind a finished opponent:
    // the choice it makes has the best win chance of the two.
    const me = state([6, 6, 5, 5, 4], 3, allBut(["chance", "yacht"], { sixes: 18 }), 12);
    const opponent = finishedOpponent(me.total_score + 25);
    const win = winChanceAgainst(opponent);
    const key = keyFromGameState(me.scores);
    const byWin = (c: Category) => {
      const { scoreDelta, nextKey } = successorAfterScore(key, c, me.dice);
      return win(nextKey, me.total_score + scoreDelta);
    };
    const pick = scoreStrategy(me, "expert", opponent);
    expect(byWin(pick)).toBeGreaterThanOrEqual(byWin("chance"));
    expect(byWin(pick)).toBeGreaterThanOrEqual(byWin("yacht"));
    // Chance (26) wins outright with the Yacht still to roll for.
    expect(pick).toBe("chance");
  });

  it("plays for points when the game is already decided (win chance ties)", () => {
    const me = state([3, 4, 5, 5, 5], 1, allBut(["large_straight"], { yacht: 50, chance: 20 }), 13);
    const crushed = finishedOpponent(0); // any result wins
    expect(kept(me, holdStrategy(me, "expert", crushed))).toEqual(hardT0Hold(me));
  });

  it("never breaks a made yacht it can score", () => {
    const me = state([4, 4, 4, 4, 4], 1, allBut(["yacht", "chance", "fours"]), 11);
    const opponent = { ...state([1, 1, 1, 1, 1], 0, allBut(["chance", "yacht"]), 12) };
    expect(holdStrategy(me, "expert", opponent)).toEqual([true, true, true, true, true]);
  });
});
