/**
 * The conservative CPU's play procedures (#3159): docs/hearts/CONSERVATIVE_AI.md
 * §2.4 Leading / Following / Discarding, step by step, with the principle each
 * decision is credited to (§2.3 Attribution). Positions marked Rxx are taken
 * from the §5 rulebook; the full rulebook suite is #3160.
 */
import { selectCardToPlay } from "../ai";
import { getValidPlays, setRng } from "../engine";
import { choosePlay } from "../conservative/play";
import type { Card, HeartsState } from "../types";
import { card, name, positionState, withHandOrder } from "./helpers/conservativeFixtures";
import type { Position } from "./helpers/conservativeFixtures";

interface Case {
  readonly id: string;
  readonly pos: Position;
  readonly expected: string;
  readonly principle: string | null;
}

const MOON_HISTORY = [
  { lead: 0, cards: "2C AC 3C 9C" },
  { lead: 1, cards: "KD 2H 7D 4D" },
  { lead: 1, cards: "AH 3H JH 4H" },
  { lead: 1, cards: "KH 5H 10H 6H" },
  { lead: 1, cards: "QH 7H 9H 8H" },
  { lead: 1, cards: "4C QC 5C 6C" },
];

// ── Leading ──────────────────────────────────────────────────────────────────
const LEAD: Case[] = [
  {
    id: "step 1 P7: a sure-winning guard heart is led against a moon threat (R24)",
    pos: {
      seat: 2,
      trickNumber: 5,
      hand: "AH 9H 8H 6H 5H 4H 2D 4S 2S",
      played: [
        { lead: 0, cards: "2C AC KC 7C" },
        { lead: 1, cards: "AS 5S 6S QS" },
        { lead: 1, cards: "KD 3D 2H 9D" },
        { lead: 1, cards: "10C QC 8C 3C" },
      ],
      heartsBroken: true,
      points: [0, 14, 0, 0],
    },
    expected: "AH",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 2 filter + step 4: A♠ is never led while Q♠ is live, so P9 exits (R20)",
    pos: {
      seat: 3,
      trickNumber: 2,
      hand: "AS 3S 2D 3D 4D 4C 5C 2H 5H 9H JH KH",
      played: [{ lead: 0, cards: "2C 8C QC AC" }],
    },
    expected: "2D",
    principle: "P9-EXIT",
  },
  {
    id: "step 2 filter leaves only A♠ when Q♠/A♠ are the only legal cards; P3 names it (R33)",
    pos: {
      seat: 1,
      trickNumber: 2,
      hand: "QS AS 2H 3H 4H 5H 6H 7H 8H 9H 10H JH",
      played: [{ lead: 0, cards: "2C AC 5C 9C" }],
    },
    expected: "AS",
    principle: "P3-SHED",
  },
  {
    id: "step 3 P3: the top of the dangerous Q-9-8 is led (R19)",
    pos: {
      seat: 2,
      trickNumber: 2,
      hand: "QD 9D 8D 3C 5C 2S 4S 6S 3H 7H 10H KH",
      played: [{ lead: 0, cards: "2C 4C AC 6C" }],
    },
    expected: "QD",
    principle: "P3-SHED",
  },
  {
    id: "step 4 P9: fewest below, then lower rank, then suit order ♣ ♦ ♠ ♥ (R21)",
    pos: {
      seat: 2,
      trickNumber: 2,
      hand: "3C 4C 2D 4D 6D 2S 4S 6S 7H 10H QH KH",
      played: [{ lead: 0, cards: "2C 9C AC 5C" }],
    },
    expected: "2D",
    principle: "P9-EXIT",
  },
  {
    id: "step 4 P9: a low heart is the surest loser once hearts are broken (R22)",
    pos: {
      seat: 0,
      trickNumber: 4,
      hand: "2H 9H 10H JH 3C 4C 6C 9C 7D 5D",
      played: [
        { lead: 0, cards: "2C 8C 10C QC" },
        { lead: 3, cards: "3D 8D KD 9D" },
        { lead: 1, cards: "7S 4S 3H AS" },
      ],
      heartsBroken: true,
      points: [1, 0, 0, 0],
    },
    expected: "2H",
    principle: "P9-EXIT",
  },
  {
    id: "step 5 P9: every card would win, so the lowest non-heart (R35)",
    pos: {
      seat: 2,
      trickNumber: 2,
      hand: "3D 4D 5D 6D 7D 8D 9D 10D JD QD KD AD",
      played: [{ lead: 0, cards: "2C 5C AC 9C" }],
    },
    expected: "3D",
    principle: "P9-EXIT",
  },
  {
    id: "step 5 P9: every card would win and only hearts remain, so the lowest heart",
    pos: { seat: 1, trickNumber: 12, hand: "KH AH", heartsBroken: true },
    expected: "KH",
    principle: "P9-EXIT",
  },
];

