// Rebuilds the dev Hearts hands, re-runs the Conservative CPU on every CPU
// decision (determinism check), and dissects the moon hands.
import { readFileSync, writeFileSync } from "node:fs";
import {
  commitPass,
  dealGame,
  playCard,
  getValidPlays,
} from "../../../frontend/src/game/hearts/engine";
import { decodeCards } from "../../../frontend/src/game/hearts/replay";
import { choosePass } from "../../../frontend/src/game/hearts/conservative/pass";
import { choosePlay } from "../../../frontend/src/game/hearts/conservative/play";
import type {
  Card,
  HeartsState,
  PassDirection,
} from "../../../frontend/src/game/hearts/types";

const SCRATCH = process.env.CPU_REVIEW_DATA ?? "."; // where the exported games are, and results go
const DIRS: PassDirection[] = ["left", "right", "across", "none"];
const OFFS = [1, 3, 2, 0];
const code = (c: Card) =>
  `${"A23456789TJQK"[c.rank - 1] ?? c.rank}${c.suit[0]!.toUpperCase()}`;
const rv = (c: Card) => (c.rank === 1 ? 14 : c.rank);
const eq = (a: Card, b: Card) => a.rank === b.rank && a.suit === b.suit;
const isQS = (c: Card) => c.suit === "spades" && c.rank === 12;
const pts = (c: Card) => (c.suit === "hearts" ? 1 : isQS(c) ? 13 : 0);

const lines = readFileSync(`${SCRATCH}/hearts_events.txt`, "utf8")
  .trim()
  .split("\n")
  .map((l) => {
    const [g, i, name, json] = l.split("|");
    return { g: Number(g), i: Number(i), name: name!, data: JSON.parse(json!) };
  });

interface HandOut {
  game: number;
  hand: number;
  dir: string;
  deltas: number[];
  moon: number | null;
  passMismatch: number;
  playMismatch: number;
  cpuPlays: number;
  humanReceived: string;
  humanReceivedHigh: number;
  humanStartHearts: number;
  humanHighHeartsAfterPass: number;
  humanTopSpades: string;
  threatTrick: number | null;
  stopChances: {
    trick: number;
    seat: number;
    played: string;
    couldWinWith: string;
    trickPts: number;
    principle: string;
  }[];
  heartsFedToHuman: number;
  qsTaker: number | null;
}
const out: HandOut[] = [];
const principleCounts: Record<string, number> = {};

