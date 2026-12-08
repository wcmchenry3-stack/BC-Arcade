import {
  difficultyPolicy,
  runMatchup,
} from "../../../frontend/tooling/yacht/harness";
const run = runMatchup({
  a: difficultyPolicy("hard"),
  b: difficultyPolicy("hard"),
  blocks: Number(process.argv[2] ?? 100),
  mode: "independent",
  seed: 11,
} as any);
const ps = run.blocks.flatMap((b: any) =>
  b.games.flatMap((g: any) => [g.a, g.b]),
);
const n = ps.length,
  mean = ps.reduce((a: number, p: any) => a + p.score, 0) / n;
const sd = Math.sqrt(
  ps.reduce((a: number, p: any) => a + (p.score - mean) ** 2, 0) / n,
);
console.log(
  `sim hard: n=${n} mean=${mean.toFixed(1)} sd=${sd.toFixed(1)} upperBonus=${((100 * ps.filter((p: any) => p.bonus).length) / n).toFixed(1)}% yacht50=${((100 * ps.filter((p: any) => p.categories.yacht === 50).length) / n).toFixed(1)}%`,
);
