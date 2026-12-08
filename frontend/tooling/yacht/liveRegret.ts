/**
 * Live Yacht EV-loss (#4127): grades the computer's recorded decisions
 * against the exact oracle (lambda = 1), per difficulty. Pure functions; the CLI is
 * tools/sim/yacht-live-regret.ts, the export is documented in docs/TESTING.md.
 *
 * Replay: every computer turn (seat 1) of a game is rebuilt through the
 * engine from the recorded dice. A hold decision is the mask going into roll
 * k (k = 2, 3), a "stop" is a turn that ended after roll 1 or 2 (it kept all
 * five), and a category decision is the final scoring choice.
 *
 * Three numbers per decision:
 *   loss        oracle value of the best option minus the chosen one (lambda = 1)
 *   tierLoss    the same against the tier's OWN values (foresight of the tier);
 *               this is what maxLoss caps, so it is the error check
 *   expLoss     the oracle loss the tier's softmax is expected to make at this
 *               exact position (so live play can be compared with the design)
 */

import { CATEGORIES, newGame, roll, score, type Category } from "../../src/game/yacht/engine";
import { TIERS, scoreCategories, scoreHolds } from "../../src/game/yacht/ai";
import type { AiDifficulty, GameState } from "../../src/game/yacht/types";

export const DIFFICULTIES: readonly AiDifficulty[] = ["easy", "medium", "hard"];

export interface Roll {
  dice: number[];
  /** Hold mask going into this roll (bit i = die i kept); 0 for the first roll. */
  mask: number;
}

export interface Turn {
  seat: number;
  round: number;
  rolls: Roll[];
  /** Category index (CATEGORIES). */
  cat: number;
  /** Rolls played before the app was killed and so missing from `rolls`. */
  ro: number;
}

export interface Game {
  n: number;
  outcome: string;
  difficulty: AiDifficulty;
  /** True when the line had no difficulty field and the default was used. */
  difficultyDefaulted?: boolean;
  turns: Turn[];
}

export interface Decision {
  game: number;
  difficulty: AiDifficulty;
  round: number;
  type: "hold" | "category";
  /** Roll the hold followed (1 or 2); for a category, rolls used. */
  rollNo: number;
  dice: string;
  chosen: string;
  best: string;
  loss: number;
  tierLoss: number;
  expLoss: number;
  scorecard: string;
}

export interface RecordedEvent {
  type?: string;
  data: {
    r: number;
    rolls: ([number[]] | [number[], number])[];
    s: [number, number];
    ro?: number;
    actor?: { seat: number; kind: string };
  };
}

const TOKEN = /^(\d)(\d+):([^>]+)>(\d+)(?:!(\d+))?$/;

/**
 * The compact export: one line per game, `n|outcome|difficulty|turns` (a
 * three-field line `n|outcome|turns` takes `defaultDifficulty`). A turn is
 * `<seat><round>:<rolls>><category index>[!<ro>]`; the computer's turns keep
 * every roll as `ddddd[.mask]`, the human's only the final dice.
 */
export function parseExport(text: string, defaultDifficulty: AiDifficulty = "hard"): Game[] {
  const games: Game[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim().replace(/^"|"$/g, ""); // tolerate a quoted CSV cell
    if (!line) continue;
    const parts = line.split("|");
    if (parts.length !== 3 && parts.length !== 4) {
      throw new Error(`bad game line: ${line.slice(0, 60)}`);
    }
    const difficulty = (parts.length === 4 ? parts[2]! : defaultDifficulty) as AiDifficulty;
    if (!DIFFICULTIES.includes(difficulty)) throw new Error(`unknown difficulty "${difficulty}"`);
    const body = parts[parts.length - 1]!;
    const turns = body.split(";").map((tok) => {
      const m = TOKEN.exec(tok);
      if (!m) throw new Error(`bad turn token ${tok}`);
      const rolls = m[3]!.split(",").map((r) => {
        const [d, mask] = r.split(".");
        return { dice: d!.split("").map(Number), mask: mask ? Number(mask) : 0 };
      });
      return {
        seat: Number(m[1]),
        round: Number(m[2]),
        rolls,
        cat: Number(m[4]),
        ro: m[5] ? Number(m[5]) : 0,
      };
    });
    games.push({
      n: Number(parts[0]),
      outcome: parts[1] || "unknown",
      difficulty,
      difficultyDefaulted: parts.length === 3,
      turns,
    });
  }
  return games;
}

