/**
 * The conservative CPU's play procedures (#3159, #4125, #4137): docs/hearts/CONSERVATIVE_AI.md
 * §2.4 Leading / Following / Discarding, one function per procedure and one
 * block per numbered step. Legality comes only from the engine's
 * `getValidPlays`; every step chooses among those cards. No RNG.
 *
 * Attribution (§2.3): a decision is credited to the step that names the card.
 * Filter steps (lead 2, follow 4's stopper, follow 5b, discard 1c) only
 * remove candidates and get no credit.
 * A single legal card has no principle.
 */

import { getValidPlays, isQueenOfSpades } from "../engine";
import type { Card, HeartsState } from "../types";
import {
  type PrincipleId,
  type View,
  above,
  below,
  first,
  guardHeart,
  has,
  highest,
  holdsQueen,
  isDangerous,
  isHighHeart,
  isSpadeHonour,
  label,
  lowest,
  moonThreat,
  moonWatch,
  mostDangerous,
  playersAfter,
  queenLive,
  queenOut,
  rankValue,
  stopper,
  suitOrder,
  trickPoints,
  viewOf,
  winning,
  without,
  xCanTake,
} from "./terms";

export interface PlayDecision {
  readonly card: Card;
  /** The §2.4 step that named the card; null when only one card was legal. */
  readonly principle: PrincipleId | null;
  /** One plain-English sentence (developer-facing; not shown to players). */
  readonly reason: string;
}

const pick = (card: Card, principle: PrincipleId, reason: string): PlayDecision => ({
  card,
  principle,
  reason: `${label(card)}: ${reason}`,
});

const isPointless = (c: Card): boolean => c.suit !== "hearts" && !isQueenOfSpades(c);
const same = (a: Card, b: Card): boolean => a.suit === b.suit && a.rank === b.rank;

/** Moon watch (§2.1) and its X can take this trick: the watch filters apply. */
function watchOnTrick(v: View): boolean {
  const x = moonWatch(v);
  return x !== null && xCanTake(v, x);
}

/** The conservative CPU's card for `seat` (§2.3, §2.4). */
export function choosePlay(state: HeartsState, seat: number): PlayDecision {
  const legal = getValidPlays(state, seat);
  if (legal.length === 0) throw new Error(`conservative CPU: seat ${seat} has no legal play`);
  if (legal.length === 1) {
    return {
      card: legal[0]!,
      principle: null,
      reason: `${label(legal[0]!)}: the only legal card.`,
    };
  }
  const v = viewOf(state, seat);
  if (v.trick.length === 0) return lead(v, legal);
  const led = v.trick[0]!.card.suit;
  return legal.some((c) => c.suit === led) ? follow(v, legal) : discard(v, legal);
}

// ── Leading ─────────────────────────────────────────────────────────────────

function lead(v: View, legal: readonly Card[]): PlayDecision {
  // 1. P7: with a moon threat, lead to win: G when it is legal, otherwise the
  //    card other than Q♠ that the fewest out cards beat.
  if (moonThreat(v) !== null) {
    const g = guardHeart(v);
    if (g && has(legal, g)) {
      return pick(g, "P7-MOON-GUARD", "it leads its highest heart to win a point off the threat.");
    }
    const card = first(
      without(legal, isQueenOfSpades),
      (a, b) =>
        above(v, a) - above(v, b) || rankValue(b) - rankValue(a) || suitOrder(a) - suitOrder(b)
    )!;
    return pick(card, "P7-MOON-GUARD", "it leads the card fewest out cards beat, to win the lead.");
  }

  // 2. P5 (filter): never lead Q♠, nor A♠/K♠ while Q♠ is live.
  let candidates = without(legal, (c) => isQueenOfSpades(c) || (queenLive(v) && isSpadeHonour(c)));
  if (candidates.length === 0) candidates = without(legal, isQueenOfSpades);

  // 3. P3: lead the most dangerous non-heart.
  const dangerous = candidates.filter((c) => c.suit !== "hearts" && isDangerous(v, c));
  if (dangerous.length > 0) {
    const card = mostDangerous(v, dangerous)!;
    return pick(card, "P3-SHED", "the most dangerous non-heart is led while it can still lose.");
  }

  // 4. P9: among cards an out card can beat, the fewest out cards below, then lowest rank.
  const beatable = candidates.filter((c) => above(v, c) >= 1);
  if (beatable.length > 0) {
    const card = first(
      beatable,
      (a, b) =>
        below(v, a) - below(v, b) || rankValue(a) - rankValue(b) || suitOrder(a) - suitOrder(b)
    )!;
    return pick(card, "P9-EXIT", "nothing is dangerous, so it exits with its surest loser.");
  }

  // 5. P9: every card would win; lead the lowest non-heart, else the lowest heart.
  const nonHearts = candidates.filter((c) => c.suit !== "hearts");
  const card = lowest(nonHearts.length > 0 ? nonHearts : candidates)!;
  return pick(card, "P9-EXIT", "every card would win, so it leads its lowest.");
}

