/**
 * Late-game scorecard states for the win-chance tables (#4126).
 *
 * The Expert computer needs the spread of each player's points still to come,
 * but only late in a game: from round 9 a scorecard has at most 5 open boxes.
 * The win-chance tables (`winTable.generated.ts`) therefore cover only keys
 * with at most `WIN_SD_MAX_OPEN` open boxes, stored in the order
 * `lateStateKeys` lists them. The offline build and the runtime decoder both
 * call it, so the order can't drift.
 *
 * Pure module: no React, no IO.
 */

import {
  encodeKey,
  isAllUpperFilled,
  decodeKey,
  NON_YACHT_CATEGORIES,
  UPPER_CAP,
  YACHT_FILLED_0,
  YACHT_FILLED_50,
  YACHT_OPEN,
} from "./stateKey";

const MASK_BITS = NON_YACHT_CATEGORIES.length; // 12

function popcount(x: number): number {
  let c = 0;
  while (x) {
    c += x & 1;
    x >>>= 1;
  }
  return c;
}

/** Open boxes (Yacht included) of a scorecard key: 0 at game end, 13 at the start. */
export function openBoxes(key: number): number {
  const { mask, yachtStatus } = decodeKey(key);
  return MASK_BITS - popcount(mask) + (yachtStatus === YACHT_OPEN ? 1 : 0);
}

/** Largest capped upper subtotal the filled upper boxes of `mask` can hold (as solver.ts). */
function maxUpperSubtotal(mask: number): number {
  let sum = 0;
  for (let i = 0; i < 6; i++) if (mask & (1 << i)) sum += 5 * (i + 1);
  return Math.min(sum, UPPER_CAP);
}

/**
 * Every key with exactly `open` open boxes, in the offline solver's order
 * (mask, then upper subtotal; Yacht open before Yacht filled with 50, then 0).
 * Includes some keys no game can reach (an upper subtotal the filled boxes
 * can't add up to); the tables store a filler value there.
 */
export function keysWithOpenBoxes(open: number): number[] {
  const out: number[] = [];
  for (let mask = 0; mask < 1 << MASK_BITS; mask++) {
    const openNonYacht = MASK_BITS - popcount(mask);
    const upperMax = isAllUpperFilled(mask) ? 0 : maxUpperSubtotal(mask);
    if (openNonYacht + 1 === open) {
      for (let u = 0; u <= upperMax; u++) out.push(encodeKey(mask, YACHT_OPEN, u));
    }
    if (openNonYacht === open) {
      for (let u = 0; u <= upperMax; u++) {
        out.push(encodeKey(mask, YACHT_FILLED_50, u));
        out.push(encodeKey(mask, YACHT_FILLED_0, u));
      }
    }
  }
  return out;
}

/** Every key with 1..`maxOpen` open boxes: 1 open first, then 2, and so on. */
export function lateStateKeys(maxOpen: number): number[] {
  const out: number[] = [];
  for (let open = 1; open <= maxOpen; open++) {
    for (const key of keysWithOpenBoxes(open)) out.push(key);
  }
  return out;
}
