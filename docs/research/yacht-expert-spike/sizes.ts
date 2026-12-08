// Encoded size of an sd table restricted to r <= R, for several quantisation steps.
// usage: tsx sizes.ts sd.bin
import { readFileSync } from "node:fs";
import { zlibSync } from "../frontend/node_modules/fflate";
import { decodeKey, TABLE_SIZE, YACHT_OPEN } from "../frontend/src/game/yacht/oracle/stateKey";
import { keysWithRemaining } from "./count";

const sd = new Float64Array(readFileSync(process.argv[2]!).buffer.slice(0));

// reachable capped upper subtotals for a filled-upper mask
const reachCache = new Map<number, Set<number>>();
function reachable(mask: number): Set<number> {
  const up = mask & 63;
  let s = reachCache.get(up);
  if (s) return s;
  let sums = new Set([0]);
  for (let i = 0; i < 6; i++)
    if (up & (1 << i)) {
      const n = new Set<number>();
      for (const v of sums) for (let k = 0; k <= 5; k++) n.add(Math.min(63, v + k * (i + 1)));
      sums = n;
    }
  reachCache.set(up, sums);
  return sums;
}

function encode(values: Uint16Array): number {
  const n = values.length;
  const planes = new Uint8Array(n * 2);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const delta = (((values[i]! - prev) & 0xffff) << 16) >> 16;
    const zig = ((delta << 1) ^ (delta >> 31)) & 0xffff;
    planes[i] = zig & 0xff;
    planes[n + i] = zig >>> 8;
    prev = values[i]!;
  }
  const z = zlibSync(planes, { level: 9 }).length;
  return Math.ceil(z / 3) * 4; // base64 bytes
}

for (const R of [2, 3, 4, 5]) {
  const keep = new Uint8Array(TABLE_SIZE);
  let reach = 0;
  for (let r = 1; r <= R; r++)
    for (const k of keysWithRemaining(r)) {
      const { mask, upperCapped } = decodeKey(k);
      if ((mask & 63) === 63 || reachable(mask).has(upperCapped)) {
        keep[k] = 1;
        reach++;
      }
    }
  for (const step of [0.01, 0.1, 0.25, 0.5]) {
    const vals = new Uint16Array(TABLE_SIZE);
    let prev = 0;
    const kept: number[] = [];
    for (let k = 0; k < TABLE_SIZE; k++) {
      if (keep[k]) {
        if (Number.isNaN(sd[k]!)) throw new Error(`missing sd ${k}`);
        prev = Math.round(sd[k]! / step);
        kept.push(prev);
      }
      vals[k] = prev;
    }
    const dense = encode(vals);
    const compact = encode(Uint16Array.from(kept));
    console.log(`R=${R} reachable=${reach} step=${step}: dense-fill ${dense} B, compact ${compact} B`);
  }
}
void YACHT_OPEN;
