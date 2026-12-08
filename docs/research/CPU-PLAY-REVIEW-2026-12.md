# Computer-player review: Yacht (Hard) and Hearts (Conservative), December 2026

The owner played Yacht (vs the computer, Hard) and Hearts (Conservative) in the dev environment. This review checks how well the computer players actually play, using those games' replay events, the engines, the Yacht optimal-play oracle, and the simulators. Platform does not matter here: the AI is shared code (`frontend/src/game/`), identical on iOS, Android and web.

## Summary

| Game   | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Yacht  | **Plays as designed, near-perfect on its own terms.** Every hold and category choice was checked against the exact oracle: Hard gives up about 5 points a game to perfect play, all of it inside its designed 3-point "plausible slip" allowance, and no decision broke it. It scores the upper bonus, Joker and Yacht bonus correctly. Its one strategic gap: it maximises its own expected score and never looks at yours, so late in a game it sometimes picks the higher-scoring option over the one that wins more often (about **+2 percentage points of win chance per game** left on the table). |
| Hearts | **A serious hole: the moon.** You shot the moon in **15 of 38 hands (39 %)** and won all 5 finished games. Re-running the CPU on every one of its 1,578 decisions reproduces every card exactly, so this is the rulebook, not a bug. A simple always-shoot bot succeeds **20 %** of the time against three Conservatives versus **2.7 %** against the legacy personas. Otherwise Conservative is strong (it beats the legacy table 55 % of games to a fair 25 %).                                                                                                                                        |

## Data

Dev database (Supabase branch `dev`), every game with replay events (the dev sample rate is 100 %):

| Game   | Games with replays                                      | Used                                                                                                                                                    |
| ------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Yacht  | 193, all vs-computer Hard, 7 Nov – 5 Dec                | All 193 for the computer's recorded category EVs and the score stats; the first 65 (64 usable, ~1,550 hold and 790 category decisions) replayed in full |
| Hearts | 7 (5 finished, 2 abandoned), all Conservative, 9–28 Nov | All 38 fully recorded hands                                                                                                                             |

Yacht game 22 was resumed mid-game with its first 10 rounds missing; it is excluded (its rebuilt scorecards are wrong, and it was the source of every apparent "loss above 3 points"). Game 26, abandoned after one resumed turn in round 2, is excluded from the replay for the same reason (one category decision).

---

## Yacht

### How the Hard computer is built

`frontend/src/game/yacht/ai.ts` values every option as _points now + λ × optimal expected points still to come_ and picks among near-best options with a softmax (temperature T) capped at a maximum loss Δ below its best. Hard is λ = 1, T = 0.5, Δ = 3: the oracle's exact values, with small deliberate slips. The oracle (`oracle/`) is exact for solitaire Yacht, upper bonus, Yacht bonus and Joker rules included.

### Decision quality (replayed through the oracle)

EV-loss = points of expected final score given up against the optimal choice.

| Decisions (computer, Hard)                |     n | Mean EV-loss | What Hard's softmax should give | Optimal | ≤ 1 pt | 1–3 pt | > 3 pt | Worst |
| ----------------------------------------- | ----: | -----------: | ------------------------------: | ------: | -----: | -----: | -----: | ----: |
| Holds (after roll 1 or 2)                 | 1,551 |         0.21 |                            0.19 |    79 % |   12 % |    9 % |      0 |  2.98 |
| Category choices (64 games)               |   786 |        0.012 |                           0.016 |    98 % |  1.4 % |  0.4 % |      0 |  1.58 |
| Category choices (all 193, recorded `ev`) | 2,401 |        0.014 |                               — |    98 % |  1.6 % |  0.5 % |      0 |  2.40 |

- **Total ≈ 5.2 points a game** below perfect play (5.0 from holds, 0.15 from categories), which matches the simulator's Hard ≈ 249–251 vs optimal ≈ 254.5.
- **Live play matches the design.** The observed loss (0.21 a hold) is what the Hard softmax predicts for those exact positions (0.19). There is no extra error from the app (the live game hook, the replay, or the scorecard state).
- **No decision exceeded the 3-point cap.** The biggest slips are close calls between holds, e.g. 6-5-1-2-4 after roll 2 in round 7: kept 2-4-5 where keeping just the 4 was worth 3 points more.
- **The computer's self-reported `ev` matches the independent replay.** The recorded `[chosen, best]` EVs agree with the replay's, so the replay data can be trusted for monitoring.

### Bonuses and the whole scorecard

The oracle's state is the full scorecard: which boxes are open, the upper subtotal (capped at 63), and whether Yacht was scored 50, scratched or open. So the upper bonus, Yacht bonus and Joker priorities are part of every valuation. They are not bolted on.