// ── Following ────────────────────────────────────────────────────────────────
const FOLLOW: Case[] = [
  {
    id: "step 1b P7: nothing beats X's A♠, so the lowest spade; Q♠ stays off (R30)",
    pos: {
      seat: 3,
      trickNumber: 6,
      hand: "QS KS 3S 10S JS 5D 6D 5C",
      played: MOON_HISTORY.slice(0, 5),
      trick: [
        [1, "AS"],
        [2, "4S"],
      ],
      heartsBroken: true,
      points: [0, 13, 0, 0],
    },
    expected: "3S",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 1b P7: X still to play could overtake K♠, so the lowest spade; the queen stays (R38)",
    pos: {
      seat: 3,
      trickNumber: 7,
      hand: "QS 8S 3S 10S JS 5D 6D",
      played: MOON_HISTORY,
      trick: [[2, "KS"]],
      heartsBroken: true,
      points: [0, 13, 0, 0],
    },
    expected: "3S",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 2 P5: Q♠ is dropped under a winning A♠ (R11)",
    pos: {
      seat: 3,
      trickNumber: 2,
      hand: "QS KS 4S 3C 8C 5D 8D JD 2H 7H 9H AH",
      played: [{ lead: 0, cards: "2C KC 5C 10C" }],
      trick: [
        [1, "AS"],
        [2, "6S"],
      ],
    },
    expected: "QS",
    principle: "P5-QUEEN",
  },
  {
    id: "step 2 P5: nothing out beats seat 2's A♠, so X cannot win and Q♠ goes (R41)",
    pos: {
      seat: 3,
      trickNumber: 7,
      hand: "QS 8S 3S 10S JS 5D 6D",
      played: MOON_HISTORY,
      trick: [[2, "AS"]],
      heartsBroken: true,
      points: [0, 13, 0, 0],
    },
    expected: "QS",
    principle: "P5-QUEEN",
  },
  {
    id: "step 1a P7: last to play, takes a pointed trick from X (R25)",
    pos: {
      seat: 3,
      trickNumber: 5,
      hand: "AD 3D 6S 9S 7C 8C 3H 8H 10H",
      played: [
        { lead: 0, cards: "2C AC 4C QC" },
        { lead: 1, cards: "KD 2H 4D 9D" },
        { lead: 1, cards: "AS 5S JS QS" },
        { lead: 1, cards: "10C 3C 9C KC" },
      ],
      trick: [
        [0, "6D"],
        [1, "QD"],
        [2, "7H"],
      ],
      heartsBroken: true,
      points: [0, 14, 0, 0],
    },
    expected: "AD",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 1a P7: a certain winner takes the trick from X with a player to come (R31)",
    pos: {
      seat: 2,
      trickNumber: 5,
      hand: "AH 10H 9H 8H 7H 6H 5H 2S 2D",
      played: [
        { lead: 0, cards: "2C AC 4C 7C" },
        { lead: 1, cards: "AS 5S 6S QS" },
        { lead: 1, cards: "KD 3D 2H 9D" },
        { lead: 1, cards: "10C 3C 8C KC" },
      ],
      trick: [
        [0, "4H"],
        [1, "JH"],
      ],
      heartsBroken: true,
      points: [0, 14, 0, 0],
    },
    expected: "AH",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 1a P7: A♠ takes X's heart trick even with Q♠ out and a player to come (R40)",
    pos: {
      seat: 3,
      trickNumber: 6,
      hand: "AS 2S AD 6D 5D 3D 5C 4C",
      played: [
        { lead: 0, cards: "2C AC 3C 9C" },
        { lead: 1, cards: "KD 2H 7D 4D" },
        { lead: 1, cards: "AH 3H JH 4H" },
        { lead: 1, cards: "KH 5H 10H 6H" },
        { lead: 1, cards: "QH 7H 9H 8C" },
      ],
      trick: [
        [1, "9S"],
        [2, "8H"],
      ],
      heartsBroken: true,
      points: [0, 12, 0, 0],
    },
    expected: "AS",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 3 P2: trick 1 from 2nd seat plays the highest club (R01)",
    pos: {
      seat: 1,
      trickNumber: 1,
      hand: "4C 9C KC 3D 8D JD 5S 7S 10S 2H 6H 9H QH",
      trick: [[0, "2C"]],
    },
    expected: "KC",
    principle: "P2-FREE-TRICK",
  },
  {
    id: "step 3 P2: trick 1 from 3rd seat plays the highest club (R02)",
    pos: {
      seat: 2,
      trickNumber: 1,
      hand: "3C 6C AC 4D 7D 10D KD 2S 9S JS 3H 8H KH",
      trick: [
        [0, "2C"],
        [1, "5C"],
      ],
    },
    expected: "AC",
    principle: "P2-FREE-TRICK",
  },
  {
    id: "step 3 P2: trick 1 from 4th seat plays the highest club (R03)",
    pos: {
      seat: 3,
      trickNumber: 1,
      hand: "3C 8C QC 2D 5D 9D 3S 6S 8S 4H 7H 10H AH",
      trick: [
        [0, "2C"],
        [1, "7C"],
        [2, "JC"],
      ],
    },
    expected: "QC",
    principle: "P2-FREE-TRICK",
  },
  {
    id: "step 3 P2: last to a pointless trick, wins with the ace (R12)",
    pos: {
      seat: 0,
      trickNumber: 3,
      hand: "4D AD 7C QC 4S 10S 3H 5H 8H JH QH",
      played: [
        { lead: 0, cards: "2C 4C 10C 6C" },
        { lead: 2, cards: "8S 2S 6S JS" },
      ],
      trick: [
        [1, "3D"],
        [2, "6D"],
        [3, "9D"],
      ],
    },
    expected: "AD",
    principle: "P2-FREE-TRICK",
  },
  {
    id: "step 4 P1: last seat, but a heart in the trick, so it ducks (R13)",
    pos: {
      seat: 0,
      trickNumber: 3,
      hand: "7C KC 5D 8D 3S 7S 10S 2H 6H 9H AH",
      played: [
        { lead: 0, cards: "2C QC 4C 6C" },
        { lead: 1, cards: "KD 10D 2D JD" },
      ],
      trick: [
        [1, "5C"],
        [2, "9C"],
        [3, "3H"],
      ],
      heartsBroken: true,
    },
    expected: "7C",
    principle: "P1-DUCK",
  },
  {
    id: "step 4 P1: the highest card that still loses (R06)",
    pos: {
      seat: 0,
      trickNumber: 2,
      hand: "3D 9D KD 4C 8C 2S 7S 10S 5H 6H 9H QH",
      played: [{ lead: 0, cards: "2C 3C 9C JC" }],
      trick: [[3, "10D"]],
    },
    expected: "9D",
    principle: "P1-DUCK",
  },
  {
    id: "step 1b P7: cannot beat the queen while X can overtake, so the lowest heart (R42)",
    pos: {
      seat: 3,
      trickNumber: 5,
      hand: "JH 8H 5H 4H 3H 2D 2S 3S 4S",
      played: [
        { lead: 0, cards: "2C AC 4C 7C" },
        { lead: 1, cards: "AS 5S 6S QS" },
        { lead: 1, cards: "KD 2H 3D 9D" },
        { lead: 1, cards: "10C KC 5C 3C" },
      ],
      trick: [[2, "QH"]],
      heartsBroken: true,
      points: [0, 14, 0, 0],
    },
    expected: "3H",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 5c P1: cannot lose, so wins with the highest (R08)",
    pos: {
      seat: 1,
      trickNumber: 2,
      hand: "7D QD 4C 5C 2S 6S 9S 3H 5H 8H JH KH",
      played: [{ lead: 0, cards: "2C 10C 8C AC" }],
      trick: [
        [3, "3D"],
        [0, "6D"],
      ],
    },
    expected: "QD",
    principle: "P1-DUCK",
  },
  {
    id: "step 5a: a forced spade win never uses its own Q♠; A♠ is fine as it holds her (R09)",
    pos: {
      seat: 2,
      trickNumber: 2,
      hand: "9S QS AS 3C 4C 2D 8D KD 4H 6H 10H QH",
      played: [{ lead: 0, cards: "2C QC 7C 9C" }],
      trick: [[1, "5S"]],
    },
    expected: "AS",
    principle: "P1-DUCK",
  },
  {
    id: "step 5b P5 filter: A♠ removed with Q♠ out and players to come; P1 plays J♠ (R10)",
    pos: {
      seat: 1,
      trickNumber: 3,
      hand: "JS AS 8C 7C 7D 6D 2H 4H 6H 9H KH",
      played: [
        { lead: 0, cards: "2C 10C JC 3C" },
        { lead: 2, cards: "5D 4D AD QD" },
      ],
      trick: [[0, "8S"]],
    },
    expected: "JS",
    principle: "P1-DUCK",
  },
  {
    id: "step 5b P5: only A♠/K♠ left after the filter, so the lower, K♠ (R36)",
    pos: {
      seat: 2,
      trickNumber: 2,
      hand: "KS AS 3C 5C 2D 6D 9D JD 3H 7H 10H QH",
      played: [{ lead: 0, cards: "2C KC 9C 4C" }],
      trick: [[1, "6S"]],
    },
    expected: "KS",
    principle: "P5-QUEEN",
  },
];

