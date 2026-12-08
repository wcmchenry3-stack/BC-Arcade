/**
 * Yacht API response shapes.
 */

/** Difficulty tier for the Yacht AI opponent. Governs hold and scoring strategy. */
export type AiDifficulty = "easy" | "medium" | "hard" | "expert";

export const AI_DIFFICULTIES: readonly AiDifficulty[] = ["easy", "medium", "hard", "expert"];

export type GameEvent =
  | { readonly type: "diceRoll"; readonly rolledIndices: readonly number[] }
  | { readonly type: "dieHold"; readonly index: number }
  | { readonly type: "dieRelease"; readonly index: number }
  | { readonly type: "yacht" }
  | { readonly type: "joker" }
  | { readonly type: "largeStraight" }
  | { readonly type: "smallStraight" }
  | { readonly type: "fullHouse" }
  | { readonly type: "upperBonus" }
  /** Every score emits this first: the category and the points it scored (#3578). */
  | { readonly type: "scored"; readonly category: string; readonly value: number };

export interface GameState {
  dice: number[];
  held: boolean[];
  rolls_used: number;
  round: number;
  scores: Record<string, number | null>;
  game_over: boolean;
  upper_subtotal: number;
  upper_bonus: number;
  yacht_bonus_count: number;
  yacht_bonus_total: number;
  total_score: number;
  events?: readonly GameEvent[];
}