/** Build a Game from recorded `turn_completed` events (the shape of the test fixture). */
export function gameFromEvents(
  n: number,
  events: readonly RecordedEvent[],
  difficulty: AiDifficulty,
  outcome = "unknown"
): Game {
  const turns = events.map((e) => ({
    seat: e.data.actor?.seat ?? 0,
    round: e.data.r,
    rolls: e.data.rolls.map((r) => ({
      dice: [...r[0]],
      mask: r.length > 1 ? (r[1] as number) : 0,
    })),
    cat: e.data.s[0],
    ro: e.data.ro ?? 0,
  }));
  return { n, outcome, difficulty, turns };
}

/** Why a game cannot be graded, or null. */
export function skipReason(g: Game): string | null {
  // A human turn with ro still records its final dice, so it replays; a computer turn with ro lacks rolls.
  if (g.turns.some((t) => t.seat === 1 && t.ro > 0))
    return "resumed (computer turn missing rolls, ro)";
  for (const seat of [0, 1]) {
    const rounds = g.turns.filter((t) => t.seat === seat).map((t) => t.round);
    if (rounds.length === 0) return `seat ${seat} has no turns`;
    if (rounds.some((r, i) => r !== i + 1)) return `seat ${seat} rounds do not run 1..n`;
  }
  return null;
}

const sortKey = (a: readonly number[]) => [...a].sort().join("");
const maskToHeld = (mask: number) => [0, 1, 2, 3, 4].map((i) => ((mask >> i) & 1) === 1);

/**
 * Oracle loss the tier's softmax is expected to make: the draw follows the
 * tier's own values (within maxLoss of its best, excluding `excluded`), the
 * loss is measured on the oracle's values.
 */
export function expectedOracleLoss(
  tierValues: readonly number[],
  oracleValues: readonly number[],
  tier: { temperature: number; maxLoss: number },
  excluded: (i: number) => boolean = () => false,
  oracleExcluded: (i: number) => boolean = excluded
): number {
  let top = -Infinity;
  let oracleTop = -Infinity;
  tierValues.forEach((v, i) => {
    if (!excluded(i) && v > top) top = v;
  });
  oracleValues.forEach((v, i) => {
    if (!oracleExcluded(i) && v > oracleTop) oracleTop = v;
  });
  let wsum = 0;
  let lsum = 0;
  tierValues.forEach((v, i) => {
    if (excluded(i) || top - v > tier.maxLoss) return;
    const w = tier.temperature <= 0 ? (v === top ? 1 : 0) : Math.exp((v - top) / tier.temperature);
    wsum += w;
    lsum += w * (oracleTop - oracleValues[i]!);
  });
  return lsum / wsum;
}

function scorecard(s: GameState): string {
  return CATEGORIES.map((c) => `${c}=${s.scores[c] ?? "-"}`).join(" ");
}

function bestIndex(values: readonly number[], excluded: (i: number) => boolean): number {
  let b = -1;
  values.forEach((v, i) => {
    if (!excluded(i) && (b < 0 || v > values[b]!)) b = i;
  });
  return b;
}

interface Valued {
  oracle: number[];
  tier: number[];
  /** Options the oracle (lambda = 1) never offers. */
  excludedO: (i: number) => boolean;
  /** Options the tier never offers (ai.ts holdStrategy uses the tier's own flags). */
  excludedT: (i: number) => boolean;
}

function grade(v: Valued, chosen: number, tier: { temperature: number; maxLoss: number }) {
  const best = bestIndex(v.oracle, v.excludedO);
  const tierBest = bestIndex(v.tier, v.excludedT);
  return {
    best,
    loss: v.oracle[best]! - v.oracle[chosen]!,
    tierLoss: v.tier[tierBest]! - v.tier[chosen]!,
    expLoss: expectedOracleLoss(v.tier, v.oracle, tier, v.excludedT, v.excludedO),
  };
}

