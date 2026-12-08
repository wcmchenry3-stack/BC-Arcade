import fs from "fs";
import path from "path";

import {
  buildReport,
  errorCount,
  expectedOracleLoss,
  formatReport,
  gameFromEvents,
  parseExport,
  replayGame,
  skipReason,
  type RecordedEvent,
} from "../liveRegret";

const fixture = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, "../../../../backend/tests/fixtures/yacht_turn_events_v1.json"),
    "utf8"
  )
) as { events: RecordedEvent[] };

const game = (difficulty: "easy" | "medium" | "hard") =>
  gameFromEvents(1, fixture.events, difficulty, "loss");

describe("liveRegret golden (yacht_turn_events_v1)", () => {
  const ds = replayGame(game("hard"));
  const find = (round: number, type: string) =>
    ds.find((d) => d.round === round && d.type === type)!;

  it("grades the computer turns: 13 categories and the holds before them", () => {
    expect(ds.filter((d) => d.type === "category")).toHaveLength(13);
    expect(ds.filter((d) => d.type === "hold").length).toBeGreaterThan(0);
  });

  it("category losses match the recorded ev [chosen, best] (rounds 2, 8, 12)", () => {
    expect(find(2, "category").loss).toBeCloseTo(228.3 - 224.6, 1);
    expect(find(8, "category").loss).toBeCloseTo(129.8 - 120.9, 1);
    expect(find(12, "category").loss).toBeCloseTo(41.7 - 35.6, 1);
  });

  it("an optimal choice has zero loss (round 3 category)", () => {
    expect(find(3, "category").loss).toBeCloseTo(0, 6);
  });

  it("round 1 hold (33445 keep 3,4 ... recorded mask 15) is graded", () => {
    const d = ds.find((x) => x.round === 1 && x.type === "hold")!;
    expect(d.dice).toBe("33445");
    expect(d.chosen).toBe("3344");
    expect(d.loss).toBeGreaterThanOrEqual(0);
  });

  it("golden hold losses vs the oracle", () => {
    const d = ds.filter((x) => x.round === 1 && x.type === "hold");
    expect(d.map((x) => x.chosen)).toEqual(["3344", "stop"]);
    expect(d[0]!.loss).toBeCloseTo(2.931, 2);
    expect(d[0]!.best).toBe("44");
    expect(d[1]!.loss).toBeCloseTo(1.328, 2);
    const stop2 = ds.find((x) => x.round === 2 && x.type === "hold")!;
    expect(stop2.chosen).toBe("stop");
    expect(stop2.loss).toBeCloseTo(20.008, 2);
  });

  it("flags the fixture's decisions that give up more than Hard's maxLoss (3)", () => {
    // The fixture is hand-made, not Hard play: these stops are real errors.
    const r = buildReport([game("hard")]);
    const flagged = r.byDifficulty[0]!.errors.map((e) => `${e.round}${e.type[0]}`);
    expect(flagged).toEqual(["2h", "2c", "8h", "8c", "9h", "10h", "11h", "12h", "12c", "13h"]);
    expect(errorCount(r)).toBe(10);
    expect(formatReport(r)).toContain("ERROR");
  });

  it("is deterministic", () => {
    expect(replayGame(game("hard"))).toEqual(ds);
  });
});

describe("tier values", () => {
  it("Easy grades against its own best differently from the oracle", () => {
    const hard = replayGame(game("hard"));
    const easy = replayGame(game("easy"));
    expect(easy.map((d) => d.loss)).toEqual(hard.map((d) => d.loss));
    expect(easy.some((d, i) => Math.abs(d.tierLoss - hard[i]!.tierLoss) > 1e-6)).toBe(true);
    expect(easy.some((d, i) => Math.abs(d.expLoss - hard[i]!.expLoss) > 1e-6)).toBe(true);
  });

  it("expectedOracleLoss: one option, equal options, and the maxLoss cutoff", () => {
    const t = { temperature: 1, maxLoss: 5 };
    expect(expectedOracleLoss([5], [5], t)).toBe(0);
    expect(expectedOracleLoss([10, 10], [10, 8], t)).toBeCloseTo(1, 9);
    expect(expectedOracleLoss([10, 4], [10, 0], t)).toBe(0);
  });
});

describe("export and skipping", () => {
  it("parses 3- and 4-field lines", () => {
    const [a, b] = parseExport("1|win|02:24424>8\n2|loss|easy|02:24424>8;12:11111>11", "hard");
    expect(a!.difficulty).toBe("hard");
    expect(b!.difficulty).toBe("easy");
    expect(b!.turns[1]).toMatchObject({ seat: 1, round: 2, cat: 11, ro: 0 });
  });

  it("rejects an unknown difficulty", () => {
    expect(() => parseExport("1|win|insane|02:24424>8")).toThrow();
  });

  it("skips resumed games and games not starting at round 1, and counts them", () => {
    const ok = game("hard");
    const resumed = game("hard");
    resumed.turns[1]!.ro = 1;
    const late = game("hard");
    late.turns = late.turns.filter((t) => t.round > 1);
    expect(skipReason(ok)).toBeNull();
    expect(skipReason(resumed)).toMatch(/resumed/);
    expect(skipReason(late)).toMatch(/rounds/);
    const r = buildReport([ok, resumed, late]);
    expect(r.skipped).toHaveLength(2);
    expect(r.byDifficulty[0]!.games).toBe(1);
    expect(formatReport(r)).toContain("skipped 2");
  });

  it("report has bands, worst 10 and per-difficulty sections", () => {
    const r = buildReport([game("hard"), game("easy")]);
    expect(r.byDifficulty.map((d) => d.difficulty)).toEqual(["easy", "hard"]);
    for (const d of r.byDifficulty) {
      expect(d.worst.length).toBeLessThanOrEqual(10);
      expect(d.categories.bands.reduce((a, b) => a + b, 0)).toBe(d.categories.n);
    }
  });
});
