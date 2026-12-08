import {
  encodeKey,
  isAllUpperFilled,
  YACHT_OPEN,
  YACHT_FILLED_50,
  YACHT_FILLED_0,
  UPPER_CAP,
} from "../frontend/src/game/yacht/oracle/stateKey";

function pop(x: number) {
  let c = 0;
  while (x) {
    c += x & 1;
    x >>= 1;
  }
  return c;
}
function maxUpper(mask: number) {
  let s = 0;
  for (let i = 0; i < 6; i++) if (mask & (1 << i)) s += 5 * (i + 1);
  return Math.min(s, UPPER_CAP);
}
/** All solver-enumerated keys with exactly r remaining, in solver order. */
export function keysWithRemaining(r: number): number[] {
  const out: number[] = [];
  for (let mask = 0; mask < 4096; mask++) {
    const open = 12 - pop(mask);
    const um = isAllUpperFilled(mask) ? 0 : maxUpper(mask);
    if (open + 1 === r) for (let u = 0; u <= um; u++) out.push(encodeKey(mask, YACHT_OPEN, u));
    if (open === r)
      for (let u = 0; u <= um; u++) {
        out.push(encodeKey(mask, YACHT_FILLED_50, u));
        out.push(encodeKey(mask, YACHT_FILLED_0, u));
      }
  }
  return out;
}
if (process.argv[1]?.endsWith("count.ts")) {
  let cum = 0;
  for (let r = 1; r <= 13; r++) {
    const n = keysWithRemaining(r).length;
    cum += n;
    console.log(`r=${r} states=${n} cum=${cum}`);
  }
}
