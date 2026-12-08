/** CLI body for tools/sim/yacht-live-regret.ts (#4127), callable from tests. */

import { readFileSync } from "node:fs";
import { DIFFICULTIES, buildReport, errorCount, formatReport, parseExport } from "./liveRegret";
import type { AiDifficulty } from "../../src/game/yacht/types";

export interface CliIo {
  out: (s: string) => void;
  err: (s: string) => void;
}

/** Returns the exit code: 0 clean, 1 a decision above maxLoss, 2 usage / unreadable file / bad export. */
export function runCli(argv: readonly string[], io: CliIo): number {
  const di = argv.indexOf("--difficulty");
  const difficulty = (di >= 0 ? argv[di + 1] : "hard") as AiDifficulty;
  const file = argv.find((a, i) => !a.startsWith("--") && (di < 0 || i !== di + 1));
  if (!file || !DIFFICULTIES.includes(difficulty)) {
    io.err("usage: yacht-live-regret.ts <games.txt> [--difficulty easy|medium|hard]");
    return 2;
  }
  let report;
  try {
    report = buildReport(parseExport(readFileSync(file, "utf8"), difficulty));
  } catch (e) {
    io.err(`cannot read the export: ${e instanceof Error ? e.message : String(e)}`);
    return 2;
  }
  io.out(formatReport(report));
  const errors = errorCount(report);
  if (errors > 0) {
    io.err(`\n${errors} decision(s) above the tier's maxLoss`);
    return 1;
  }
  return 0;
}