| Rate (computer)   | Live (193 games) | Simulated Hard (800) |
| ----------------- | ---------------: | -------------------: |
| Mean score        |    243.4 (sd 48) |        250.9 (sd 60) |
| Upper bonus       |           60.4 % |               64.6 % |
| Yacht (50) scored |           28.0 % |               31.3 % |

The live numbers sit within about 2 standard errors of the simulation. With decision quality matching the design exactly, the difference is dice luck, not play.

### The win-chance study

The computer maximises its _own expected score_. In a head-to-head game the goal is to _win_, which matters late in a game: when far behind, a long shot (keep chasing a Yacht) can be right; when ahead, the safe points can be right.

**Method.** At every computer decision from round 9 on (categories) and round 10 on (holds), the top options by expected score (up to 5, within 25 points) were each played out 1,000 times (600 in the simulation). Both players then played expected-score-optimally to the end, with the same dice across options. An option "wins" a decision when its win chance beats the expected-score choice's by more than 2 standard errors and by at least 1 percentage point.

| Sample                           | Late decisions | Expected-score choice also best for winning | Win-chance choice clearly better | Win chance gained per game |
| -------------------------------- | -------------: | ------------------------------------------: | -------------------------------: | -------------------------: |
| Your 64 games (live)             |            673 |                    77 % (rest within noise) |                         27 (4 %) |                **+1.9 pp** |
| 300 simulated Hard-vs-Hard games |          3,394 |                    78 % (rest within noise) |                         93 (3 %) |                **+1.8 pp** |

**Examples from your games.**

- Game 39, round 12, computer 196 vs you 201, dice 4-2-3-4-3: expected score says scratch Four of a Kind (keep Threes open for later), win chance **68 %**; scoring Threes now wins **96 %**.
- Game 42, round 13, computer 212 vs you 249 (your card finished), first roll 2-6-3-3-3, only Large Straight open and Yacht already scored 50. A Yacht of threes would be worth 140 (100 Yacht bonus plus 40 in Large Straight under the Joker rule), so expected score says keep 3-3-3: **9 %** to win. But any 40 wins the game, so going for the straight instead wins about **17 %** (at least: the study only tried the five best holds by expected score). The score-maximiser chases points it does not need.
- Most switches are small (1–5 pp). In the simulation they fall in rounds 10–13 (89 of 93), 54 of them holds and 39 category choices. The big ones are endgames where the score needed is known. Example: 37 behind in round 12 with 4-2-3-2-2, expected score says Ones (3.5 % to win), but scratching Yacht keeps a 51 % chance alive.

**What a fix would cost.** A win-aware Hard needs, for each late decision, either rollouts (the study used ~1 s per decision on a laptop-class CPU: too slow for a phone turn) or a precomputed table of final-score distributions per state, from which P(win) against the opponent's distribution is cheap. That is a real piece of work for a ~2-point win-rate gain. It also makes Hard _stronger_, where today Hard already wins 106 of 180 decided games against you (59 %). Worth doing only if a stronger top tier is wanted (for example an "Expert" level), not to fix a bug.

### Your own play (for comparison)

Category choices only (your holds are not recorded in enough detail to score): mean EV-loss **0.56 a decision, about 7 points a game**, against the computer's 0.15. The most common costly patterns were: putting a low roll in Ones when Twos was the better dump (14×), using Four of a Kind or Chance where a long-shot Yacht scratch was better (14×), and taking Sixes when Three of a Kind was worth more (7×). Game 55, round 12: 4-3-1-5-6 went into Large Straight for 0 with Small Straight (30) open. That looks like a mis-tap, which might be worth a look as a UI question (confirm before scoring 0 in a box that a better box could take?).

---

## Hearts

### How Conservative is built

`frontend/src/game/hearts/conservative/` plays "nullo" from a short rulebook ([CONSERVATIVE_AI.md](../hearts/CONSERVATIVE_AI.md)): duck when possible, shed dangerous cards, get rid of Q♠ the first time it cannot win, pass Q♠/A♠/K♠ (unless spades are protected) and then high hearts. It is deterministic and never tries to shoot the moon. Its only moon defense is **P7-MOON-GUARD**. It switches on when one opponent holds every point taken **and has at least 10 points** (`MOON_THRESHOLD`). Then it keeps its highest heart, takes a pointed trick from the shooter only when it plays last or holds a certain winner, and never completes the moon with Q♠.

### Determinism check

Every recorded computer decision was re-run through `choosePass` / `choosePlay` on the rebuilt position:

- passes: **96 / 96** identical; plays: **1,482 / 1,482** identical.

So the shipped app plays exactly the documented rulebook, and the replay data is complete and trustworthy.

### Results

