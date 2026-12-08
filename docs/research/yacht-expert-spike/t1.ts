import { dist, meanSd, table, remainingOf, distCacheSize } from "./core";
import { encodeKey, YACHT_OPEN } from "../frontend/src/game/yacht/oracle/stateKey";
const mask = 0b111111110000; // ones..fours open
const k = encodeKey(mask, YACHT_OPEN, 30);
console.log("remaining", remainingOf(k), "table", table[k]);
const t = Date.now();
const d = dist(k);
let mean = 0;
d.forEach((p, i) => (mean += p * i));
console.log("dist mean", mean, "len", d.length, "ms", Date.now() - t, "cache", distCacheSize(), "meanSd", meanSd(k));
