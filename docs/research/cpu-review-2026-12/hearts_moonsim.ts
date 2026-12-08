// How often does a simple always-shoot bot (seat 0) shoot the moon against
// three Conservative CPUs, vs against the legacy personas?
import {
  playGame,
  personaPolicy,
  type HeartsPolicy,
  type Policies,
} from "../../../frontend/tooling/hearts/harness";
import { moonShooterPolicy } from "../../../frontend/tooling/hearts/bots";

const games = Number(process.argv[2] ?? 200);
const tables: [string, HeartsPolicy[]][] = [
  [
    "conservative x3",
    [
      personaPolicy("conservative"),
      personaPolicy("conservative"),
      personaPolicy("conservative"),
    ],
  ],
  [
    "cautious/schemer/daring",
    [
      personaPolicy("cautious"),
      personaPolicy("schemer"),
      personaPolicy("daring"),
    ],
  ],
];
const shooter =
  process.argv[3] === "conservative"
    ? personaPolicy("conservative")
    : moonShooterPolicy();
for (const [label, trio] of tables) {
  let hands = 0,
    moons = 0,
    wins = 0,
    oppMoons = 0;
  for (let b = 0; b < games; b++) {
    const g = playGame([shooter, ...trio] as unknown as Policies, 4242, b);
    hands += g.seats[0].handsPlayed;
    moons += g.seats[0].moonShots;
    wins += g.seats[0].winShare;
    oppMoons +=
      g.seats[1].moonShots + g.seats[2].moonShots + g.seats[3].moonShots;
  }
  console.log(
    `${shooter.label} vs ${label}: games=${games} hands=${hands} seat0 moons=${moons} (${((100 * moons) / hands).toFixed(1)}% of hands) seat0 win share=${((100 * wins) / games).toFixed(1)}% CPU moons=${oppMoons}`,
  );
}