// ── Discarding ───────────────────────────────────────────────────────────────
const DISCARD: Case[] = [
  {
    id: "step 1a P7: X could overtake, so no Q♠ or heart: the lowest pointless card (R39)",
    pos: {
      seat: 3,
      trickNumber: 7,
      hand: "QS 8S 3S 10S JS 5D 6D",
      played: MOON_HISTORY,
      trick: [[2, "JC"]],
      heartsBroken: true,
      points: [0, 13, 0, 0],
    },
    expected: "3S",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 2 P5: the first void discards Q♠ (R14)",
    pos: {
      seat: 1,
      trickNumber: 3,
      hand: "QS 3S 6S 8C JC 7C 2H 4H 9H JH AH",
      played: [
        { lead: 0, cards: "2C QC AC 4C" },
        { lead: 2, cards: "3D 9D KD 5D" },
      ],
      trick: [[0, "10D"]],
    },
    expected: "QS",
    principle: "P5-QUEEN",
  },
  {
    id: "step 3 P5: A♠ while Q♠ is live, before high hearts (R15)",
    pos: {
      seat: 0,
      trickNumber: 2,
      hand: "AS 7S 4S 2D 8D JD KD 3H 6H 10H QH KH",
      played: [{ lead: 0, cards: "2C 9C QC 3C" }],
      trick: [
        [2, "5C"],
        [3, "10C"],
      ],
    },
    expected: "AS",
    principle: "P5-QUEEN",
  },
  {
    id: "step 3 P5: on trick 1 too, A♠ goes; hearts are not legal (R04)",
    pos: {
      seat: 2,
      trickNumber: 1,
      hand: "AS 4S 8S 10S 2D 6D 9D QD 3H 5H 8H JH KH",
      trick: [
        [0, "2C"],
        [1, "KC"],
      ],
    },
    expected: "AS",
    principle: "P5-QUEEN",
  },
  {
    id: "step 1a P7: X is winning, so no heart: the lowest pointless card (R23)",
    pos: {
      seat: 0,
      trickNumber: 4,
      hand: "AH KH 7H 3H 3C 10C JC 9D JD QD",
      played: [
        { lead: 0, cards: "2C 5C 9C AC" },
        { lead: 3, cards: "KS 8S QS 3S" },
        { lead: 3, cards: "6D 4D 2D 10D" },
      ],
      trick: [
        [2, "7S"],
        [3, "JS"],
      ],
      points: [0, 0, 0, 13],
    },
    expected: "3C",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 4 P6: the highest high heart (R16)",
    pos: {
      seat: 2,
      trickNumber: 3,
      hand: "4C 4S 6S 8S 2H 4H 5H 7H 9H JH QH",
      played: [
        { lead: 0, cards: "2C 6C JC 8C" },
        { lead: 2, cards: "3C KC 5C 9C" },
      ],
      trick: [
        [3, "5D"],
        [0, "9D"],
        [1, "KD"],
      ],
    },
    expected: "QH",
    principle: "P6-DISCARD",
  },
  {
    id: "step 4 P6: Q♠ played, so A♠ is just a card and the high heart goes (R18)",
    pos: {
      seat: 0,
      trickNumber: 4,
      hand: "AS 6S QH 7H 4H 3C 5C 10C JC AC",
      played: [
        { lead: 0, cards: "2C 4C 9C KC" },
        { lead: 3, cards: "KS QS 3S 7S" },
        { lead: 3, cards: "6D 5D 2H JD" },
      ],
      trick: [
        [2, "4D"],
        [3, "8D"],
      ],
      heartsBroken: true,
      points: [0, 0, 1, 13],
    },
    expected: "QH",
    principle: "P6-DISCARD",
  },
  {
    id: "step 5 P6 via P4: the most dangerous card, J♦ of J-10-9-8-6 (R17)",
    pos: {
      seat: 0,
      trickNumber: 2,
      hand: "AC 3C 4C JD 10D 9D 8D 6D 2H 3H 4H 5H",
      played: [{ lead: 0, cards: "2C 9C 5C KC" }],
      trick: [[3, "6S"]],
    },
    expected: "JD",
    principle: "P6-DISCARD",
  },
  {
    id: "step 5 P6 via P4: trick 1 void, the ace of unguarded diamonds (R05)",
    pos: {
      seat: 1,
      trickNumber: 1,
      hand: "AD 9D 8D 2S 3S 7S 9S 4H 6H 10H QH KH AH",
      trick: [[0, "2C"]],
    },
    expected: "AD",
    principle: "P6-DISCARD",
  },
];

