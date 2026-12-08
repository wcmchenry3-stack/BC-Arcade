import {
  playGame,
  personaPolicy,
  type Policies,
} from "../../../frontend/tooling/hearts/harness";
import { moonShooterPolicy } from "../../../frontend/tooling/hearts/bots";
const games = Number(process.argv[2] ?? 300);
const C = personaPolicy("conservative");
const run = (pol: Policies, seed: number) => {
  let hands = 0,
    moons = 0,
    win = 0,
    pts = 0;
  for (let b = 0; b < games; b++) {
    const g = playGame(pol, seed, b);
    hands += g.seats[0].handsPlayed;
    moons += g.seats[0].moonShots;
    win += g.seats[0].winShare;
    pts += g.seats[0].points / g.seats[0].handsPlayed;
  }
  return {
    moonPct: ((100 * moons) / hands).toFixed(1),
    winPct: ((100 * win) / games).toFixed(1),
  };
};
const a = run([moonShooterPolicy(), C, C, C] as unknown as Policies, 4242);
const b = run([personaPolicy("cautious"), C, C, C] as unknown as Policies, 99);
const c = run([personaPolicy("schemer"), C, C, C] as unknown as Policies, 77);
console.log(
  `T=${process.env.HEARTS_MOON_T ?? 10} keepStopper=${process.env.HEARTS_KEEP_STOPPER ? 1 : 0} | moon-bot vs CPUs: moon ${a.moonPct}% of hands, bot win ${a.winPct}% | cautious vs CPUs: cautious win ${b.winPct}% | schemer vs CPUs: schemer win ${c.winPct}%`,
);