// ── Following ───────────────────────────────────────────────────────────────

/** What every following step looks at: the led-suit cards, W and the players after. */
interface Follow {
  readonly v: View;
  /** The CPU's led-suit cards (following: every legal card). */
  readonly suit: readonly Card[];
  readonly w: { card: Card; seat: number };
  readonly after: number;
  readonly spadesLed: boolean;
}

function follow(v: View, legal: readonly Card[]): PlayDecision {
  const w = winning(v);
  const f: Follow = {
    v,
    suit: legal,
    w,
    after: playersAfter(v),
    spadesLed: w.card.suit === "spades",
  };
  return moonFollow(f) ?? queenUnderHonour(f) ?? freeTrick(f) ?? duck(f) ?? forcedWin(f);
}

/**
 * Step 1, P7: a moon threat X can take this trick.
 *  a. Win it with the highest led-suit card other than Q♠ that beats W
 *     (pointed trick or not, A♠/K♠ included). With none, Q♠ itself when it
 *     beats W and X cannot overtake it: X has already played to this trick,
 *     or no out card beats Q♠. Taking the queen costs 13; a moon costs 26.
 *  b. Otherwise play the lowest led-suit card other than Q♠, keeping the high
 *     cards that can win a trick from X later.
 */
function moonFollow({ v, suit, w }: Follow): PlayDecision | undefined {
  const x = moonThreat(v);
  if (x === null || !xCanTake(v, x)) return undefined;
  const others = without(suit, isQueenOfSpades);
  const take = highest(others.filter((c) => rankValue(c) > rankValue(w.card)));
  if (take) return pick(take, "P7-MOON-GUARD", "it takes the trick from the moon threat.");
  const queen = suit.find(isQueenOfSpades);
  if (queen && rankValue(queen) > rankValue(w.card) && queenStopsX(v, x, queen)) {
    return pick(
      queen,
      "P7-MOON-GUARD",
      "it takes the trick with the queen: 13 costs less than a moon."
    );
  }
  return pick(lowest(others)!, "P7-MOON-GUARD", "it gives the threat its lowest card.");
}

/** X cannot overtake Q♠: X has already played to this trick, or no out card beats it. */
const queenStopsX = (v: View, x: number, queen: Card): boolean =>
  v.trick.some((t) => t.playerIndex === x) || above(v, queen) === 0;

/** Step 2, P5: spades led, the CPU holds Q♠ and W is A♠/K♠: Q♠ cannot win; drop it. */
function queenUnderHonour({ v, suit, w, spadesLed }: Follow): PlayDecision | undefined {
  if (!spadesLed || !isSpadeHonour(w.card) || !holdsQueen(v)) return undefined;
  const queen = suit.find(isQueenOfSpades)!;
  return pick(queen, "P5-QUEEN", "the queen cannot win under a higher spade, so it goes now.");
}

/** Step 3, P2: trick 1, or last to a trick with no points, is free: shed the highest. */
function freeTrick({ v, suit, after }: Follow): PlayDecision | undefined {
  if (v.trickNumber !== 1 && !(after === 0 && trickPoints(v) === 0)) return undefined;
  const card = highest(without(suit, isQueenOfSpades)) ?? suit[0]!;
  return pick(card, "P2-FREE-TRICK", "the trick cannot hold points, so it sheds its highest.");
}