// ── Moon threat (#4125) ──────────────────────────────────────────────────────
const R43_POS: Position = {
  seat: 3,
  trickNumber: 9,
  hand: "3D QS 10S QD KS",
  played: [
    { lead: 2, cards: "2C KC 9C QC" },
    { lead: 3, cards: "JS 8S 9S 7S" },
    { lead: 3, cards: "JC 6C 10C AC" },
    { lead: 2, cards: "AD KD 4D JD" },
    { lead: 2, cards: "9D 6D AS 10D" },
    { lead: 1, cards: "8C 8H 4C 5C" },
    { lead: 1, cards: "JH 7H 10H 9H" },
    { lead: 1, cards: "8D 2D 5D AH" },
  ],
  trick: [
    [1, "7D"],
    [2, "3S"],
  ],
  heartsBroken: true,
  points: [0, 6, 0, 0],
};
const BOLD_PLAYED = [
  { lead: 2, cards: "2C AC JC 8C" },
  { lead: 3, cards: "AD JD 9D QD" },
  { lead: 3, cards: "KD 7D 8D 10D" },
  { lead: 3, cards: "KC 3C 7C 9C" },
  { lead: 3, cards: "QC AS 6C 5C" },
];
const R47_POS: Position = {
  seat: 2,
  trickNumber: 5,
  hand: "9S 2D 7S 6D 7D 2H 5D 4H 5H",
  played: [
    { lead: 3, cards: "2C AC 10C 8C" },
    { lead: 0, cards: "AD QD KD QS" },
    { lead: 0, cards: "AS 4S 6S 2S" },
    { lead: 0, cards: "KC 3C 4C 6C" },
  ],
  trick: [
    [0, "QC"],
    [1, "7C"],
  ],
  points: [13, 0, 0, 0],
};
const R51_POS: Position = {
  seat: 3,
  trickNumber: 4,
  hand: "5D 3S 3D 8S 4D 5H 2H AD QD 10D",
  played: [
    { lead: 2, cards: "2C 6C 10C 5C" },
    { lead: 0, cards: "AS 6S 7S QS" },
    { lead: 0, cards: "JS 4S 2S KS" },
  ],
  points: [13, 0, 0, 0],
};

