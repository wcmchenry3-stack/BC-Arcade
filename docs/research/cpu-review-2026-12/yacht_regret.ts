// Replays the dev Yacht games and scores every CPU hold/category decision
// against the exact oracle (λ = 1). Also computes, per decision, the loss the
// Hard tier's bounded softmax is *expected* to make, so live play can be
// compared with the designed slip rate.
import { readFileSync, writeFileSync } from "node:fs";
import {
  CATEGORIES,
  newGame,
  roll,
  score,
  type Category,
} from "../../../frontend/src/game/yacht/engine";
import {
  TIERS,
  scoreHolds,
  scoreCategories,
} from "../../../frontend/src/game/yacht/ai";
import type { GameState } from "../../../frontend/src/game/yacht/types";

const SCRATCH = process.env.CPU_REVIEW_DATA ?? "."; // where the exported games are, and results go
const hard = TIERS.hard;

export interface Turn {
  seat: number;
  round: number;
  rolls: { dice: number[]; mask: number }[];
  cat: number;
  ro: number;
}
export interface Game {
  n: number;
  outcome: string;
  turns: Turn[];
}

export function parseGames(path = `${SCRATCH}/yacht_games.txt`): Game[] {
  return readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const [n, outcome, body] = line.split("|");
      const turns = body!.split(";").map((tok) => {
        const m = /^(\d)(\d+):([^>]+)>(\d+)(?:!(\d+))?$/.exec(tok);
        if (!m) throw new Error(`bad token ${tok}`);
        const rolls = m[3]!.split(",").map((r) => {
          const [d, mask] = r.split(".");
          return {
            dice: d!.split("").map(Number),
            mask: mask ? Number(mask) : 0,
          };
        });
        return {
          seat: Number(m[1]),
          round: Number(m[2]),
          rolls,
          cat: Number(m[4]),
          ro: m[5] ? Number(m[5]) : 0,
        };
      });
      return { n: Number(n), outcome: outcome!, turns };
    });
}

/** Expected loss of a softmax-within-maxLoss pick over `values` (excluding some). */
function expectedSoftmaxLoss(
  values: number[],
  excluded: (i: number) => boolean,
): number {
  let top = -Infinity;
  values.forEach((v, i) => {
    if (!excluded(i) && v > top) top = v;
  });
  let wsum = 0,
    lsum = 0;
  values.forEach((v, i) => {
    if (excluded(i) || top - v > hard.maxLoss) return;
    const w = Math.exp((v - top) / hard.temperature);
    wsum += w;
    lsum += w * (top - v);
  });
  return lsum / wsum;
}

const sortKey = (a: readonly number[]) => [...a].sort().join("");
const maskToHeld = (mask: number) =>
  [0, 1, 2, 3, 4].map((i) => ((mask >> i) & 1) === 1);
const upperSum = (s: GameState) =>
  (["ones", "twos", "threes", "fours", "fives", "sixes"] as Category[]).reduce(
    (a, c) => a + (s.scores[c] ?? 0),
    0,
  );

export interface Decision {
  game: number;
  round: number;
  type: "hold" | "category";
  seat: number;
  rollNo: number;
  dice: string;
  chosen: string;
  best: string;
  loss: number;
  expLoss: number;
  secondGap: number;
  upper: number;
  open: string;
}