/** Grade every computer decision of a gradeable game. Throws if the record does not replay. */
export function replayGame(g: Game): Decision[] {
  const tier = TIERS[g.difficulty];
  const out: Decision[] = [];
  const states: GameState[] = [newGame(), newGame()];
  for (const t of g.turns) {
    let s = states[t.seat]!;
    if (s.round !== t.round) {
      throw new Error(`game ${g.n}: seat ${t.seat} round ${s.round} != recorded ${t.round}`);
    }
    const cpu = t.seat === 1;
    const rolls = cpu ? t.rolls : [{ dice: t.rolls[t.rolls.length - 1]!.dice, mask: 0 }];
    const base = { game: g.n, difficulty: g.difficulty, round: t.round };
    const holdDecision = (
      state: GameState,
      chosenIdx: number,
      holdsO: ReturnType<typeof scoreHolds>,
      holdsT: ReturnType<typeof scoreHolds>,
      rollNo: number,
      chosen: string
    ) => {
      const v: Valued = {
        oracle: holdsO.map((h) => h.value),
        tier: holdsT.map((h) => h.value),
        excludedO: (i) => holdsO[i]!.dominated,
        excludedT: (i) => holdsT[i]!.dominated,
      };
      const r = grade(v, chosenIdx, tier);
      const bk = holdsO[r.best]!.kept;
      out.push({
        ...base,
        type: "hold",
        rollNo,
        dice: state.dice.join(""),
        chosen,
        best: bk.length === 5 ? "stop" : sortKey(bk) || "-",
        loss: r.loss,
        tierLoss: r.tierLoss,
        expLoss: r.expLoss,
        scorecard: scorecard(state),
      });
    };
    for (let k = 0; k < rolls.length; k++) {
      const r = rolls[k]!;
      if (k > 0) {
        for (let i = 0; i < 5; i++) {
          if (((r.mask >> i) & 1) === 1 && s.dice[i] !== r.dice[i]) {
            throw new Error(`game ${g.n} round ${t.round}: a kept die changed`);
          }
        }
        if (cpu) {
          const holdsO = scoreHolds(s, 1);
          const holdsT = scoreHolds(s, tier.foresight);
          const kept = r.dice.filter((_, i) => ((r.mask >> i) & 1) === 1);
          const ci = holdsO.findIndex((h) => sortKey(h.kept) === sortKey(kept));
          if (ci < 0) throw new Error(`game ${g.n} round ${t.round}: held dice not a legal hold`);
          holdDecision(s, ci, holdsO, holdsT, k, sortKey(kept) || "-");
        }
      }
      s = roll(s, k === 0 ? [false, false, false, false, false] : maskToHeld(r.mask), {
        dice: r.dice,
      });
    }
    if (cpu && rolls.length < 3) {
      // Ended early: it chose to keep all five.
      const holdsO = scoreHolds(s, 1);
      const holdsT = scoreHolds(s, tier.foresight);
      const ci = holdsO.findIndex((h) => h.kept.length === 5);
      holdDecision(s, ci, holdsO, holdsT, rolls.length, "stop");
    }
    const cat = CATEGORIES[t.cat]! as Category;
    if (cpu) {
      const opts = scoreCategories(s, 1);
      const optsT = scoreCategories(s, tier.foresight);
      const ci = opts.findIndex((o) => o.category === cat);
      if (ci < 0) throw new Error(`game ${g.n} round ${t.round}: category ${cat} not legal`);
      const r = grade(
        {
          oracle: opts.map((o) => o.value),
          tier: optsT.map((o) => o.value),
          excludedO: () => false,
          excludedT: () => false,
        },
        ci,
        tier
      );
      out.push({
        ...base,
        type: "category",
        rollNo: rolls.length,
        dice: s.dice.join(""),
        chosen: cat,
        best: opts[r.best]!.category,
        loss: r.loss,
        tierLoss: r.tierLoss,
        expLoss: r.expLoss,
        scorecard: scorecard(s),
      });
    }
    states[t.seat] = score(s, cat);
  }
  return out;
}

export function bandCounts(losses: readonly number[]): number[] {
  const c = [0, 0, 0, 0];
  for (const l of losses) c[l <= 1e-9 ? 0 : l <= 1 ? 1 : l <= 3 ? 2 : 3]!++;
  return c;
}

export interface Summary {
  n: number;
  meanLoss: number;
  meanTierLoss: number;
  meanExpLoss: number;
  bands: number[];
}

export function summarizeDecisions(ds: readonly Decision[]): Summary {
  const n = ds.length;
  const mean = (f: (d: Decision) => number) => (n ? ds.reduce((a, d) => a + f(d), 0) / n : 0);
  return {
    n,
    meanLoss: mean((d) => d.loss),
    meanTierLoss: mean((d) => d.tierLoss),
    meanExpLoss: mean((d) => d.expLoss),
    bands: bandCounts(ds.map((d) => d.loss)),
  };
}

