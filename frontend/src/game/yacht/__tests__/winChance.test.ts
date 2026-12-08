/**
 * Expert's win chance (#4126): the normal CDF, and P(win) against exact
 * distributions and hand-checkable endgames.
 */

import { CATEGORIES, computeDerived, newGame, type Category } from "../engine";
import type { GameState } from "../types";
import { encodeKey, NON_YACHT_CATEGORIES, YACHT_FILLED_0, YACHT_OPEN } from "../oracle/stateKey";
import { getWinTables, normalCdf, winChanceAgainst, winChanceCovers } from "../winChance";

function card(
  open: readonly Category[],
  values: Partial<Record<Category, number>> = {}
): GameState {
  const base = newGame();
  const scores = { ...base.scores };
  for (const c of CATEGORIES) if (!open.includes(c)) scores[c] = values[c] ?? 0;
  const s = computeDerived({ ...base, scores, round: 14 - open.length });
  return { ...s, game_over: open.length === 0 };
}

const ALL = (1 << NON_YACHT_CATEGORIES.length) - 1;
const YACHT_ONLY_OPEN = encodeKey(ALL, YACHT_OPEN, 0);
const NOTHING_OPEN = encodeKey(ALL, YACHT_FILLED_0, 0);

describe("normalCdf", () => {
  it("matches standard values", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 6);
    expect(normalCdf(-1)).toBeCloseTo(0.158655, 6);
    expect(normalCdf(-1) + normalCdf(1)).toBeCloseTo(1, 9);
  });
});

describe("winChanceAgainst", () => {
  it("is certain when both games are over", () => {
    const opponent = card([], { chance: 200 });
    const win = winChanceAgainst(opponent);
    expect(win(NOTHING_OPEN, 201)).toBe(1);
    expect(win(NOTHING_OPEN, 199)).toBe(0);
    expect(win(NOTHING_OPEN, 200)).toBe(0.5);
  });

  it("uses the exact distribution with one box left: only a Yacht wins from 30 behind", () => {
    const opponent = card([], { chance: 230 });
    const win = winChanceAgainst(opponent);
    const pYacht = getWinTables().pmf(YACHT_ONLY_OPEN)!;
    // Exactly 0 or 50 more points; 0.046 to roll a Yacht in three rolls.
    expect(pYacht.lo).toBe(0);
    expect(win(YACHT_ONLY_OPEN, 200)).toBeCloseTo(pYacht.p[50]!, 9);
    expect(win(YACHT_ONLY_OPEN, 200)).toBeCloseTo(0.046, 2);
    // 50 behind: a Yacht only ties.
    expect(win(YACHT_ONLY_OPEN, 180)).toBeCloseTo(pYacht.p[50]! / 2, 9);
  });

  it("is symmetric: two identical positions are a coin flip", () => {
    const opponent = card(["chance", "yacht", "sixes", "full_house"], { ones: 3 });
    const key = encodeKey(
      ALL &
        ~(1 << NON_YACHT_CATEGORIES.indexOf("chance")) &
        ~(1 << NON_YACHT_CATEGORIES.indexOf("sixes")) &
        ~(1 << NON_YACHT_CATEGORIES.indexOf("full_house")),
      YACHT_OPEN,
      3
    );
    expect(winChanceAgainst(opponent)(key, opponent.total_score)).toBeCloseTo(0.5, 6);
  });

  it("rises with the points banked", () => {
    const opponent = card(["chance", "yacht", "sixes"]);
    const win = winChanceAgainst(opponent);
    const key = encodeKey(ALL & ~(1 << NON_YACHT_CATEGORIES.indexOf("chance")), YACHT_OPEN, 0);
    let last = -1;
    for (let total = 0; total <= 120; total += 10) {
      const w = win(key, total);
      expect(w).toBeGreaterThanOrEqual(last);
      last = w;
    }
    expect(last).toBeGreaterThan(0.99);
  });
});

describe("winChanceCovers", () => {
  it("covers late scorecards only", () => {
    const late = card(["chance", "yacht", "sixes", "fives", "full_house"]);
    expect(winChanceCovers(late, late)).toBe(true);
    const early = card(["chance", "yacht", "sixes", "fives", "full_house", "ones"]);
    expect(winChanceCovers(late, early)).toBe(false);
    expect(winChanceCovers(early, late)).toBe(false);
    expect(winChanceCovers(late, card([]))).toBe(true);
  });
});
