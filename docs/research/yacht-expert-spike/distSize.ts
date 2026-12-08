// Size of a shipped exact-distribution table for r <= R (deduplicated pmfs, 1/Q quantised CDF).
// usage: tsx distSize.ts R
import { zlibSync } from "../frontend/node_modules/fflate";
import { dist } from "./core";
import { keysWithRemaining } from "./count";

const R = Number(process.argv[2] ?? 2);
const t0 = Date.now();
const keys: number[] = [];
for (let r = 1; r <= R; r++) keys.push(...keysWithRemaining(r));
for (const Q of [255, 1023]) {
  const uniq = new Map<string, number>();
  const ref = new Uint16Array(keys.length);
  let bins = 0;
  const blobs: number[] = [];
  keys.forEach((k, i) => {
    const d = dist(k);
    // quantised CDF on the support [lo, hi]
    let lo = 0;
    while (lo < d.length - 1 && d[lo]! < 1e-9) lo++;
    let hi = d.length - 1;
    while (hi > lo && d[hi]! < 1e-9) hi--;
    const q: number[] = [];
    let c = 0;
    for (let x = lo; x <= hi; x++) {
      c += d[x]!;
      q.push(Math.round(c * Q));
    }
    // drop trailing bins already at Q
    while (q.length > 1 && q[q.length - 2] === Q) q.pop();
    const id = `${lo}:${q.join(",")}`;
    let u = uniq.get(id);
    if (u === undefined) {
      u = uniq.size;
      uniq.set(id, u);
      bins += q.length;
      blobs.push(lo, q.length, ...q.map((v, j) => v - (j ? q[j - 1]! : 0)));
    }
    ref[i] = u;
  });
  // encode blobs as Uint16 deltas within each pmf, plus the ref list
  const lo8 = Uint8Array.from(blobs.map((v) => v & 255));
  const hi8 = Uint8Array.from(blobs.map((v) => v >> 8));
  const bytes = new Uint8Array([...lo8, ...hi8]);
  const zb = zlibSync(bytes, { level: 9 }).length;
  const zr = zlibSync(new Uint8Array(ref.buffer), { level: 9 }).length;
  console.log(
    `R=${R} Q=${Q}: states=${keys.length} unique pmfs=${uniq.size} bins=${bins} -> zlib ${zb} B + refs ${zr} B ≈ base64 ${Math.ceil(((zb + zr) * 4) / 3)} B (${((Date.now() - t0) / 1000).toFixed(0)}s)`
  );
}