export interface DifficultyReport {
  difficulty: AiDifficulty;
  games: number;
  holds: Summary;
  categories: Summary;
  worst: Decision[];
  /** Decisions whose loss against the tier's own values exceeds its maxLoss. */
  errors: Decision[];
}

export interface Report {
  total: number;
  skipped: { game: number; reason: string }[];
  /** Games that passed the skip check but did not replay (reason attached). */
  unreplayable: { game: number; reason: string }[];
  /** Games with no difficulty field, graded with the default. */
  defaulted: number;
  byDifficulty: DifficultyReport[];
}

const EPS = 1e-6;

export function buildReport(games: readonly Game[]): Report {
  const skipped: Report["skipped"] = [];
  const unreplayable: Report["unreplayable"] = [];
  const decisions: Decision[] = [];
  const gameCount: Record<string, number> = {};
  for (const g of games) {
    const why = skipReason(g);
    if (why) {
      skipped.push({ game: g.n, reason: why });
      continue;
    }
    let ds: Decision[];
    try {
      ds = replayGame(g);
    } catch (e) {
      unreplayable.push({ game: g.n, reason: e instanceof Error ? e.message : String(e) });
      continue;
    }
    gameCount[g.difficulty] = (gameCount[g.difficulty] ?? 0) + 1;
    decisions.push(...ds);
  }
  const byDifficulty = DIFFICULTIES.filter((d) => gameCount[d]).map((difficulty) => {
    const ds = decisions.filter((d) => d.difficulty === difficulty);
    return {
      difficulty,
      games: gameCount[difficulty]!,
      holds: summarizeDecisions(ds.filter((d) => d.type === "hold")),
      categories: summarizeDecisions(ds.filter((d) => d.type === "category")),
      worst: [...ds].sort((a, b) => b.loss - a.loss).slice(0, 10),
      errors: ds.filter((d) => d.tierLoss > TIERS[difficulty].maxLoss + EPS),
    };
  });
  return {
    total: games.length,
    skipped,
    unreplayable,
    defaulted: games.filter((g) => g.difficultyDefaulted).length,
    byDifficulty,
  };
}

export function formatReport(r: Report): string {
  const f = (x: number) => x.toFixed(3);
  const lines: string[] = [];
  lines.push(
    `Games: ${r.total}, graded ${r.total - r.skipped.length - r.unreplayable.length}, skipped ${r.skipped.length}, unreplayable ${r.unreplayable.length}`
  );
  for (const s of r.skipped) lines.push(`  skipped game ${s.game}: ${s.reason}`);
  for (const s of r.unreplayable) lines.push(`  unreplayable game ${s.game}: ${s.reason}`);
  if (r.defaulted > 0) {
    lines.push(
      `  warning: ${r.defaulted} game(s) had no difficulty field and were graded with the default`
    );
  }
  for (const d of r.byDifficulty) {
    const tier = TIERS[d.difficulty];
    lines.push("", `== ${d.difficulty} (${d.games} games, maxLoss ${tier.maxLoss}) ==`);
    lines.push(
      "decisions |    n | mean loss vs oracle | mean loss vs tier best | softmax-predicted | optimal | <=1 | 1-3 | >3"
    );
    for (const [label, s] of [
      ["holds", d.holds],
      ["categories", d.categories],
    ] as const) {
      lines.push(
        `${label.padEnd(9)} | ${String(s.n).padStart(4)} | ${f(s.meanLoss).padStart(19)} | ${f(s.meanTierLoss).padStart(22)} | ${f(s.meanExpLoss).padStart(17)} | ${s.bands.map((b) => String(b).padStart(3)).join(" | ")}`
      );
    }
    lines.push("worst 10 (loss vs oracle):");
    for (const w of d.worst) {
      lines.push(
        `  ${w.loss.toFixed(2)}  g${w.game} r${w.round} ${w.type}${w.type === "hold" ? ` roll ${w.rollNo}` : ""} dice ${w.dice} chose ${w.chosen} best ${w.best}\n        ${w.scorecard}`
      );
    }
    for (const e of d.errors) {
      lines.push(
        `ERROR g${e.game} r${e.round} ${e.type} dice ${e.dice} chose ${e.chosen} best ${e.best}: tier loss ${e.tierLoss.toFixed(2)} > maxLoss ${tier.maxLoss}`
      );
    }
  }
  return lines.join("\n");
}

export function errorCount(r: Report): number {
  return r.byDifficulty.reduce((a, d) => a + d.errors.length, 0);
}