| Measure                              | Value                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Hands                                | 38 (32 with a pass, 6 hold hands)                                                                      |
| Moons shot by you                    | **15 (39 %)**, all in pass hands: 15 of 32 pass hands, **0 of 6** hold hands                           |
| Moons shot by the computers          | 0 (by design)                                                                                          |
| Finished games won by you            | 5 of 5                                                                                                 |
| Non-moon hands: points per hand      | you 8.9, each computer 5.7                                                                             |
| Non-moon hands: who took Q♠          | you 7, computers 16                                                                                    |
| How often P7-MOON-GUARD chose a card | **2 of 1,482 plays**                                                                                   |
| Principles behind the plays          | forced 361, P1-duck 385, P6-discard 337, P2-free-trick 145, P9-exit 121, P3-shed 92, P5-queen 39, P7 2 |

Outside the moon, Conservative plays good, careful Hearts: in non-moon hands it took fewer points than you and you ate the queen in 7 of 23. The whole difference in results is the moon.

### Why the moon gets through

1. **The pass hands you control.** Conservative's pass (P8) is Q♠, A♠, K♠ (when spades are short) and then its highest hearts, then aces and other "dangerous" high cards. That is the standard way to avoid points, but it gives the receiver the exact cards a moon needs. In 11 of your 15 moons you received Q♠, A♥, K♥, A♠/K♠ or side-suit aces in the pass. You never shot in a hold hand, where nothing is passed.
2. **The alarm is late.** The threat needs 10 points held by one player. In your moon hands it first became true at **trick 6 to 11** (median 8). By then the computers have usually passed or discarded the hearts that could stop you.
3. **The computers feed the shooter.** When void, P6 discards the highest high heart first, and P5 dumps Q♠ "the first time it cannot win". P5 even outranks the moon guard unless the moon is already complete. On your winning tricks the computers discarded up to 9 hearts in a single moon hand.
4. **The guard is passive.** P7 takes a trick from the shooter only when the computer plays last or holds a card nothing can beat. There were almost no such chances once the threat was on (the replay found 1 missed chance across the 15 moon hands). The legacy personas (`aiConsiderations.ts`, `rateMoonThreat`) treat a lone point-holder as a threat from **2 points** (fully at 4). They also actively steer pointed tricks to _any_ non-shooter, weighing the odds that someone after them can overtake.

### Simulation: how exploitable is it?

`tooling/hearts` harness, 300 games per row, seat 0 = the `moonShooterPolicy` bot (always tries), seats 1–3 as listed:

| Table                                             |    Bot shoots the moon |  Bot's win share |
| ------------------------------------------------- | ---------------------: | ---------------: |
| 3 × Conservative (shipped)                        |    **20.4 % of hands** |           10.5 % |
| Cautious / Schemer / Daring (legacy)              |                  2.7 % |            0.3 % |
| Conservative bot vs 3 × Conservative (no shooter) | 0.2 % (39 by the CPUs) | 26.3 % (fair 25) |
| Conservative bot vs legacy table                  |                  0.1 % |       **55.3 %** |

Quick prototypes of the obvious fixes (temporary local edits, reverted; not shipped):