for (const op of lines.filter((l) => l.name === "hand_opened")) {
  const played = lines.find(
    (l) => l.g === op.g && l.name === "hand_played" && l.data.h === op.data.h,
  );
  if (!played || (played.data.c as string).length !== 104 || played.data.n)
    continue;
  const d = op.data.d as number;
  let s: HeartsState = dealGame("conservative");
  const hands = (op.data.c as string[]).map(decodeCards);
  s = {
    ...s,
    phase: d === 3 ? "playing" : "passing",
    handNumber: op.data.h,
    passDirection: DIRS[d]!,
    playerHands: hands,
    handScores: [0, 0, 0, 0],
    wonCards: [[], [], [], []],
    currentTrick: [],
    heartsBroken: false,
    tricksPlayedInHand: 0,
  };
  let passMismatch = 0;
  let humanReceived: Card[] = [];
  if (d !== 3) {
    const p = (op.data.p as string[]).map(decodeCards);
    for (let seat = 1; seat <= 3; seat++) {
      const mine = choosePass(hands[seat]!, DIRS[d]!).cards;
      if (!(
        mine.length === 3 && mine.every((c) => p[seat]!.some((x) => eq(x, c)))
      ))
        passMismatch++;
    }
    s = { ...s, passSelections: p };
    const from = (0 - OFFS[d]! + 4) % 4;
    humanReceived = p[from]!;
  }
  s = commitPass(s);
  const humanHand = s.playerHands[0]!;
  const plays = decodeCards(played.data.c as string);
  let playMismatch = 0,
    cpuPlays = 0,
    threatTrick: number | null = null,
    heartsFed = 0,
    qsTaker: number | null = null;
  const stopChances: HandOut["stopChances"] = [];
  const taken = [0, 0, 0, 0];
  for (let k = 0; k < 52; k++) {
    const seat = s.currentPlayerIndex;
    const card = plays[k]!;
    const trickNo = Math.floor(k / 4) + 1;
    if (seat !== 0) {
      const legal = getValidPlays(s, seat);
      const dec = choosePlay(s, seat);
      cpuPlays++;
      principleCounts[dec.principle ?? "forced"] =
        (principleCounts[dec.principle ?? "forced"] ?? 0) + 1;
      if (!eq(dec.card, card)) playMismatch++;
      // stop chance: human currently winning a trick, CPU could beat the winning card (led suit), and the
      // trick already has points or the CPU's card choice would add... we track: before the moon threat,
      // CPU held a card that beats the human's winning card, the trick has points, but it ducked.
      const trick = s.currentTrick;
      if (trick.length > 0) {
        const led = trick[0]!.card.suit;
        let w = trick[0]!;
        for (const t of trick)
          if (t.card.suit === led && rv(t.card) > rv(w.card)) w = t;
        const trickPts = trick.reduce((a, t) => a + pts(t.card), 0);
        const allPtsToHuman = taken[1]! + taken[2]! + taken[3]! === 0;
        if (w.playerIndex === 0 && allPtsToHuman && trickPts > 0) {
          const beaters = legal.filter(
            (c) => c.suit === led && rv(c) > rv(w.card) && !isQS(c),
          );
          const playedWins = card.suit === led && rv(card) > rv(w.card);
          if (beaters.length > 0 && !playedWins)
            stopChances.push({
              trick: trickNo,
              seat,
              played: code(card),
              couldWinWith: beaters.map(code).join(""),
              trickPts,
              principle: dec.principle ?? "forced",
            });
        }
        if (w.playerIndex === 0 && card.suit !== led && pts(card) > 0)
          heartsFed += card.suit === "hearts" ? 1 : 0;
      }
    }
    s = playCard(s, seat, card);
    if (s.currentTrick.length === 0 && s.tricksPlayedInHand === trickNo) {
      // trick just completed
      for (let p = 0; p < 4; p++) taken[p] = s.handScores[p]!;
      if (
        threatTrick === null &&
        taken[0]! >= 10 &&
        taken[1]! + taken[2]! + taken[3]! === 0
      )
        threatTrick = trickNo;
    }
  }
  for (let p = 0; p < 4; p++) if (s.wonCards[p]!.some(isQS)) qsTaker = p;
  const moon = taken.findIndex((x) => x === 26);
  out.push({
    game: op.g,
    hand: op.data.h,
    dir: DIRS[d]!,
    deltas: taken,
    moon: moon >= 0 ? moon : null,
    passMismatch,
    playMismatch,
    cpuPlays,
    humanReceived: humanReceived.map(code).join(" "),
    humanReceivedHigh: humanReceived.filter(
      (c) =>
        (c.suit === "hearts" && rv(c) >= 11) ||
        (c.suit === "spades" && rv(c) >= 12),
    ).length,
    humanStartHearts: hands[0]!.filter((c) => c.suit === "hearts").length,
    humanHighHeartsAfterPass: humanHand.filter(
      (c) => c.suit === "hearts" && rv(c) >= 11,
    ).length,
    humanTopSpades: humanHand
      .filter((c) => c.suit === "spades" && rv(c) >= 12)
      .map(code)
      .join(""),
    threatTrick,
    stopChances,
    heartsFedToHuman: heartsFed,
    qsTaker,
  });
}

writeFileSync(`${SCRATCH}/hearts_hands.json`, JSON.stringify(out, null, 1));
const moons = out.filter((h) => h.moon === 0);
console.log(
  `hands=${out.length} moonsByHuman=${moons.length} moonsByCpu=${out.filter((h) => h.moon !== null && h.moon !== 0).length}`,
);
console.log(
  `determinism: pass mismatches=${out.reduce((a, h) => a + h.passMismatch, 0)} / ${out.filter((h) => h.dir !== "none").length * 3}; play mismatches=${out.reduce((a, h) => a + h.playMismatch, 0)} / ${out.reduce((a, h) => a + h.cpuPlays, 0)}`,
);
console.log("principles", principleCounts);
const nonMoon = out.filter((h) => h.moon === null);
const avg = (xs: number[]) =>
  (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2);
console.log(
  `non-moon hands=${nonMoon.length}: human avg pts=${avg(nonMoon.map((h) => h.deltas[0]!))}, CPU avg pts=${avg(nonMoon.flatMap((h) => h.deltas.slice(1)))}; Q♠ taken by human ${nonMoon.filter((h) => h.qsTaker === 0).length}x, by CPUs ${nonMoon.filter((h) => h.qsTaker !== 0).length}x`,
);
for (const h of out) {
  console.log(
    `g${h.game} h${h.hand} ${h.dir.padEnd(6)} moon=${h.moon === 0 ? "HUMAN" : (h.moon ?? "-")} pts=${h.deltas.join(",")} recv=[${h.humanReceived}] recvHigh=${h.humanReceivedHigh} startHearts=${h.humanStartHearts} highHeartsAfterPass=${h.humanHighHeartsAfterPass} topSpades=${h.humanTopSpades || "-"} threatAt=${h.threatTrick ?? "-"} stopChances=${h.stopChances.length ? JSON.stringify(h.stopChances) : "0"} fed=${h.heartsFedToHuman}`,
  );
}