/**
 * Step 4, P1: duck with the highest card that still loses. P7 (filter): on
 * moon watch, while X can take the trick, not the stopper S if another card
 * loses; S is kept to beat X's hearts later.
 */
function duck({ v, suit, w }: Follow): PlayDecision | undefined {
  const losers = suit.filter((c) => rankValue(c) < rankValue(w.card));
  if (losers.length === 0) return undefined;
  const s = watchOnTrick(v) ? stopper(v) : undefined;
  const kept = s ? losers.filter((c) => !same(c, s)) : losers;
  if (kept.length > 0 && kept.length < losers.length) {
    return pick(
      highest(kept)!,
      "P1-DUCK",
      "the highest card that still loses, keeping its stopper heart for the moon watch."
    );
  }
  return pick(highest(losers)!, "P1-DUCK", "the highest card that still loses the trick.");
}

/** Step 5: every led-suit card beats W. */
function forcedWin({ v, suit, after, spadesLed }: Follow): PlayDecision {
  // a. Candidates: the led-suit cards other than Q♠.
  let candidates = without(suit, isQueenOfSpades);
  // b. P5 (filter): no A♠/K♠ where another player could drop Q♠ on it.
  if (spadesLed && after >= 1 && queenOut(v)) {
    const safe = without(candidates, isSpadeHonour);
    if (safe.length === 0) {
      const card = lowest(candidates.filter(isSpadeHonour))!;
      return pick(card, "P5-QUEEN", "it must win; the lower spade honour gives the queen less.");
    }
    candidates = safe;
  }
  // c. P1: win with the highest.
  return pick(highest(candidates)!, "P1-DUCK", "it cannot lose, so it wins with its highest card.");
}

// ── Discarding ──────────────────────────────────────────────────────────────

function discard(v: View, legal: readonly Card[]): PlayDecision {
  // 1. P7: with a moon threat X.
  const x = moonThreat(v);
  if (x !== null) {
    if (xCanTake(v, x)) {
      // a. X can take the trick: feed it nothing and keep the high cards. The
      //    lowest pointless card, else the lowest heart; never Q♠ (Q♠ alone
      //    would be the only legal card).
      const pointless = legal.filter(isPointless);
      const hearts = legal.filter((c) => c.suit === "hearts");
      const card = lowest(pointless.length > 0 ? pointless : hearts)!;
      return pick(card, "P7-MOON-GUARD", "it feeds the moon threat nothing it can avoid.");
    }
    // b. X cannot take it: a point here stops the moon. Q♠, else the highest heart.
    const point = legal.find(isQueenOfSpades) ?? highest(legal.filter((c) => c.suit === "hearts"));
    if (point) {
      return pick(point, "P7-MOON-GUARD", "a point to anyone but the threat stops the moon.");
    }
  }

  // 1c. P7 (filter): on moon watch, X can take the trick. With a pointless
  //     card, remove the hearts and Q♠; without one, remove the stopper S
  //     while another card remains.
  let candidates: readonly Card[] = legal;
  if (watchOnTrick(v)) {
    const pointless = legal.filter(isPointless);
    const s = stopper(v);
    if (pointless.length > 0) candidates = pointless;
    else if (s) candidates = legal.filter((c) => !same(c, s));
  }

  // 2. P5: the queen, the first time it cannot win.
  const queen = candidates.find(isQueenOfSpades);
  if (queen) return pick(queen, "P5-QUEEN", "void in the led suit, it sheds the queen.");

  // 3. P5: A♠, then K♠, while Q♠ is live.
  if (queenLive(v)) {
    for (const rank of [1, 13] as const) {
      const card = candidates.find((c) => c.suit === "spades" && c.rank === rank);
      if (card) return pick(card, "P5-QUEEN", "a spade honour attracts the unplayed queen.");
    }
  }

  // 4. P6: the highest HIGH heart.
  const highHeart = highest(candidates.filter((c) => isHighHeart(v, c)));
  if (highHeart) return pick(highHeart, "P6-DISCARD", "its highest high heart goes next.");

  // 5. P6 (via P4): the most dangerous card.
  const card = mostDangerous(v, candidates)!;
  return pick(card, "P6-DISCARD", "the card most likely to be forced to win later.");
}
