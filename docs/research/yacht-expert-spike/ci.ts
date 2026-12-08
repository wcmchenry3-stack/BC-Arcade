// usage: tsx ci.ts file1.json file2.json ...  -> pooled A win rate with block-level 95% CI
import { readFileSync } from "node:fs";
const blocks: number[] = [];
let sa = 0,
  sb = 0,
  g = 0;
for (const f of process.argv.slice(2)) {
  for (const b of JSON.parse(readFileSync(f, "utf8")) as { wins: number[]; scoresA: number[]; scoresB: number[] }[]) {
    blocks.push(b.wins.reduce((x, y) => x + y, 0) / 4);
    b.scoresA.forEach((s, i) => {
      sa += s;
      sb += b.scoresB[i]!;
      g++;
    });
  }
}
const n = blocks.length;
const m = blocks.reduce((x, y) => x + y, 0) / n;
const sd = Math.sqrt(blocks.reduce((x, y) => x + (y - m) ** 2, 0) / (n - 1));
const h = (1.96 * sd) / Math.sqrt(n);
console.log(
  `games=${g} A win ${(100 * m).toFixed(2)}% [${(100 * (m - h)).toFixed(2)}, ${(100 * (m + h)).toFixed(2)}] gain ${(100 * (m - 0.5)).toFixed(2)} pp; mean scores A ${(sa / g).toFixed(1)} B ${(sb / g).toFixed(1)}`
);
