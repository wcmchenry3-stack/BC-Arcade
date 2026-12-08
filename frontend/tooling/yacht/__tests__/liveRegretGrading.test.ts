import fs from "fs";
import os from "os";
import path from "path";

import { CATEGORIES, newGame, roll, score, type Category } from "../../../src/game/yacht/engine";
import { TIERS, scoreHolds } from "../../../src/game/yacht/ai";
import type { GameState } from "../../../src/game/yacht/types";
import { runCli } from "../cli";
import {
  buildReport,
  formatReport,
  gameFromEvents,
  parseExport,
  replayGame,
  type Game,
  type RecordedEvent,
} from "../liveRegret";

const fixture = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, "../../../../backend/tests/fixtures/yacht_turn_events_v1.json"),
    "utf8"
  )
) as { events: RecordedEvent[] };

const game = (difficulty: "easy" | "medium" | "hard"): Game =>
  gameFromEvents(1, fixture.events, difficulty, "loss");

/** The computer's (seat 1) state after the first roll of `round`, rebuilt with the engine only. */
function stateAfterFirstRoll(round: number): GameState {
  let s = newGame();
  for (const e of fixture.events.filter((x) => x.data.actor?.seat === 1)) {
    const rolls = e.data.rolls;
    if (e.data.r === round)
      return roll(s, [false, false, false, false, false], { dice: rolls[0]![0] });
    for (let k = 0; k < rolls.length; k++) {
      const held =
        k === 0
          ? [false, false, false, false, false]
          : [0, 1, 2, 3, 4].map((i) => (((rolls[k]![1] as number) >> i) & 1) === 1);
      s = roll(s, held, { dice: rolls[k]![0] });
    }
    s = score(s, CATEGORIES[e.data.s[0]] as Category);
  }
  throw new Error("round not found");
}

/** Softmax expectation by hand from ai.ts's own scoreHolds values (tier flags, then oracle flags). */
function handExpected(s: GameState, tier: "easy" | "medium" | "hard", flags: "tier" | "oracle") {
  const p = TIERS[tier];
  const t = scoreHolds(s, p.foresight);
  const o = scoreHolds(s, 1);
  const dom = (flags === "tier" ? t : o).map((h) => h.dominated);
  let top = -Infinity;
  let oTop = -Infinity;
  t.forEach((h, i) => {
    if (!dom[i]) top = Math.max(top, h.value);
  });
  o.forEach((h, i) => {
    if (!o[i]!.dominated) oTop = Math.max(oTop, h.value);
  });
  let w = 0;
  let l = 0;
  t.forEach((h, i) => {
    if (dom[i] || top - h.value > p.maxLoss) return;
    const wi = Math.exp((h.value - top) / p.temperature);
    w += wi;
    l += wi * (oTop - o[i]!.value);
  });
  return l / w;
}

describe("tier-aware hold grading (dominated flags come from the tier)", () => {
  const s7 = stateAfterFirstRoll(7); // dice 12346, a one-roll stop

  it.each(["easy", "medium", "hard"] as const)(
    "%s round 7 expLoss matches a hand softmax",
    (tier) => {
      const d = replayGame(game(tier)).find((x) => x.round === 7 && x.type === "hold")!;
      expect(d.dice).toBe("12346");
      expect(d.expLoss).toBeCloseTo(handExpected(s7, tier, "tier"), 9);
    }
  );

  it("Medium round 7 is 0.184, not the 0.315 the oracle's flags would give", () => {
    const d = replayGame(game("medium")).find((x) => x.round === 7 && x.type === "hold")!;
    expect(d.expLoss).toBeCloseTo(0.184, 3);
    expect(handExpected(s7, "medium", "oracle")).toBeGreaterThan(0.3);
  });

  it("Easy and Medium tierLoss equal the tier's own best minus the chosen value", () => {
    for (const tier of ["easy", "medium"] as const) {
      const d = replayGame(game(tier)).find(
        (x) => x.round === 1 && x.type === "hold" && x.rollNo === 1
      )!;
      const s = stateAfterFirstRoll(1);
      const t = scoreHolds(s, TIERS[tier].foresight);
      const best = Math.max(...t.filter((h) => !h.dominated).map((h) => h.value));
      const chosen = t.find((h) => h.kept.slice().sort().join("") === "3344")!.value;
      expect(d.tierLoss).toBeCloseTo(best - chosen, 9);
      expect(d.loss).toBeCloseTo(2.931, 2); // the oracle loss does not depend on the tier
    }
  });

  it("golden Easy and Medium tierLoss on the fixture", () => {
    const pick = (tier: "easy" | "medium", round: number, type: string) =>
      replayGame(game(tier)).find((x) => x.round === round && x.type === type)!;
    expect(pick("easy", 1, "hold").tierLoss).toBeCloseTo(5.755, 2);
    expect(pick("medium", 1, "hold").tierLoss).toBeCloseTo(4.271, 2);
    expect(pick("easy", 9, "category").tierLoss).toBeCloseTo(11, 2);
    expect(pick("medium", 8, "category").tierLoss).toBeCloseTo(1.176, 2);
    expect(pick("easy", 2, "hold").expLoss).toBeCloseTo(19.595, 2);
  });
});

