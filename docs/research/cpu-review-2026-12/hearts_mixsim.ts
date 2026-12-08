import {
  playGame,
  personaPolicy,
  type HeartsPolicy,
  type Policies,
} from "../../../frontend/tooling/hearts/harness";
import { moonShooterPolicy } from "../../../frontend/tooling/hearts/bots";
const games = 300;
const C = personaPolicy("conservative"),
  L = personaPolicy("cautious");
const mix = (pass: HeartsPolicy, play: HeartsPolicy): HeartsPolicy => ({
  label: `${pass.label}-pass/${play.label}-play`,
  pass: pass.pass,
  play: play.play,
});
const run = (p: Policies, seed: number) => {
  let h = 0,
    m = 0,
    w = 0;
  for (let b = 0; b < games; b++) {
    const g = playGame(p, seed, b);
    h += g.seats[0].handsPlayed;
    m += g.seats[0].moonShots;
    w += g.seats[0].winShare;
  }
  return `moon ${((100 * m) / h).toFixed(1)}% bot win ${((100 * w) / games).toFixed(1)}%`;
};
for (const t of [mix(C, C), mix(L, C), mix(C, L), mix(L, L)]) {
  const s = personaPolicy("schemer");
  console.log(
    `${t.label.padEnd(36)} moon-bot: ${run([moonShooterPolicy(), t, t, t] as unknown as Policies, 4242)} | schemer proxy: ${run([s, t, t, t] as unknown as Policies, 77)}`,
  );
}
