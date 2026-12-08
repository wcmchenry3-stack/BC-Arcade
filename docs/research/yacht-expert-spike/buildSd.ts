// Build sd of future points under EV-optimal play for every solver state with r <= R.
// usage: tsx buildSd.ts R out.bin   (out: Float64 sd for every key 0..TABLE_SIZE-1, NaN = not built)
import { writeFileSync } from "node:fs";
import { meanSd } from "./core";
import { keysWithRemaining } from "./count";
import { TABLE_SIZE } from "../frontend/src/game/yacht/oracle/stateKey";

const R = Number(process.argv[2] ?? 5);
const out = new Float64Array(TABLE_SIZE).fill(NaN);
const t0 = Date.now();
for (let r = 1; r <= R; r++) {
  const keys = keysWithRemaining(r);
  for (const k of keys) out[k] = meanSd(k)[1];
  console.error(`r=${r} ${keys.length} states, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
writeFileSync(process.argv[3] ?? "sd.bin", Buffer.from(out.buffer));