describe("maxLoss errors per tier", () => {
  const keys = (g: Game, tier: "easy" | "medium" | "hard") =>
    buildReport([{ ...g, difficulty: tier }]).byDifficulty[0]!.errors.map(
      (e) => `${e.round}${e.type[0]}`
    );

  it("Easy flags a tier loss above 10 and not one below it", () => {
    const flagged = keys(game("easy"), "easy");
    expect(flagged).toContain("9c"); // 11.0 > 10
    expect(flagged).toContain("2h"); // 11.5 > 10
    expect(flagged).not.toContain("10h"); // 5.96
    expect(flagged).not.toContain("1h"); // 5.76
  });

  it("Medium flags a tier loss above 5 and not one below it", () => {
    const flagged = keys(game("medium"), "medium");
    expect(flagged).toContain("2h"); // 14.05
    expect(flagged).toContain("10c"); // 6.36
    expect(flagged).not.toContain("1h"); // 4.27
    expect(flagged).not.toContain("8c"); // 1.18
  });

  it.each(["easy", "medium"] as const)(
    "%s boundary: equal is not flagged, just over is",
    (tier) => {
      const original = TIERS[tier].maxLoss;
      const target = replayGame(game(tier)).find(
        (x) => x.round === 1 && x.type === "hold" && x.rollNo === 1
      )!;
      const mutable = TIERS[tier] as { maxLoss: number };
      try {
        mutable.maxLoss = target.tierLoss + 0.001;
        expect(keys(game(tier), tier)).not.toContain("1h");
        mutable.maxLoss = target.tierLoss - 0.001;
        expect(keys(game(tier), tier)).toContain("1h");
      } finally {
        mutable.maxLoss = original;
      }
    }
  );
});

describe("report numbers on the fixture (Hard)", () => {
  const r = buildReport([game("hard")]);
  const h = r.byDifficulty[0]!;

  it("means and bands", () => {
    expect(h.holds.n).toBe(15);
    expect(h.holds.bands).toEqual([6, 0, 2, 7]);
    expect(h.holds.meanLoss).toBeCloseTo(98.081 / 15, 2);
    expect(h.categories.n).toBe(13);
    expect(h.categories.bands).toEqual([9, 1, 0, 3]);
    expect(h.categories.meanLoss).toBeCloseTo(19.41 / 13, 2);
    expect(h.categories.meanTierLoss).toBeCloseTo(h.categories.meanLoss, 9);
  });

  it("worst 10 are in descending loss order with dice and scorecard", () => {
    expect(h.worst).toHaveLength(10);
    const losses = h.worst.map((w) => w.loss);
    expect([...losses].sort((a, b) => b - a)).toEqual(losses);
    expect(h.worst[0]).toMatchObject({ round: 12, type: "hold", dice: "55124" });
    expect(h.worst[0]!.scorecard).toContain("yacht=50");
    const text = formatReport(r);
    expect(text).toContain("dice 55124");
    expect(text).toContain("yacht=50");
  });
});

describe("unreplayable games and defaulted difficulty", () => {
  const bad = "1|win|hard|01:11111>0;11:11111>0;02:11111>1;12:11111>0"; // category 0 scored twice
  const good = "2|win|hard|01:11111>0;11:55555>11";

  it("counts an unreplayable game with its reason and keeps going", () => {
    const r = buildReport(parseExport([bad, good].join("\n")));
    expect(r.unreplayable).toHaveLength(1);
    expect(r.unreplayable[0]).toMatchObject({ game: 1 });
    expect(r.byDifficulty[0]!.games).toBe(1);
    expect(formatReport(r)).toContain("unreplayable game 1");
  });

  it("warns about games defaulted to a difficulty, and accepts an empty outcome and a quoted cell", () => {
    const r = buildReport(parseExport('"3||01:11111>0;11:55555>11"'));
    expect(r.defaulted).toBe(1);
    expect(r.byDifficulty[0]!.games).toBe(1);
    expect(formatReport(r)).toContain("1 game(s) had no difficulty field");
    expect(formatReport(buildReport(parseExport(good)))).not.toContain("no difficulty field");
  });
});

describe("CLI exit codes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yacht-live-"));
  const write = (name: string, body: string) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, body);
    return f;
  };
  const run = (args: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = runCli(args, { out: (s) => out.push(s), err: (s) => err.push(s) });
    return { code, out: out.join("\n"), err: err.join("\n") };
  };
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("0 for a clean export", () => {
    const r = run([write("ok.txt", "1|win|hard|01:11111>0;11:55555>11")]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("== hard");
  });

  it("1 when a decision is above maxLoss", () => {
    const r = run([write("err.txt", "1|win|hard|01:11111>0;11:12345>11")]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("ERROR");
  });

  it("2 for no arguments, an unknown difficulty, a missing file and a bad export", () => {
    expect(run([]).code).toBe(2);
    expect(run([write("a.txt", ""), "--difficulty", "insane"]).code).toBe(2);
    expect(run([path.join(dir, "missing.txt")]).code).toBe(2);
    const bad = run([write("bad.txt", "not a game line")]);
    expect(bad.code).toBe(2);
    expect(bad.err).toContain("cannot read the export");
  });
});