const R48_POS: Position = {
  seat: 3,
  trickNumber: 10,
  hand: "KS 6C QS KC",
  played: [
    { lead: 3, cards: "2C 9C 3C AC" },
    { lead: 2, cards: "8S 6S AS 9S" },
    { lead: 0, cards: "JD 9D 10D 5D" },
    { lead: 0, cards: "JS 4S 7H 10S" },
    { lead: 0, cards: "AH 9H AD 8H" },
    { lead: 0, cards: "KH 6H QC 4H" },
    { lead: 0, cards: "QH 3H 2D 2H" },
    { lead: 0, cards: "JH 5H 3D 5C" },
    { lead: 0, cards: "10H 2S 4C 5S" },
  ],
  trick: [
    [0, "8D"],
    [1, "KD"],
    [2, "4D"],
  ],
  heartsBroken: true,
  points: [13, 0, 0, 0],
};
const R38_POS: Position = {
  seat: 3,
  trickNumber: 7,
  hand: "QS 8S 3S 10S JS 5D 6D",
  played: MOON_HISTORY,
  trick: [[2, "KS"]],
  heartsBroken: true,
  points: [0, 13, 0, 0],
};
/** Q♠ beats the 10♠ led; whether X could still overtake it depends on A♠/K♠ and the seat order. */
const QUEEN_TAKE = (played: string, trick: [number, string][], seat: number): Position => ({
  seat,
  trickNumber: 3,
  hand: "QS 3S 7D 8D 9D 10D JD 2D 3D 4D 5D",
  played: [
    { lead: 0, cards: "2C AC 3C 4C" },
    { lead: 1, cards: played },
  ],
  trick,
  heartsBroken: true,
  points: [0, 6, 0, 0],
});