export function replay(
  g: Game,
  onDecision?: (d: Decision) => void,
  onTurnStart?: (states: GameState[], t: Turn) => void,
) {
  const states: GameState[] = [newGame(), newGame()];
  const issues: string[] = [];
  for (const t of g.turns) {
    if (onTurnStart) onTurnStart(states, t);
    let s = states[t.seat]!;
    if (s.round !== t.round) {
      issues.push(
        `g${g.n} seat${t.seat} round mismatch state=${s.round} rec=${t.round}`,
      );
    }
    const isCpu = t.seat === 1;
    const rolls = isCpu
      ? t.rolls
      : [{ dice: t.rolls[t.rolls.length - 1]!.dice, mask: 0 }];
    for (let k = 0; k < rolls.length; k++) {
      const r = rolls[k]!;
      if (k > 0) {
        // validate kept dice unchanged
        for (let i = 0; i < 5; i++)
          if ((r.mask >> i) & 1 && s.dice[i] !== r.dice[i])
            issues.push(`g${g.n} r${t.round} seat${t.seat} kept die changed`);
      }
      // hold decision made after roll k-1 (the mask going into roll k)
      if (k > 0 && isCpu && t.ro === 0) {
        const holds = scoreHolds(s, 1);
        const kept = r.dice.filter((_, i) => (r.mask >> i) & 1);
        const ci = holds.findIndex((h) => sortKey(h.kept) === sortKey(kept));
        const vals = holds.map((h) => h.value);
        const bi = vals.indexOf(Math.max(...vals));
        const sorted = [...vals].sort((a, b) => b - a);
        onDecision?.({
          game: g.n,
          round: t.round,
          type: "hold",
          seat: 1,
          rollNo: k,
          dice: s.dice.join(""),
          chosen: sortKey(kept) || "-",
          best: sortKey(holds[bi]!.kept) || "-",
          loss: vals[bi]! - vals[ci]!,
          expLoss: expectedSoftmaxLoss(vals, (i) => holds[i]!.dominated),
          secondGap: sorted[0]! - sorted[1]!,
          upper: upperSum(s),
          open: CATEGORIES.filter((c) => s.scores[c] == null).length + "",
        });
      }
      s = roll(
        s,
        k === 0 ? [false, false, false, false, false] : maskToHeld(r.mask),
        { dice: r.dice },
      );
    }
    // stop decision: CPU ended before roll 3 → it chose "keep all"
    if (isCpu && t.ro === 0 && rolls.length < 3) {
      const holds = scoreHolds(s, 1);
      const ci = holds.findIndex((h) => h.kept.length === 5);
      const vals = holds.map((h) => h.value);
      const bi = vals.indexOf(Math.max(...vals));
      const sorted = [...vals].sort((a, b) => b - a);
      onDecision?.({
        game: g.n,
        round: t.round,
        type: "hold",
        seat: 1,
        rollNo: rolls.length,
        dice: s.dice.join(""),
        chosen: "stop",
        best:
          holds[bi]!.kept.length === 5
            ? "stop"
            : sortKey(holds[bi]!.kept) || "-",
        loss: vals[bi]! - vals[ci]!,
        expLoss: expectedSoftmaxLoss(vals, (i) => holds[i]!.dominated),
        secondGap: sorted[0]! - sorted[1]!,
        upper: upperSum(s),
        open: "",
      });
    }
    const cat = CATEGORIES[t.cat]!;
    {
      const opts = scoreCategories(s, 1);
      const vals = opts.map((o) => o.value);
      const bi = vals.indexOf(Math.max(...vals));
      const ci = opts.findIndex((o) => o.category === cat);
      const sorted = [...vals].sort((a, b) => b - a);
      onDecision?.({
        game: g.n,
        round: t.round,
        type: "category",
        seat: t.seat,
        rollNo: rolls.length,
        dice: s.dice.join(""),
        chosen: cat,
        best: opts[bi]!.category,
        loss: ci < 0 ? NaN : vals[bi]! - vals[ci]!,
        expLoss: expectedSoftmaxLoss(vals, () => false),
        secondGap: sorted.length > 1 ? sorted[0]! - sorted[1]! : Infinity,
        upper: upperSum(s),
        open: CATEGORIES.filter((c) => s.scores[c] == null).join(","),
      });
    }
    states[t.seat] = score(s, cat);
  }
  return { states, issues };
}

if (process.argv[1]?.endsWith("yacht_regret.ts")) {
  const games = parseGames();
  const decisions: Decision[] = [];
  const allIssues: string[] = [];
  const finals: {
    n: number;
    outcome: string;
    human: number;
    cpu: number;
    complete: boolean;
    cpuUpper: number;
  }[] = [];
  const skipped: number[] = [];
  for (const g of games) {
    // A game resumed mid-way (game 22 in the review export) lacks its early
    // turns; replaying it from empty scorecards gives wrong oracle states.
    if (g.turns.length === 0 || g.turns[0]!.round !== 1) {
      skipped.push(g.n);
      continue;
    }
    const { states, issues } = replay(g, (d) => decisions.push(d));
    allIssues.push(...issues);
    finals.push({
      n: g.n,
      outcome: g.outcome,
      human: states[0]!.total_score,
      cpu: states[1]!.total_score,
      complete: states[0]!.game_over && states[1]!.game_over,
      cpuUpper: states[1]!.upper_subtotal,
    });
  }
  writeFileSync(`${SCRATCH}/yacht_decisions.json`, JSON.stringify(decisions));
  writeFileSync(`${SCRATCH}/yacht_finals.json`, JSON.stringify(finals));
  // outcome consistency
  const bad = finals.filter(
    (f) =>
      f.complete &&
      ((f.outcome === "win" && !(f.human > f.cpu)) ||
        (f.outcome === "loss" && !(f.human < f.cpu)) ||
        (f.outcome === "push" && f.human !== f.cpu)),
  );
  console.log(
    "games",
    games.length,
    "skipped (incomplete)",
    skipped,
    "complete",
    finals.filter((f) => f.complete).length,
    "issues",
    allIssues.length,
    allIssues.slice(0, 5),
    "outcome mismatches",
    bad.length,
  );
  const summarize = (label: string, ds: Decision[]) => {
    const n = ds.length,
      mean = ds.reduce((a, d) => a + d.loss, 0) / n,
      exp = ds.reduce((a, d) => a + d.expLoss, 0) / n;
    const b = (lo: number, hi: number) =>
      ds.filter((d) => d.loss > lo && d.loss <= hi).length;
    console.log(
      `${label}: n=${n} mean=${mean.toFixed(3)} expected(Hard softmax)=${exp.toFixed(3)} optimal=${ds.filter((d) => d.loss <= 1e-9).length} (0,1]=${b(1e-9, 1)} (1,3]=${b(1, 3)} (3,5]=${b(3, 5)} >5=${b(5, 1e9)} max=${Math.max(...ds.map((d) => d.loss)).toFixed(2)}`,
    );
  };
  const cpu = decisions.filter((d) => d.seat === 1);
  summarize(
    "CPU hold",
    cpu.filter((d) => d.type === "hold"),
  );
  summarize(
    "CPU hold roll1",
    cpu.filter((d) => d.type === "hold" && d.rollNo === 1),
  );
  summarize(
    "CPU hold roll2",
    cpu.filter((d) => d.type === "hold" && d.rollNo === 2),
  );
  summarize(
    "CPU category",
    cpu.filter((d) => d.type === "category"),
  );
  summarize(
    "Human category",
    decisions.filter((d) => d.seat === 0 && d.type === "category"),
  );
}
