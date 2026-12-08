/**
 * The computer opponent hands your scorecard to its decisions, so Expert can
 * play its late turns to beat it, and preloads Expert's win-chance tables
 * (#4126).
 */

import { act, renderHook } from "@testing-library/react-native";
import { createSeededRng, newGame, setRng } from "../engine";
import type { GameState } from "../types";
import { holdStrategy, scoreStrategy } from "../ai";
import { useYachtCpuOpponent, type YachtCpuOpponentOptions } from "../useYachtCpuOpponent";

jest.mock("../ai", () => ({
  holdStrategy: jest.fn(),
  scoreStrategy: jest.fn(),
}));
jest.mock("../oracle/oracle", () => ({
  preloadOracleTable: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../winChance", () => ({
  preloadWinTables: jest.fn().mockResolvedValue(undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports -- the jest.mock above
const { preloadWinTables } = require("../winChance") as { preloadWinTables: jest.Mock };

const mockHold = holdStrategy as jest.Mock;
const mockScore = scoreStrategy as jest.Mock;

function render(options: Partial<YachtCpuOpponentOptions>) {
  return renderHook(() =>
    useYachtCpuOpponent({ difficulty: "expert", initialState: newGame(), ...options })
  );
}

async function playOut() {
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  setRng(createSeededRng(7));
  mockHold.mockReturnValue([false, false, false, false, false]);
  mockScore.mockReturnValue("chance");
});

afterEach(() => jest.useRealTimers());

describe("useYachtCpuOpponent with Expert", () => {
  it("preloads the win-chance tables for Expert only", async () => {
    await render({ difficulty: "hard" });
    expect(preloadWinTables).not.toHaveBeenCalled();
    await render({});
    expect(preloadWinTables).toHaveBeenCalledTimes(1);
  });

  it("passes your scorecard to every hold and score decision", async () => {
    const you: GameState = { ...newGame(), round: 2, total_score: 30 };
    const { result } = await render({ opponentState: you });
    await act(async () => result.current.startTurn());
    await playOut();

    expect(mockHold).toHaveBeenCalledTimes(2);
    for (const call of mockHold.mock.calls)
      expect(call).toEqual([expect.anything(), "expert", you]);
    expect(mockScore).toHaveBeenCalledWith(expect.anything(), "expert", you);
  });
});