const MOON: Case[] = [
  {
    id: "step 1a P7: Q♠ takes X's J♠ led to it when nothing else beats it (R53)",
    pos: {
      seat: 2,
      trickNumber: 7,
      hand: "QS 3S 7D 8D 9D 10D JD",
      played: [
        { lead: 0, cards: "2C AC 3C 4C" },
        { lead: 1, cards: "AS 2S 4S KS" },
        { lead: 1, cards: "KC 2H 5C 6C" },
        { lead: 1, cards: "QC 3H 7C 8C" },
        { lead: 1, cards: "JC 4H 9C 10C" },
        { lead: 1, cards: "AH 5D 5H 6H" },
      ],
      trick: [[1, "JS"]],
      heartsBroken: true,
      points: [0, 6, 0, 0],
    },
    expected: "QS",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 1a P7: K♠ still out, but X has already played, so Q♠ takes X's J♠ (R54)",
    pos: {
      seat: 2,
      trickNumber: 7,
      hand: "QS 3S 7D 8D 9D 10D JD",
      played: [
        { lead: 0, cards: "2C AC 3C 4C" },
        { lead: 1, cards: "AS 2S 4S 2D" },
        { lead: 1, cards: "KC 2H 5C 6C" },
        { lead: 1, cards: "QC 3H 7C 8C" },
        { lead: 1, cards: "JC 4H 9C 10C" },
        { lead: 1, cards: "AH 5D 5H 6H" },
      ],
      trick: [[1, "JS"]],
      heartsBroken: true,
      points: [0, 6, 0, 0],
    },
    expected: "QS",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 1a P7: X still to play, but A♠ and K♠ are played, so Q♠ takes the trick",
    pos: QUEEN_TAKE("AS 2S 4S KS", [[3, "10S"]], 0),
    expected: "QS",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "step 1b P7: X still to play and A♠/K♠ out, so no Q♠: the lowest spade",
    pos: QUEEN_TAKE("9D 2S 4S 6D", [[3, "10S"]], 0),
    expected: "3S",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "threat at 6 points: takes X's trick with Q♦ instead of ducking (R43)",
    pos: R43_POS,
    expected: "QD",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "5 points is no threat: ducks with 7♦, keeps A♦ (R44)",
    pos: {
      seat: 0,
      trickNumber: 4,
      hand: "3H 5D 3D 5C 4C 7D AC 8C 9C AD",
      played: [
        { lead: 0, cards: "2C KC 4D QC" },
        { lead: 1, cards: "JS AS KS AH" },
        { lead: 2, cards: "KH JH QH 6H" },
      ],
      trick: [
        [2, "KD"],
        [3, "10D"],
      ],
      heartsBroken: true,
      points: [0, 0, 5, 0],
    },
    expected: "7D",
    principle: "P1-DUCK",
  },
  {
    id: "bold threat: X won all 5 tricks with no points, so K♠ takes its J♠ (R45)",
    pos: {
      seat: 0,
      trickNumber: 6,
      hand: "KS 9S 4D 7S 10S 3H 3D 5H",
      played: BOLD_PLAYED,
      trick: [[3, "JS"]],
    },
    expected: "KS",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "4 straight tricks is not yet bold: ducks with 10♠ under J♠",
    pos: {
      seat: 0,
      trickNumber: 5,
      hand: "KS 9S 4D 7S 10S 3H 3D 5H 6C",
      played: BOLD_PLAYED.slice(0, 4),
      trick: [[3, "JS"]],
    },
    expected: "10S",
    principle: "P1-DUCK",
  },
  {
    id: "takes X's trick with Q♠ already in it (R46)",
    pos: {
      seat: 3,
      trickNumber: 5,
      hand: "4S 3S 6S 6C 9S 4D 5C AS KS",
      played: [
        { lead: 2, cards: "2C 10C AC 3C" },
        { lead: 0, cards: "KC JH 7C 9C" },
        { lead: 0, cards: "AH 9H 5H QH" },
        { lead: 0, cards: "KH 7H 3H 6H" },
      ],
      trick: [
        [0, "QS"],
        [1, "7S"],
        [2, "2S"],
      ],
      heartsBroken: true,
      points: [9, 0, 0, 0],
    },
    expected: "AS",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "discard 1a: X is winning, so no heart: the lowest pointless card (R47)",
    pos: R47_POS,
    expected: "2D",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "discard 1b: X cannot take the trick, so Q♠ goes on it (R48)",
    pos: R48_POS,
    expected: "QS",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "discard 1b: X cannot take the trick and no Q♠, so the highest heart (R49)",
    pos: {
      seat: 2,
      trickNumber: 5,
      hand: "8C 3C 7H QC 9H 9C AC KC JC",
      played: [
        { lead: 2, cards: "2C 6C 10C 5C" },
        { lead: 0, cards: "AS 6S 7S QS" },
        { lead: 0, cards: "JS 4S 2S KS" },
        { lead: 3, cards: "AD 9D KD 2D" },
      ],
      trick: [
        [3, "QD"],
        [0, "8D"],
        [1, "JD"],
      ],
      points: [13, 0, 0, 0],
    },
    expected: "9H",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "lead 1: the guard heart even when a higher heart is out (R50)",
    pos: {
      seat: 3,
      trickNumber: 9,
      hand: "QC 8C 10H 5C 7S",
      played: [
        { lead: 1, cards: "2C 3C AC KC" },
        { lead: 3, cards: "QD 8D JD AD" },
        { lead: 2, cards: "2D 6D 7D KD" },
        { lead: 1, cards: "2S 5S 3S KS" },
        { lead: 0, cards: "QS 9S KH 10S" },
        { lead: 0, cards: "AH 4C 3H 2H" },
        { lead: 0, cards: "QH 4S 4H 7H" },
        { lead: 0, cards: "JS 6S 3D AS" },
      ],
      heartsBroken: true,
      points: [20, 0, 0, 0],
    },
    expected: "10H",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "lead 1: hearts not broken, so the card fewest out cards beat (R51)",
    pos: R51_POS,
    expected: "AD",
    principle: "P7-MOON-GUARD",
  },
  {
    id: "two players hold points: no threat, ducks with 10♥ (R52)",
    pos: {
      seat: 1,
      trickNumber: 6,
      hand: "6D 5S 10H 7D 4H 3H 4C 6H",
      played: [
        { lead: 2, cards: "2C 6C 10C 5C" },
        { lead: 0, cards: "AS 6S 7S QS" },
        { lead: 0, cards: "JS 4S 2S KS" },
        { lead: 3, cards: "AD 9D KD 2D" },
        { lead: 3, cards: "QD 8D JD 9H" },
      ],
      trick: [
        [3, "2H"],
        [0, "AH"],
      ],
      heartsBroken: true,
      points: [13, 0, 0, 1],
    },
    expected: "10H",
    principle: "P1-DUCK",
  },
];

// ── Moon watch (#4137) ───────────────────────────────────────────────────────
const WATCH_PLAYED = [
  { lead: 0, cards: "2C AC 5C 4C" },
  { lead: 1, cards: "KC 3C 6C 2H" },
];
/** Seat 1 holds the only point and leads A♥; K♥ is the CPU's only heart that can beat seat 1's. */
const R56_POS: Position = {
  seat: 2,
  trickNumber: 3,
  hand: "KH 5H 3H 2D 4D 7D 9D 2S 4S 6S 8S",
  played: WATCH_PLAYED,
  trick: [[1, "AH"]],
  heartsBroken: true,
  points: [0, 1, 0, 0],
};
/** Seat 1 holds the only point and is winning with 9♦; the CPU is void in diamonds, A♥ its stopper. */
const R57_POS: Position = {
  seat: 2,
  trickNumber: 3,
  hand: "AH 6H 5H 3H 2S 4S 6S 8S 9S 10S JS",
  played: WATCH_PLAYED,
  trick: [[1, "9D"]],
  heartsBroken: true,
  points: [0, 1, 0, 0],
};