| Change to Conservative                                                     | Bot moon rate | Normal-play check (Schemer's win share vs 3 CPUs) |
| -------------------------------------------------------------------------- | ------------: | ------------------------------------------------: |
| none                                                                       |        20.4 % |                                             6.8 % |
| Moon alarm at 6 / 3 points instead of 10                                   | 20.1 / 19.6 % |                                       6.5 / 6.8 % |
| Keep A♥/K♥ when passing (a stopper)                                        |        17.6 % |                                             6.2 % |
| Never discard hearts or Q♠ onto a threatening shooter's trick (alarm at 3) |        16.0 % |                                             7.2 % |
| All three (alarm at 1–3, keep stopper, no feeding)                         |         ~14 % |                                         5.0–6.0 % |

None of these comes close to the legacy table's 2.7 %, and none hurts normal play. A fix needs the _active_ part of the legacy defense: break the moon by getting any non-shooter to win a pointed trick early, and keep or lead a heart stopper. Small threshold changes are not enough.

### Owner direction (5 Dec) and a prototype of it

The owner plays an aggressive moon game, so the live rate overstates what most players will see. The direction for the defense:

- **Notice sooner.** A bold move might be a player who does not know what they are doing, or one with a plan; treat it as a threat early.
- **Once a moon is on, someone else must take a point, and that can be me.** Taking a trick, even one with Q♠, is better than letting a moon through: 13 to me beats 26 to me and everyone else. It also keeps the game going, where a moon can push another player over 100 before anyone can react.
- **Each computer acts alone, on its own view.** A computer sees only its own hand and the cards played. It cannot count on another computer to cover. If it sees a moon threat, it takes full action itself.

Conservative stays conservative otherwise: no moon attempts of its own and no extra risk outside a threat.

**Which half leaks: pass or play?** Mixing the two (moon-bot table, 300 games each):

| Pass / play                                     | Bot moons | Bot win share | Schemer proxy win share (normal play) |
| ----------------------------------------------- | --------: | ------------: | ------------------------------------: |
| Conservative pass / Conservative play (shipped) |    20.4 % |        10.5 % |                                 6.8 % |
| Legacy (Cautious) pass / Conservative play      |    18.8 % |        10.0 % |                                 8.3 % |
| Conservative pass / legacy (Cautious) play      |     4.5 % |         0.3 % |                                33.7 % |
| Legacy pass / legacy play                       |     3.0 % |         0.7 % |                                42.5 % |

**The leak is the play, not the pass.** Conservative's pass is fine with a defending player behind it. The legacy play defends but is far weaker in normal play (a Schemer proxy wins 34–43 % against it, against 7 % against Conservative).

**Prototype of the owner's rule** (temporary edits, reverted). Each computer, on its own view:

1. **Threat:** one opponent holds every point taken (from the first point), or has won every trick so far (3+).
2. **Follow:** if the threat is winning the trick or still to play, win it with the highest card that beats the current winner. This applies to any trick, pointed or not, Q♠ inside included.
3. **Discard:** never feed hearts or Q♠ onto a trick the threat is winning or can overtake; no Q♠ under the threat's A♠/K♠.
4. **Lead:** lead to win (the top heart once hearts are broken, otherwise the card fewest out cards beat), instead of the safest loser.

| Step added                                           | Bot moons | Bot win share | Schemer proxy (normal play) |
| ---------------------------------------------------- | --------: | ------------: | --------------------------: |
| Shipped                                              |    20.4 % |        10.5 % |                       6.8 % |
| 1 + 2 + 3 (threat from 1 point or 3 straight tricks) |    12.8 % |         5.7 % |                       8.7 % |
| 1 + 2 + 3 + 4 (lead to win)                          | **9.6 %** |     **1.3 %** |                   8.2–9.2 % |

The bot's moon rate halves and its win share falls from 10.5 % to 1.3 %, below the legacy table's. Normal play barely moves (the Schemer proxy's share is within about 2 points; 300 games give roughly ±1.5). The rest of the gap to about 3 % is tuning for the story, not a new idea: when to lead which heart, whether the 3-trick signal should also cover "won every trick with high cards", and keeping a stopper in the pass.

---

## Recommendations

1. **Hearts — an active moon defense for Conservative (high priority), per the owner's direction above.** Filed as #4125. Add it to the rulebook as a principle that outranks P5's queen dump and P1's duck while a threat is on. The threat: one opponent holds every point, from the first point, or has won every trick so far. The response, each computer on its own: win tricks the threat is winning or can still overtake (Q♠ included), never feed it points, and lead to win. **Acceptance gate:** `moonShooterPolicy` vs 3 × Conservative at or below about 3–5 % of hands and its win share at or below about 2 % over 1,000+ games, with normal strength unchanged (a Schemer proxy's win share against 3 × Conservative within noise of today's, and Conservative still clearly ahead of the legacy table). The moon-bot table should become a standing simulator gate. The prototype above reaches 9.6 % / 1.3 %.
2. **Hearts — pass (lower priority, a fallback inside #4125).** The pass is not where the moon leaks (the mixing table), so keep the textbook pass unless the tuned defense still falls short; keeping one A♥/K♥ stopper is then the first thing to try.
3. **Yacht — no fix needed.** Hard plays as designed, the replay data is consistent, and the score gap to the simulator is luck.
4. **Yacht — owner decision: a win-aware top tier?** Filed as #4126 (`blocked:owner-decision`). Playing to win instead of to score is worth about +2 pp win chance a game. It needs a precomputed score-distribution table or on-device rollouts. Only worth it for a new, stronger level (e.g. "Expert"). Hard already beats you 59 % of decided games.
5. **Yacht — vary the difficulty.** The maintained grading tool is #4127. All 193 games were Hard. The same oracle-regret check on Easy and Medium games would confirm their designed slips (λ 0 / 0.4) behave live as they do in the simulator.
6. **Yacht UI (minor):** Already covered by #4092 (the zero-score confirm, in device QA). It suggested a confirm when scoring 0 in a box while another open box would score (game 55, round 12 looks like a mis-tap).

## Reproducing

The analysis scripts are in [`cpu-review-2026-12/`](cpu-review-2026-12/), with the SQL that exported the data. They run with `npx --prefix frontend tsx <script>` after `npm ci` in `frontend/`. They read the exported games from the paths at their top.
