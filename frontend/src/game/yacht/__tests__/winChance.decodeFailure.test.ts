/**
 * Expert's win-chance tables failing to decode (#4126 review): the failure is
 * remembered, so later turns fall back to Hard at T = 0 instead of retrying
 * the decode (and reporting to Sentry) on every late turn.
 */

import { newGame } from "../engine";

jest.mock("../oracle/winTable.generated", () => {
  throw new Error("corrupt win table");
});

describe("winChance after a failed decode", () => {
  it("throws once, then stops offering win chance instead of retrying", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module state under the failing mock
    const wc = require("../winChance") as typeof import("../winChance");
    const late = { ...newGame(), round: 13 };
    expect(() => wc.getWinTables()).toThrow("corrupt win table");
    expect(() => wc.getWinTables()).toThrow("win-chance tables failed to decode");
    expect(wc.winChanceCovers(late, late)).toBe(false);
  });
});