const WATCH: Case[] = [
  {
    id: "duck: keeps the stopper K♥ and ducks with 5♥ under X's A♥ from 1 point (R56)",
    pos: R56_POS,
    expected: "5H",
    principle: "P1-DUCK",
  },
  {
    id: "discard: keeps the stopper A♥ on X's trick, discards J♠ instead (R57)",
    pos: R57_POS,
    expected: "JS",
    principle: "P6-DISCARD",
  },
  {
    id: "no forced take below the fight threshold: ducks with 4♦, keeps K♦ (R58)",
    pos: {
      seat: 2,
      trickNumber: 3,
      hand: "KD 4D 2S 4S 6S 8S 9S 10S AH 5H 3H",
      played: WATCH_PLAYED,
      trick: [[1, "9D"]],
      heartsBroken: true,
      points: [0, 1, 0, 0],
    },
    expected: "4D",
    principle: "P1-DUCK",
  },
  {
    id: "two point-holders: no watch, ducks with K♥ (R59)",
    pos: {
      seat: 2,
      trickNumber: 4,
      hand: "KH 8H 7H 2D 7D 9D 2S 4S 6S 8S",
      played: [...WATCH_PLAYED, { lead: 1, cards: "6D 4D KD 3H" }],
      trick: [
        [3, "AH"],
        [0, "4H"],
        [1, "6H"],
      ],
      heartsBroken: true,
      points: [0, 1, 0, 1],
    },
    expected: "KH",
    principle: "P1-DUCK",
  },
  {
    id: "two point-holders: no watch, the stopper A♥ is discarded as usual",
    pos: { ...R57_POS, points: [1, 1, 0, 0] },
    expected: "AH",
    principle: "P6-DISCARD",
  },
  {
    id: "X cannot take the trick: A♥ goes as usual (a point to anyone else ends the watch)",
    pos: {
      ...R57_POS,
      seat: 0,
      trick: [
        [1, "9D"],
        [2, "KD"],
        [3, "3D"],
      ],
    },
    expected: "AH",
    principle: "P6-DISCARD",
  },
  {
    id: "another heart can also beat X's hearts: K♥ is no stopper, so it ducks with K♥",
    pos: { ...R56_POS, hand: "KH QH 3H 2D 4D 7D 9D 2S 4S 6S 8S" },
    expected: "KH",
    principle: "P1-DUCK",
  },
  {
    id: "the fight threshold is unchanged: at 6 points P7 plays its lowest heart under A♥",
    pos: { ...R56_POS, points: [0, 6, 0, 0] },
    expected: "3H",
    principle: "P7-MOON-GUARD",
  },
];

const ALL = [...LEAD, ...FOLLOW, ...DISCARD, ...MOON, ...WATCH];

let rng: jest.Mock;
beforeEach(() => {
  rng = jest.fn(() => 0.5);
  setRng(rng);
});
afterEach(() => {
  expect(rng).not.toHaveBeenCalled();
  setRng(Math.random);
});

describe.each([
  ["Leading", LEAD],
  ["Following", FOLLOW],
  ["Discarding", DISCARD],
  ["Moon threat", MOON],
  ["Moon watch", WATCH],
])("conservative CPU — %s (§2.4)", (_label, cases) => {
  it.each(cases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const state = positionState(c.pos);
    const d = choosePlay(state, c.pos.seat);
    expect(name(d.card)).toBe(c.expected);
    expect(d.principle).toBe(c.principle);
    expect(d.reason).toMatch(/\S/);
  });
});

describe("conservative CPU — invariants", () => {
  it("plays the only legal card with no principle", () => {
    const state = positionState({ seat: 0, trickNumber: 1, hand: "2C 3C KH QS AS" });
    expect(choosePlay(state, 0)).toMatchObject({
      card: { suit: "clubs", rank: 2 },
      principle: null,
    });
  });

  // A fixed, non-sorted reordering: deterministic, so the test is too.
  const shuffle = (h: Card[]): Card[] =>
    h
      .map((c, i) => [(i * 7) % h.length, c] as const)
      .sort((a, b) => a[0] - b[0])
      .map(([, c]) => c);
  const key = (c: Card): number =>
    "CDSH".indexOf(name(c).slice(-1)) * 20 + (c.rank === 1 ? 14 : c.rank);
  const orders: [string, (h: Card[]) => Card[]][] = [
    ["ascending", (h) => [...h].sort((a, b) => key(a) - key(b))],
    ["descending", (h) => [...h].sort((a, b) => key(b) - key(a))],
    ["shuffled", shuffle],
  ];

  it.each(ALL.map((c) => [c.id, c] as const))("hand order never changes the card: %s", (_id, c) => {
    const base = positionState(c.pos);
    const results = orders.map(([, order]) =>
      choosePlay(withHandOrder(base, c.pos.seat, order), c.pos.seat)
    );
    for (const r of results) {
      expect(name(r.card)).toBe(c.expected);
      expect(r.principle).toBe(c.principle);
    }
  });

  it.each(ALL.map((c) => [c.id, c] as const))("never returns an illegal card: %s", (_id, c) => {
    const state = positionState(c.pos);
    const legal = getValidPlays(state, c.pos.seat).map(name);
    expect(legal).toContain(name(choosePlay(state, c.pos.seat).card));
  });

  it("is what selectCardToPlay plays for the conservative persona", () => {
    for (const c of ALL) {
      const state: HeartsState = positionState(c.pos);
      const hand = [...state.playerHands[c.pos.seat]!];
      const card = selectCardToPlay(
        hand,
        [...state.currentTrick],
        state,
        c.pos.seat,
        "conservative"
      );
      expect(name(card)).toBe(c.expected);
    }
  });
});

describe("conservative CPU — moon threat judged from its own view (#4125)", () => {
  const DECK = ["C", "D", "S", "H"].flatMap((suit) =>
    ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"].map((r) => r + suit)
  );
  const seen = (p: Position): Set<string> =>
    new Set([
      ...p.hand.split(/\s+/),
      ...(p.played ?? []).flatMap((t) => t.cards.split(/\s+/)),
      ...(p.trick ?? []).map(([, c]) => c),
    ]);

  /** The position with the unseen cards dealt to the other seats, in `order`. */
  function withOthers(p: Position, order: (cs: string[]) => string[]): HeartsState {
    const base = positionState(p);
    const held = seen(p);
    const unseen = order(DECK.filter((c) => !held.has(c)));
    const inTrick = new Set((p.trick ?? []).map(([seat]) => seat));
    const playerHands = base.playerHands.map((h) => [...h]);
    let i = 0;
    for (const seat of [0, 1, 2, 3].filter((s) => s !== p.seat)) {
      const n = 13 - (p.trickNumber - 1) - (inTrick.has(seat) ? 1 : 0);
      playerHands[seat] = unseen.slice(i, i + n).map(card);
      i += n;
    }
    expect(i).toBe(unseen.length);
    return { ...base, playerHands };
  }

  const deals: [string, (cs: string[]) => string[]][] = [
    ["in deck order", (cs) => cs],
    ["reversed", (cs) => [...cs].reverse()],
    ["interleaved", (cs) => [...cs.filter((_, i) => i % 2 === 0), ...cs.filter((_, i) => i % 2)]],
  ];

  it.each([
    ["R38", R38_POS, "3S"],
    ["R43", R43_POS, "QD"],
    ["R47", R47_POS, "2D"],
    ["R48", R48_POS, "QS"],
    ["R51", R51_POS, "AD"],
  ] as const)("%s: the same card whatever the other seats hold", (_id, pos, expected) => {
    for (const [, order] of deals) {
      const d = choosePlay(withOthers(pos, order), pos.seat);
      expect(name(d.card)).toBe(expected);
      expect(d.principle).toBe("P7-MOON-GUARD");
    }
  });

  it("never counts itself as a threat: holding every point, it plays as usual", () => {
    // R43 with the six points on the CPU's own seat: no threat, so it ducks.
    const d = choosePlay(positionState({ ...R43_POS, points: [0, 0, 0, 6] }), R43_POS.seat);
    expect(name(d.card)).toBe("3D");
    expect(d.principle).toBe("P1-DUCK");
  });

  it("never counts its own bold run as a threat: having won the first 5 tricks, it ducks", () => {
    // Seat 3 won every trick of BOLD_PLAYED; here seat 3 is the CPU, following J♠.
    const pos: Position = {
      seat: 3,
      trickNumber: 6,
      hand: "KS 9S 4D 7S 10S 3H 3D 5H",
      played: BOLD_PLAYED,
      trick: [[0, "JS"]],
    };
    const d = choosePlay(positionState(pos), 3);
    expect(name(d.card)).toBe("10S");
    expect(d.principle).toBe("P1-DUCK");
  });

  it("each CPU seat answers the same threat on its own", () => {
    // Seat 3's bold run (R45), seen from seats 0, 1 and 2 in turn: each, alone
    // in the trick after seat 3, takes it.
    for (const seat of [0, 1, 2]) {
      const pos: Position = {
        seat,
        trickNumber: 6,
        hand: "KS 9S 4D 7S 10S 3H 3D 5H",
        played: BOLD_PLAYED,
        trick: [[3, "JS"]],
      };
      const d = choosePlay(positionState(pos), seat);
      expect(name(d.card)).toBe("KS");
      expect(d.principle).toBe("P7-MOON-GUARD");
    }
  });

  it.each([
    ["R56", R56_POS, "5H", "P1-DUCK"],
    ["R57", R57_POS, "JS", "P6-DISCARD"],
  ] as const)(
    "moon watch %s: the same card whatever the other seats hold (#4137)",
    (_id, pos, expected, principle) => {
      for (const [, order] of deals) {
        const d = choosePlay(withOthers(pos, order), pos.seat);
        expect(name(d.card)).toBe(expected);
        expect(d.principle).toBe(principle);
      }
    }
  );

  it("never watches itself: holding the only point, it discards A♥ as usual (#4137)", () => {
    const d = choosePlay(positionState({ ...R57_POS, points: [0, 0, 1, 0] }), R57_POS.seat);
    expect(name(d.card)).toBe("AH");
    expect(d.principle).toBe("P6-DISCARD");
  });

  it("each CPU seat keeps its own stopper on the same watch (#4137)", () => {
    // Seat 1 on watch leads A♥; seats 2, 3 and 0 in turn each hold K♥ as their
    // only stopper, and each ducks with 5♥ on its own.
    for (const seat of [2, 3, 0]) {
      const trick: [number, string][] = [[1, "AH"]];
      if (seat !== 2) trick.push([2, "2D"]);
      if (seat === 0) trick.push([3, "3D"]);
      const pos: Position = { ...R56_POS, seat, hand: "KH 5H 3H 4D 7D 9D 2S 4S 6S 8S JS", trick };
      const d = choosePlay(positionState(pos), seat);
      expect(name(d.card)).toBe("5H");
      expect(d.principle).toBe("P1-DUCK");
    }
  });
});
