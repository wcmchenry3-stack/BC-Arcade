# Starswarm

**Category:** Arcade
**Tier:** TBD
**Status:** In Development (early)

## Narrative Premise — Combat Pilot Perspective (provisional)

> **Gameplay and soundtrack boundary:** The patrol/search imagery below is **internal emotional backstory, not a literal playable phase**. Star Swarm opens in combat with enemy formations immediately present, and fighting is effectively continuous. The BGM is a single independent composition, **not synchronized to enemy spawns, Carrier arrivals, fights, or other events**. In-game sound effects communicate those events, and BGM must work beneath them regardless of musical position. References to seeking contact or waiting describe the pilot's mission and psychology, not extended gameplay downtime or required music cue timing.

Star Swarm is **not** a civilian vessel accidentally encountering a dangerous unknown. The player's ship is a **military combat craft** operating in contested space, armed and prepared to confront a **known hostile force**. Its mission is to **seek out and engage** hostile invaders, not simply explore or avoid them. The exact location and timing of an engagement can surprise the pilot, and the enemy's tactics and numbers can remain uncertain, but the enemy's existence and hostile intent are not a mystery.

In the imagined wider mission the combat craft searches for contact, but **the playable run begins in an active engagement**. Enemy formations appear right away and attacks continue throughout; the ship is prepared with weapons, upgrades and potential allied support (Buddy). The dramatic emotion is **vigilant determination, readiness, courage and purposeful pursuit**, mixed with danger and uncertainty—not passive wonder or the fear of a civilian hoping to escape. This is a **working narrative direction**, not a finalized lore bible. Avoid assigning names, factions, origins, political motives, commanders or definitive backstory until deliberately designed.

### Pilot's perspective — professionalism without fearlessness

The protagonist's species and identity are **not established**; human-like qualities are a creative lens, not confirmation that the pilot is human. The pilot is a trained professional who believes in the mission and intends to seek out and engage the enemy, but **professional commitment does not cancel fear**. In the pilot's imagined experience, vigilance, apprehension, doubt and an awareness of mortality can coexist with practiced action. The uncertainty of combat may bring fear even when enemies are already present and the fighting is continuous. The working emotional model is the familiar wartime contrast between long periods of waiting and anxiety and brief moments of extreme danger—not a literal gameplay-time ratio or a historical statistic.

The pilot is neither a helpless explorer nor a fearless, jovial action hero. Courage means proceeding **despite** anxiety. The tone is serious, restrained and grounded; triumph, when it arrives, should feel earned rather than celebratory or cartoonish. Maintain unknowns about hostile tactics, immediate encounters and the wider conflict without inventing definitive lore. This premise is **internal guidance for game and sound design**, not marketing copy or published canon.

### Refined music direction — readiness, dread, and contact

Support the contradiction: the pilot **wants to find** the known enemy and **dreads the moment of contact**. The music should convey purposeful combat readiness, persistent forward motion, and pressure beneath apparent control, with occasional contrasting surges. Avoid constant action rhythms, upbeat victory music, generic ominous drones and a stereotypical warrior march. Leave negative space and uncertainty while sustaining forward intent. The game's immediate combat audio remains with the existing sound-effects system; the soundtrack supplies psychological context without demanding attention.

### Gameplay tempo versus pilot psychology

Star Swarm's **actual gameplay has little or no downtime**: sustained shooting, successive enemy waves, tactical threats and near-continuous player engagement. The wartime contrast between waiting/anxiety and sudden danger describes the pilot's **psychological outlook**, not a request to add long quiet gameplay passages or make most of the soundtrack inert.

**Belief in the mission is fundamental and positive**. The pilot accepts the task, trusts its purpose, actively seeks contact and intends to fight effectively. Anxiety and dread coexist with that conviction; they do not erase it. The target is **serious without relentless depression, adventurous without joviality, and courageous without fearlessness**. The pilot is not hesitant to do the job, even when afraid of what the job may bring.

### Musical pacing references (not transcription targets)

- **BG-1 and BG-2** feel comparatively fast-moving, with emphatic beginnings and frequent changes in musical foreground, energy and direction, while remaining dark and mysterious.
- **BG-3** is slower in its apparent pacing but has **relentless, slightly swaying momentum**, with continued development rather than long inert held passages.
- **BG-4** contributes ominous space color and an uncanny moment, but not the target level of musical movement.

The score may breathe, retreat or change emphasis without losing forward propulsion. **Psychological uncertainty is not musical stagnation.** Maintain serious mission conviction and readiness beneath waves of vigilance, anxiety, suspense and danger. Music supports and leaves room for continual gameplay SFX.

### Implications for background music

The music should sound like an **armed patrol pressing toward an encounter with a known enemy**. It should feel mission-driven and proactive from the outset: readiness and momentum underneath dark, gritty, ominous sci-fi atmosphere. Mystery concerns **where and when the enemy will appear, how the enemy will attack, and what lies beyond the next engagement**, not whether an alien threat exists. The sound should give a call to action and willingness to engage, rather than evoke a vulnerable passenger ship hoping nothing happens.

The soundtrack remains secondary to gameplay and combat SFX; it should avoid continuously scoring every threat or turning into bright heroic fanfare. Prioritize urgent-but-controlled musical phrasing, small decisive gestures, strategic withdrawals, renewed pushes, and unsettling harmonic surprises. Preserve the convincing deep-space timbre from earlier auditions without allowing it to become stagnant contemplation. See music epic #3635 and audition #3642. All soundtrack arrangements and final narrative specifics remain subject to owner review.

## Overview and Core Loop

Star Swarm is a score-attack arcade shooter. The player moves horizontally near the bottom of the
screen while the ship auto-fires upward. Survive successive enemy waves, destroy higher-value
targets, collect temporary power-ups and run-long ship upgrades, and push the score as high as
possible before all lives are lost.

A fresh run starts with **3 lives**, **Guns L1**, **Hull 0**, score 0 at wave 1, and the selected
Starfleet difficulty tier.

The ship is clamped to the playable horizontal bounds. Firing is continuous while gameplay input is
active during combat (never during swoop-in, the pickup wait after the last kill, or the wave-clear
extraction — see [Wave Structure](#wave-structure)).

> **#2776 refinement boundary.** This document describes current `dev`. Every #2776 child story
> has landed: the wave lifecycle (#2842), the staged Carrier encounter (#2843), the asteroid
> battlefield rules (#2844), Buddy as an allied ship (#2845), the edge-drag regression (#2846) and
> upgrade-pickup communication (#2847).

## Controls

- Drag horizontally to move the player ship. Each new touch anchors on the ship's current position (including during the pre-wave countdown, when the engine is frozen), and reversing at either edge moves the ship immediately. While the wave-clear autopilot flies the ship (#2842) the drag is ignored; a drag held through it picks up from the ship's new position rather than snapping back under the finger.
- The ship auto-fires; there is no ammunition economy.
- Pause suspends the run; leaving the screen (the header's Back) or the app, even with the New Game picker open, saves it for resume. On the picker, Android's hardware Back and web's Escape close it and return to the paused run (#3463); with no run under the picker (cold start, a finished run) they start a run like Start. The picker covers the header, so a "Lobby" chip floats over it near the Back arrow's position (mirrored in right-to-left) (#3969): it does what the header's Back does (saves a held run, then returns to the lobby) and never starts a run.
- New Game starts a clean run and abandons the old server session if one is open.
- Development-only tuning controls are test aids, not player rules.

Shared input/accessibility conventions: [GAMEPLAY_STANDARDS.md](../GAMEPLAY_STANDARDS.md).

### Drag robustness and the stuck-ship report (#4079)

The pan gesture (`components/starswarm/Controls.tsx`) is built once per mount (`useMemo` on the canvas ref) and reads `scale`, the drag-zone height, `isPaused`, `isLiveRun` and `onPause` through refs, so a re-render mid-drag (score changes re-render the screen) never hands the gesture handler a reconfigured gesture. It stays on the builder API (`Gesture.Pan()`), which react-native-gesture-handler 3.5.0 still supports. A layout change mid-drag (a new `scale`) re-anchors on the ship, so it carries on from where it is instead of jumping. Every `onBegin` anchors on the canvas's commanded X, falling back to the engine X and then the centre when one is not a finite number. The lift-off counts as a move: a pan's END carries the touch-up's translation, which neither platform's recogniser sends as an `onChange`, so `onEnd` applies it under the same rules as a move (clamp, edge re-anchor, re-anchor on a ship moved elsewhere, ignored during Extraction), and never for a cancelled or failed gesture. Before, a lift beyond the last move (a fast flick, or an injected swipe whose moves fell behind under CI load: Android's `input swipe` stops sending moves at its deadline and then lifts at the end point) left the ship part of the way there, which is how `edge-drag.yaml` flaked with the ship stuck at `ship-x: 296`. `applyDrag` (`game/starswarm/drag.ts`) never returns a non-finite X: an unusable scale (0, negative, non-finite), translation or anchor holds the last good X and re-anchors on it; `clamp` sends NaN to the midpoint; `GameCanvas.setPlayerX` ignores a non-finite X.

**`starswarm.shipStuck`** (`game/starswarm/stuckShipReport.ts`): a Sentry warning, not a breadcrumb (the boundary breadcrumb stays as context, but a breadcrumb alone never leaves the device). Search: `message:starswarm.shipStuck`. The detectors judge the finger itself, not Controls' clamped output: a stale anchor keeps that output pinned at the edge, equal to the engine X, while the finger moves away. Three kinds, each a pure exported function:

- `unresponsive`: during one drag, the finger has moved at least 24 canvas px in a direction the ship can follow since the engine ship last moved by 1 px and the drag's command last changed by 1 px, and the ship has been still for at least 500 ms, while the player drives the ship (SwoopIn, Playing, and the pickup wait `ClearAwaitingPickups`, where the player still steers) and the engine ticks (not paused, no pre-wave countdown). Within 24 px of an edge only movement **away** from that edge counts; 24 px or more from both edges, movement either way counts. Catches a stale or lost anchor (the #4079 symptom: the command stays pinned at the edge while the finger moves away) and a ship held after an unusable event. Not reported: edge-hugging (the finger moving on outward past the edge), a finger held still, Extraction (the autopilot has the ship), and a fast flick whose overshoot the clamp threw away (the command moved, which resets the reference). Limit: a command that keeps changing while the engine ignores it resets the reference each time, so it is not caught here (that would take a broken canvas ref).
- `noChange`: once per gesture, at `onEnd` (or `onFinalize` without one). The gesture ended at least 24 canvas px from the last translation an `onChange` delivered, or delivered no `onChange` and ended 24 px from where it began: the gesture library dropped the moves. Since the lift-off is applied (above) the ship still ends where the finger lifted; the event reports the missing moves themselves.
- `offCanvas`: the engine's `player.x` is not finite or lies outside `[hw − 0.5, canvasW − hw + 0.5]`, in any phase but Extraction. `setPlayerX` now drops non-finite values, so this mostly catches a restored or corrupted state or an engine bug; it is kept because it costs three comparisons per check.

Blind spot: a gesture that delivers no callbacks at all (no `onBegin`, no `onEnd`) leaves nothing to judge and is not detected.

When it runs: Controls writes the drag's numbers into one module-level object on each pan event (field writes, no allocation). GameCanvas's JS frame loop calls `checkShipStuck` once per frame after the tick; it returns after one comparison unless 250 ms have passed. Nothing runs in the Skia frame build. Web never runs the frame check (`GameCanvas.web.tsx` does not call it, and web never initialises Sentry). Controls unmounting forgets the drag, so a drag that never saw `onFinalize` can't make a later visit look stuck.

**Never uploaded mid-run.** A detection builds the event once and holds it. It is sent only when the run is paused (which is also what leaving the app does: Controls flushes when `isPaused` turns true, since the frame loop stops in the background and the process may be killed there), at game over, or when Controls unmounts (leaving the screen). The pre-wave countdown and Extraction are mid-run and keep it held.

Payload (numbers and enums only, no ids or free text): tags `kind` (`offCanvas` / `unresponsive` / `noChange`), `side` (`left` / `right` / `unknown`), `phase`, `rnghVersion` (`game/starswarm/rnghVersion.ts`, a constant a test ties to the installed react-native-gesture-handler); extra `playerX`, `playerXFinite`, `commandedX`, `rawX`, `anchorX`, `translationX` (the last delivered), `endTranslationX`, `fingerInwardPx`, `changes` (onChange count this gesture), `scale` (0.01), `wave`, `dragActive`, `msShipStill` (positions to 0.1; −1 for a non-finite or unknown value).

**Volume, caps and dials.** About 2 KB per event with the SDK's device context; no screenshot or attachment. At most 1 per app process (all kinds together), counted at detection whether or not Sentry's throttle then lets it through, so a spent hourly budget never turns into a retry every 250 ms. Store builds send only in a 25% share of processes, decided once per process on the first detection; a sampled-out process returns before any maths after that, and a healthy ship never spends the sample. `captureThrottledMessage` adds its once-per-session key and the shared hourly budget. Per game and per day: a healthy release sends ≈ 0. Worst case, a bug that sticks every store player's ship: ≤ 1 event ≈ 2 KB per process in 25% of store processes, however many games each launch plays. Each launch is a new process, so per day it grows with launches: ≤ 0.25 × launches × 2 KB per device per day. Dials, no release needed: the server Sentry dial (`utils/sentryDial.ts`, `CLIENT_SENTRY_ENABLED` / `CLIENT_SENTRY_SAMPLE_RATE`) applies in `beforeSend`; the targeted kill switch is a Sentry inbound filter on the `starswarm.shipStuck` message. The Sentry alert rule on `message:"starswarm.shipStuck"` (first seen / regression) is set up in Sentry, not in code. Tests: `game/starswarm/__tests__/stuckShipReport.test.ts` (detectors, the flick regression, held event, cap, spent budget, sample, dial, unmount reset), `components/starswarm/__tests__/GameCanvas.test.tsx` (the frame loop holds and then sends it), `Controls.edgeDrag.test.tsx` (`noChange` through Controls, the flush on pause, the unmount reset).

**Test hooks** (builds with `EXPO_PUBLIC_TEST_HOOKS=1` only): `__starswarm_getPlayerX()` returns the engine ship's X (`state.player.x`, what is drawn) or null before there is an engine (`game/starswarm/testHooks.ts`). For Maestro, which cannot call JS, the screen shows a small `ship-x: <int>` line, testID `starswarm-debug-shipx` (`components/starswarm/ShipXDebug.tsx`), polled at 4 Hz and never mounted in other builds; the line is test-only and not translated. Under it, testID `drag-debug-starswarm` (#4106), the last drag's pan events (`game/starswarm/dragProbe.ts`, recorded by `Controls` only when test hooks are on): `drag #3 a:180 s:2.89 mv:12 lastTx:385 end:529 ok:1 fin:0 x:343` = sequence number, anchor X at onBegin (canvas units), scale, onChange count, last onChange translationX, onEnd translationX, onEnd `success` (1/0), 1 if onFinalize ran with no onEnd, commanded ship X after the gesture; `-` for an unknown or non-finite value, `drag -` before any drag. `e2e/maestro/diagnose.py` prints it under "drag debug lines at failure" when a flow fails, to tell lost moves, a lost lift and a gesture that ended without `onEnd` apart. Cost: test builds only; a few number writes per pan event, nothing stored or sent, 0 bytes. `e2e/maestro/flows/starswarm/edge-drag.yaml` drags hard right past the edge, asserts the ship pinned at the edge, drags left and asserts it moved. So that the flow never depends on surviving real play (on a slow CI emulator the run was shot down and the result card hid the line), it starts its run with `starswarm-test-safe-run` (`components/starswarm/TestSafeRunControl.tsx`) instead of Start: a test-build-only button in the difficulty picker, beside Start, shown only with the dev tools on, that starts the dev panel's New Game with infinite lives and enemy missiles and asteroids off (a dev run, off the boards), so the run is safe from its first frame. Before each `ship-x` assert the flow checks the result card (`starswarm-result-title`) is not up. Drag tests: `game/starswarm/__tests__/drag.test.ts`, `components/starswarm/__tests__/Controls.edgeDrag.test.tsx` (the Proxy mock, through the real engine), `Controls.realGesture.test.tsx` and `Controls.dragRelease.test.tsx` (the real gesture handler through `react-native-gesture-handler/jest-utils`; the latter covers the lift-off), `game/starswarm/__tests__/dragProbe.test.ts` and `Controls.dragProbe.test.tsx` (the drag line).

## Difficulty Tiers

| Tier                 | Score multiplier | AI parameter scale |
| -------------------- | ---------------: | -----------------: |
| Ensign               |               1× |               0.70 |
| Lieutenant J.G.      |             1.5× |               1.00 |
| Lieutenant           |               2× |               1.15 |
| Lieutenant Commander |             2.5× |               1.30 |
| Commander            |               3× |               1.50 |
| Captain              |               4× |               1.70 |
| Rear Admiral         |               5× |               1.90 |
| Vice Admiral         |               6× |               2.15 |
| Admiral              |               8× |               2.50 |
| Fleet Admiral        |              10× |               3.00 |

The score multiplier applies to enemy kills, rout catches and wave-clear bonuses. The AI parameter
scale drives dive cadence/floor, bullet density, aimed-shot pressure, formation aggression and
several Carrier/asteroid-AI cadences or probabilities.

Ensign is additionally gentler: normal ≤3-survivor straggler aggression is disabled and the
Carrier does not launch reinforcements. Every Carrier cadence divides by `min(1.6, paramScale)`,
so Ensign's are the slowest (see [Carrier encounter](#carrier-encounter-2843)).

Each tier has its own public leaderboard partition.

## Ordinary Wave Progression

Outside boss waves, every wave contains:

- 1 Carrier;
- 4 Guardian escorts;
- 16 Elites (two rows of eight);
- 2–5 Grunt rows of eight.

| Ordinary wave formula | Grunt rows | Grunts | Total enemies |
| --------------------- | ---------: | -----: | ------------: |
| 1–2                   |          2 |     16 |            37 |
| 3–4                   |          3 |     24 |            45 |
| 5–6                   |          4 |     32 |            53 |
| 7+                    |          5 |     40 |            61 |

Boss waves replace the ordinary formation, so wave 5, 9, 13, … do not use those ordinary totals.

Progression rules include:

- max simultaneous divers: 1 on waves 1–2, 2 on 3–4, 3 on 5–6, then 4;
- dive interval shortens by wave with a difficulty-scaled floor;
- divers launched in the same scheduler tick split up (#3632, `planDiveSplits`): ordered by
  formation x, each aims `DIVE_SPREAD_PX` (70) from its neighbour, fanned around the player and
  shifted as a whole to stay `DIVE_SPREAD_MARGIN_PX` (24) inside the live canvas width, and the
  k-th waits an extra k × `DIVE_STAGGER_MS` (350) holding station before its wiggle. A waiting ship
  holds its swayed formation position (it moves with the formation) and fires exactly as it would
  in Formation; the final 350 ms wiggle is unchanged and does not fire. The aim point is
  taken when the batch fires, so a later-launching ship aims at where the player was up to about a
  second earlier (a deliberate trade-off: the fan, not the aim, is what keeps the dives apart).
  A scheduled ship holds its dive slot until it actually launches, so the effective count against
  `diveCap` is Diving plus Wiggling ships (#975 used to leave the wiggle out; that only worked while
  every wiggle was a flat 350 ms); the `diveInterval` and `diveCap` values are unchanged. A lone
  diver is unchanged. Every tier that dives from the scheduler is covered. When the straggler rule
  is in force (≤3 non-Carrier enemies left) the batch is not split: the survivors fan nothing and
  wait for nothing, they all wiggle at once as before. The plan draws no rng, but a changed run shifts the seeded
  stream from then on (still deterministic). No `Enemy` field is added. Opposite opening sweeps
  were tried and dropped;
- enemy bullet cap starts at 3 on wave 1, adds 1 every two waves, scales with difficulty, and caps
  at 24;
- Grunt aimed-shot chance starts at 10% on wave 1 and rises 5 percentage points per wave, with a
  difficulty-scaled cap;
- once ≤35% of the starting non-leader population remains, Elite/Guardian escalation latches on;
- once ≤3 total enemies remain, normal straggler aggression activates except on Ensign/routed-grunt
  endings.

## Lives, Damage, and Bonus Lives

The player starts with **3 lives** and can hold at most **5**.

Normal hit precedence is **shield → hull plating → life**. Losing a life also drops Guns by one
level, to a floor of L1.

A bonus life is earned every:

`30,000 × difficulty score multiplier` points.

Awards repeat at each threshold multiple subject to the 5-life cap. A bonus-life award grants at
least 600 ms of invincibility and the 1UP flash; it does not change game speed (the former slow
motion was removed in #3511). A threshold crossed
on the same tick as a lethal hit can rescue the player from Game Over.

## Temporary Power-Ups

Ordinary power-ups are separate from the Guns/Hull upgrade ladders.

A normal drop triggers after:

`min(12 + floor((wave - 1) × 1.5), 20) ± 2 kills`

The jitter is re-sampled after each drop. At most one ordinary power-up pickup is on-screen at a
time; salvage/hull upgrade pickups do not consume that slot. No ordinary drop spawns once the wave
is clear, except one rolled on the tick of the last kill itself (see
[Wave clear](#wave-clear-pickup-wait-then-live-extraction)).

| Lives | Shield | Smart Bomb | Lightning | Buddy |
| ----- | -----: | ---------: | --------: | ----: |
| 0–1   |    33% |        33% |       17% |   17% |
| 2+    |    25% |        25% |       25% |   25% |

- **Lightning:** 5 seconds; a continuous **beam** per gun instead of shots (#3562, see
  [Lightning beam](#lightning-beam-3562) below). It pierces the whole column, breaks rocks, and is
  **armor-piercing**: the one explicit exception that gets through the escorted Carrier's field.
- **Shield:** 5 seconds; absorbs incoming damage while active (the player's only, never Buddy's).
- **Smart Bomb:** instant; clears enemy bullets/asteroids, deals 1 damage to every alive enemy,
  respects Carrier armor, and awards normal base-score credit for kills (no dive multiplier).
- **Buddy:** launches an allied ship with its own HP that flies three attack runs, each a 3–4-shot
  spread burst whose shots stop after two hits, draws enemy fire and can be shot down. See [Buddy](#buddy-2845). Its
  shots share the player-bullet cap.

Collecting Lightning or Shield replaces the currently active duration power-up.

**Banked after the last kill (#3512).** An ordinary power-up collected once the wave is clear
(the pickup wait, including after an extraction yield hands the ship back; see
[Wave clear](#wave-clear-pickup-wait-then-live-extraction)) is **banked, not applied**: it does
nothing that wave and is stored as `bankedPowerUp`. It takes effect once, on the next wave's
first combat tick (the SwoopIn → Playing transition, after the countdown and swoop-in, so
`weaponsFree` is true): Shield and Lightning start their full 5 s, Buddy launches from the side
as usual, and the Smart Bomb fires under its normal rules (Carrier armor, base-score credit).
`applyBankedPowerUp` (`engine/powerups.ts`) does it; no timer runs while the power-up is banked.

- At most one is banked (only one ordinary pickup is ever on screen). If a second is collected
  anyway, the last one wins; both count as `collected`.
- A power-up already active at the last kill is not banked: it runs on and ends at the wave
  boundary, as before. Collections during combat apply at once, as before. Salvage and Hull
  plating are never banked: they raise their ladders at once, as before.
- The bank is kept through a life lost during the wait or the extraction, and through a pause or
  an app kill (it is saved with the paused run). A run that ends before the next wave's combat
  drops it. Drop rates are unchanged.
- **Screen:** collecting it shows `SHIELD → NEXT WAVE` (likewise `LIGHTNING`, `BUDDY`, `BOMB`;
  `hud.cueBanked*`) in the `GUNS +1` toast slot; applying it shows `SHIELD UP!`,
  `LIGHTNING STRIKE!`, `BUDDY INBOUND!` or `BOMBS AWAY!` (`hud.cueApplied*`). Each is spoken once
  (`a11y.banked*`, `a11y.applied*`). Both are read from two consecutive states in `pickupCues`
  (`render/pickupCue.ts`), so they cost no engine state and no per-frame React commit. There is no
  extra HUD panel.
- **Balance sims.** The #2880 Buddy harness strips pickups each tick, so banking does not touch
  it. The #2898 power-up economy sim is not built yet; when it is, it must count a banked
  power-up's uptime and kills in the wave it applies in (the ownership rule under
  [Per-wave stats](#per-wave-stats)) and model the 2× post-clear fall for its
  collected-vs-missed rates.

### Lightning beam (#3562)

While Lightning is active the ship fires **one beam per gun** instead of bolts
(`engine/lightningBeam.ts`): L1 one beam, L2 the twin pair, L3 the pair plus the spread pair,
from the same gun layout as `playerVolley` (`GUN_LAYOUT`), so salvage still matters. A spread
beam is a straight line at the spread pair's angle (`SPREAD_VX` against `BULLET_P_VY`, about
14 degrees). Each beam is `BULLET_C_W` (12 px) wide, the old Lightning bolt's width, and runs from
its gun on the ship's nose to the top of the screen (`y = 0`), or to the centre of the first
rock on its line: rocks are cover for the beam, as they are for every shot.

- **Damage timing: a pulse on the old fire clock.** The beam does not damage per frame. It
  pulses on the Lightning fire clock, `player.shootCooldown`: a pulse lands on a tick when the
  trigger is held, the beam is on and `max(0, shootCooldown - dt)` reaches 0, and it re-arms the
  clock to `SUPER_SHOOT_COOLDOWN` (70 ms). That is exactly the test that fired a Lightning volley
  before, so the cadence is unchanged (about 12 pulses a second at 60 fps; it rounds up to whole
  frames as the bolts did), and the 5 s total with it: `SUPER_DAMAGE` (4) × the same number of
  pulses as bolts. `tick` judges the pulse once, on the tick's starting state
  (`lightningPulseDue`), and `tickCollisions` resolves it (`resolveLightningPulse`) right after
  the bolts and before rocks absorb shots. A per-target timer was not used: one clock is simpler,
  is the old cadence exactly, and needs no state. A test pins the total against the old rule
  over a 5 s Lightning; the same scenario on the bolt engine dealt the same total to the nearer
  ship (bolts in flight could miss a far ship that swayed away, which an instant beam cannot).
- **Swept hit test (#3709).** A pulse damages every ship a beam **crossed since the previous
  pulse**, not only what it overlaps at the pulse instant. The ship's x follows the finger, and
  pulses land about 83 ms apart at 60 Hz, so an instant test let a sweep faster than about
  480 px/s skip an Elite between two pulses (the owner swept one three or four times before it
  died, in feedback on #3709). Each beam now slides horizontally from where it was at the last
  pulse to where it is now, at its current width and length (`beamSweepHitsAabb`: the ship's box
  widened by the move, which is exact). The pulse rate, the damage, piercing, the Carrier's armour
  and the look are unchanged; a held beam behaves exactly as before.
  - **State.** The ship's x at the last pulse is `state.lightningPulseX`, set on each pulse, kept
    while the beam is on with the trigger held, and removed (the key itself) otherwise
    (`withLightningPulseX`, after the collisions in `tick`). Every gun moves with the ship, so one
    x gives every beam its span: at L3 each of the four beams sweeps its own span, the spread
    pair at their angle.
  - **Instant overlap** when there is no previous pulse: the beam's first pulse, after the trigger
    is released or the beam was off (swoop-in, extraction, the dev toggle, Lightning expired or
    banked), and after a resume: a restored save, or an in-app pause ending (both canvases call
    `clearLightningSweep`, since arrow keys can move the ship while paused). A move longer than `LIGHTNING_SWEEP_MAX_PX` (300 px, a 3000 px/s
    sweep over the longest pulse gap the screens produce: 3 × the 33 ms dt cap) is a jump, not a
    sweep, and uses the instant overlap too (`lightningSweepDx`).
  - **Rocks block at the pulse instant.** The first rock on a beam's line now stops it along the
    whole span and alone takes the pulse; ships the span crossed beyond that height are not hit. A
    rock the span crossed that the beam does not touch now neither blocks nor is hit. That keeps
    rock damage as before (one rock per beam per pulse) and makes the beam's reach the one drawn.
  - **No double hits.** A beam damages a ship at most once per pulse, however long its span. Two
    beams whose spans both cross a ship each deal their pulse, as two held beams over it do.
- **Hit test.** Each beam is a rectangle on its own axis (`BeamRect`: origin, unit direction,
  length, half-width). Against a ship it is a separating-axis test against the ship's box, the
  same box a bolt was tested against (`beamHitsAabb` in `engine/geometry.ts`; for a straight beam
  it is exactly `aabb`). Against a rock it takes the rock's centre into the beam's own frame and
  runs `collideCircleAABB` there (`circleAlongBeam`), which also gives the distance along the
  beam that picks the nearest rock. A pulse deals 4 to **every** live ship its beam overlaps
  (piercing the whole column) and 4 to the rock that stops it, with the rock's hit flash; a rock
  a pulse breaks no longer stops the next beam. Each beam applies its own damage, so a ship
  under both twin beams takes 8, as under a twin volley. Kills score and count as shot kills,
  with the dive and rout multipliers, as bolts did (one shared helper, `damageShip`).
- **Armor-piercing.** The beam goes through the escorted Carrier's field: no deflection is
  counted.
- **The player-bullet cap.** Lightning spawns no bullets, so the beam is outside
  `MAX_PLAYER_BULLETS`; that cap now bounds ordinary fire and Buddy's bursts, which share it.
- **When it is on** (`lightningBeamOn`): Lightning is active, the player may fire
  (`playerFireAllowed`: `Playing` and `ClearAwaitingPickups`, #3568; never swoop-in, the
  extraction or game over) and the dev panel's "Player missiles off" is not set. A banked
  Lightning (#3512) is not active, so it has no beam until it is applied. The beam ends on the
  tick Lightning expires or is replaced (a Shield): a pulse that came due on that tick still
  lands, as the last bolt of a volley did, and nothing is drawn or dealt after it. In the pickup
  wait the beam fires and breaks passing rocks; see the stats below.
- **Stats** (`wave_completed` unchanged: no field added or re-defined). A pulse counts as one
  volley of bolts did: in `Playing`, one `combat.shotsFired` per beam, one `combat.shotsHit` per
  beam that damaged at least one ship (a piercing bolt was one hit however many ships it went
  through), and one `combat.shotsOnRocks` per beam a rock stopped. Each is at most one per beam per
  pulse, so `shotsHit <= shotsFired` and `shotsOnRocks <= shotsFired` hold. After the last kill
  (#3568) none of the three counts, as with `Bullet.postClear`; a rock the beam breaks counts in
  `rocks.broken.player` (and `runStats.rocksBrokenByPlayer`) whenever it breaks.
- **State.** The beams are derived from the player, its guns and the rocks each tick, and the
  clock is the existing `shootCooldown`; the one stored field is #3709's `lightningPulseX`. It is
  an `ADDED_STATE` field in `saveShape.ts` (out of `SAVE_FINGERPRINT`, so paused runs from before
  it still load) and is always dropped on restore: on a resume the finger is elsewhere, so the
  first pulse uses the instant overlap. `clearTransientCombat` and the wave timeline are
  unchanged. The geometry is written into a caller-owned scratch
  (`lightningBeamAt`), so neither the engine nor the renderers allocate for it per tick or frame.
- **Rendering** (`render/lightningBeam.ts`, `lightningBeamOps`): per beam, a soft blue glow, a
  blue-white body (a ribbon whose edges are jagged), that ribbon's outline stroked in pale blue as
  the edge crackle, a white-hot core and a flare on the gun (#3594 restyled it from yellow in the
  projectile look). The crackle is re-drawn every 50 ms (`CRACKLE_MS`) from a
  stateless hash of the Lightning timer, so it flickers without state and is the same on both
  canvases. `buildFrame` appends the ops after the enemies and the Carrier's telegraphs and before
  the ship; `GameCanvas.web.tsx` replays the same ops with `drawPickupOps` (the
  `render/carrier.ts` pattern), so native and web cannot drift. A charged bolt restored from a run
  saved mid-Lightning by an older build draws as a player bolt at its own width (#3594).
- **Sound.** The Lightning loop (#3560) follows the beam: `updateLoops` plays it while
  `lightningBeamOn`, so it starts with the beam, runs through the pickup wait, and stops when the
  extraction takes the ship (Lightning itself runs on to the wave boundary, beamless) or when the
  dev toggle turns the guns off.
- **Balance sims.** The #2880 Buddy harness strips pickups, so Lightning never runs in it and its
  numbers do not move (checked on #3562's PR).

## Enemy Tiers

The hierarchy is **Grunt → Elite → Guardian → Carrier**. #2843 renamed the escort tier from
"Boss" to **Guardian** everywhere: the engine's tier id (`"Guardian"`), player-facing text and
accessibility strings, docs, tests and telemetry. Boss _waves_ keep their name (`isBossWave`,
`phase.bossWave`, `a11y.bossWave`). Its sprite is `enemy/guardian.webp` (#3593 replaced the old
Kenney `enemy-boss.webp`); the code knows it as `enemyGuardian`.

| Tier     | Count / wave          | HP  | Points | Behaviour                                                                                                                                                                                                                                                                                                         |
| -------- | --------------------- | --- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grunt    | 16–40 (2–5 rows of 8) | 1   | 100    | Single shots, partly aimed; deep dives from wave 1; can ram                                                                                                                                                                                                                                                       |
| Elite    | 16 (2 rows of 8)      | 2   | 200    | Always-aimed shots; shallow dives early, deep dives + circling once ≤35% Grunts/Elites remain                                                                                                                                                                                                                     |
| Guardian | 4                     | 4   | 400    | Silent until ≤35% Grunts/Elites remain, then 3–5 shot bursts; dives when ≤3 enemies remain                                                                                                                                                                                                                        |
| Carrier  | 1 (top row, #2484)    | 8   | 1000   | Never joins the formation's dives. **Armored while any Guardian lives**: every shot that is not armor-piercing is spent on its field, Buddy's piercing burst included; only Lightning gets through. Staged boss encounter: traveling beam, twin lasers, reinforcements and its own attack run (#2843), see below. |

Diving enemies score 2×. The Carrier and Guardians are excluded from the "non-leader" thresholds
that drive Elite/Guardian escalation (`isLeaderTier`; state `startingNonLeaderCount`,
`guardianThresholdCrossed`, `guardianDeepThresholdCrossed`). `isCarrierArmored(state)` is the renderer-facing
helper for the armor state; the screen announces `a11y.carrierExposed` when it drops.

**Enemy art** (`enemy/*.webp`, drawn by `tools/assets/draw_starswarm_art.py`; design notes in
[`starswarm-art-design.md`](starswarm-art-design.md)): Grunt G2 Wasp, Elite E2 Mantis, Guardian
GD1 Scarab, Carrier C1 Queen (#3593). Since #3708 the Grunt is the bolder Wasp, with heavier rims,
more solid wings, a fuller body and a wider stinger so it does not blur into the violet nebula in
motion, and the Elite's and the Carrier's membrane wings follow it. Art only: sizes, hitboxes and
behaviour are unchanged. The same Wasp, in a hex badge, was the Star Swarm home tile icon (#3599)
until #4013 redrew the tile as an open scene from these sprites: three Wasps diving on the Arrow.

## Wave Structure

Each wave runs through one lifecycle (#2842), with the engine phase in brackets:

```
countdown (screen, engine frozen) → swoop-in [SwoopIn] → combat [Playing]
  → last kill → pickup wait, only while a pickup or an asteroid is on screen [ClearAwaitingPickups]
     (the player's guns stay live here, #3568)
  → extraction [Extraction] → hard reset → next wave's countdown
```

### Wave entry: countdown and swoop-in

A new wave opens behind the screen's 3-second countdown (`WAVE_COUNTDOWN_MS`). The engine does not
tick during it, so nothing can happen then. The formation then swoops into place (`SwoopIn`). That is
safe setup time, gated centrally in the engine:

- **No new fire, from anyone but the player's own guns.** `weaponsFree(state)` is true only in
  `Playing`. It gates enemy shots (a ship that reaches its slot early holds its fire), flak, Buddy
  bursts, timed asteroid spawns and dev-panel throws. Everything the Carrier does (beam, twin
  lasers, reinforcements, attack runs) only runs in `Playing`. The player's guns have their own
  gate, `playerFireAllowed(state)` (#3568): `Playing` and the pickup wait (`ClearAwaitingPickups`),
  never `SwoopIn` or `Extraction`. Fire is automatic, so the guns are live in the wait with no
  input; the "Player missiles off" dev toggle still applies.
- **Everyone is invulnerable.** `hazardsLive(state)` is false in `SwoopIn`, so `tick()` skips
  collision resolution entirely. No shot, rock, beam or ram damages the player or any enemy, and
  no incoming enemy can be pre-damaged.

Combat begins on the tick the last ship reaches formation, which is after the countdown has
finished. A resumed save skips the countdown and resumes in whatever phase it was saved in.

### Wave clear: pickup wait, then live extraction

When the last enemy dies (shot, rammed, rock-struck, or a routed grunt escaping), the wave is
clear (`waveJustCleared(prev, next)` marks the tick; `isWaveCleared` holds from then on). On that
tick the engine:

1. awards the wave-clear bonus (once, ×2 on a boss wave) and raises the non-blocking MISSION
   COMPLETE banner (`beginWaveClear`);
2. stops every enemy weapon and every new arrival from off-screen: `weaponsFree` and
   `arrivalsAllowed` are true only in `Playing`, so there is no new enemy fire, no asteroid entry,
   no reinforcement and no top-spawned ordinary power-up drop. The player's guns are the exception
   (#3568): they stay live in the pickup wait, below, but not in the extraction;
3. keeps everything already on screen **live and fair game**: player shots, enemy shots
   (including ones whose ship is dead) and asteroids keep moving and resolving. A hit still goes
   shield → hull → life, and can end the run through the normal death flow. A rock that a shot
   already in flight breaks can still drop salvage.

The last kill's tick is still combat, so its own drops spawn as usual: the Carrier's hull plating,
and an ordinary power-up if that tick's kill count triggers one (#3132).

**Pickup wait (#3132, #3568).** If any pickup or any asteroid is on screen after the last kill, the
wave does not go to the extraction yet. It enters `ClearAwaitingPickups` (`pickupWaitHolds`): the
player keeps the ship (input flies it, the autopilot is off), hazards stay live and pickups can be
collected. There is no autopilot chase and no magnet: the player collects pickups themselves. The
wait ends when the pickup list is empty, because each pickup was collected or fell off the screen
(or despawned), **and** every asteroid that was already on screen has left it or been broken, and
the extraction below runs as normal. A collected salvage crate or hull plate carries into the next
wave. A Shield, Lightning, Buddy or Smart Bomb collected now is banked and takes effect on the
next wave's first combat tick (#3512, see [Temporary Power-Ups](#temporary-power-ups)); one
already running at the last kill still ends at the wave boundary.

- **Guns in the wait (#3568):** the player's guns fire in `ClearAwaitingPickups` (not in the
  extraction, where the autopilot flies and does not fire), so a rock crossing the screen can be
  cracked open and a large one's salvage crate collected. A Lightning still running at the last
  kill fires its beam there too (#3562). Nothing else comes alive: enemy fire,
  flak, Buddy bursts, timed asteroid spawns, dev-panel throws, reinforcements and Carrier actions
  stay `Playing`-only, so no new asteroid ever enters after the last kill (`arrivalsAllowed`). A
  large rock cracked in the wait splits into two small rocks, as always; those are already-spawned
  material, so they hold the wait too until they leave or are broken.
- **Accuracy stays a combat stat (#3568):** a shot fired after the last kill is not added to
  `combat.shotsFired` (and so not to accuracy), and it is flagged (`Bullet.postClear`) so a rock it
  hits is not added to `combat.shotsOnRocks` either: `shotsOnRocks <= shotsFired` always holds.
  A Lightning beam pulse after the last kill likewise counts in none of the three (#3562).
  (A shot fired in combat that lands on a rock during the wait still counts as on-target.) A rock
  the shot breaks still counts in `rocks.broken`. The `wave_completed` wire contract is unchanged:
  no field was added or re-defined, only what the existing counters count.
- **Faster fall (#3512):** from the first tick after the last kill (the kill's own tick is still
  combat), every pickup on screen falls at `POST_CLEAR_PICKUP_SPEED_MULT` × its normal speed
  (`engine/tuning.ts`, default 2), a pickup already falling included, and its despawn timer runs
  at the same multiple, so the wait ends sooner. That covers ordinary power-ups, salvage crates
  and hull plates; combat-time pickups are unchanged. It is a phase branch in `tickPowerUps` with
  no per-frame allocation. At 2× a pickup released at the top still takes ~3.5 s to reach the ship
  line on a 640-tall canvas, longer than the ship needs to cross the screen (a reachability test
  in `engine.bankedPowerUps.test.ts` pins that).

- **No pickup and no rock on screen at the last kill:** the extraction starts on that same tick,
  exactly as before. No wait, no delay.
- **Salvage after the last kill:** a crate from a rock broken by an in-flight shot joins the wait.
  If it appears during the extraction while the ship still holds its lane (it has not started to
  climb), the engine hands the ship back to the player and returns to `ClearAwaitingPickups`.
  Once the ship is climbing out, the extraction runs on.
- **Safety cap:** the wait's clock is `phaseTimer` (game time: it stops while paused). It counts
  from the newest pickup's arrival. Two separate bounds, so a pickup-only wait keeps its old guard:
  with no rock on screen the wait ends at `pickupWaitMaxMs(canvasH)`, the longest pickup lifetime
  (`powerUpDespawnMs`) plus `PICKUP_WAIT_SLACK_MS` (1 s), exactly as before #3568; while a rock is
  on screen it ends at the larger of that and `rockWaitMaxMs(canvasW, canvasH)`, the rock bound
  below plus the same slack. A pickup still on screen then is removed and the extraction begins; a
  rock still on screen is left in flight and is cleared by the hard reset (below). Every pickup and
  rock leaves on its own well before that, so the cap is only a guard against one that never would.
  It stays a valid upper bound with the faster post-clear fall (#3512): pickups now leave sooner.
  **Rock bound (#3568):** `rockCrossMaxMs(canvasW, canvasH)` is a proof, not a measurement. Every
  rock is planned (`planAsteroidEntry`) at a speed of at least `ASTEROID_SPEED_MIN` (0.15 px/ms) and
  an angle of at least `ASTEROID_MIN_ANGLE` (0.3 rad) below horizontal, starts fully off-screen,
  and is dropped past the bottom (`ASTEROID_DESPAWN_MARGIN`) or a side (`ASTEROID_SIDE_MARGIN`).
  Falling needs at most `py` px and sideways at most `px` px; a rock leaves by whichever comes
  first, so the worst case is `max over angle of min(py / (s sin a), px / (s cos a - c))` at the
  minimum speed, where `c` is the split speed (`ASTEROID_SPLIT_VX`: a child's vx is its parent's
  plus or minus `c`, its vy is kept). The two terms cross at a closed-form angle (or the minimum
  angle, on a flat canvas). A steep rock can have almost no sideways speed, so only the vertical
  term bounds those. Numbers (rock bound / rock cap): 360 x 640 about 8.3 s / 9.3 s, 390 x 844 about
  9.7 s / 10.7 s, 1024 x 768 about 14.8 s / 15.8 s (the pickup guard is 9.95 s at 640 and 12.5 s at
  844). The old vertical-only figure was about 16.5 s at 640. A test samples real plans (and split
  pieces) across six canvas sizes and checks each despawns inside the bound. A brute-force sweep
  (review of #3569) found the worst legal cases within about 1-2% of the bound, so it is sound and
  tight. While a rock is out, the wait's cap is the larger of the pickup guard and the rock cap,
  so a stuck pickup can be held a little longer then. Pausing stops the clock, as for pickups. A salvage crate from a
  rock cracked in the wait restarts the clock, as every arriving pickup does; crates only come from
  large rocks, of which at most `MAX_ASTEROIDS` (2) are in flight, so this cannot chain.
- **Crack cue (#3568):** when the wait holds with no pickup out and at least one **large** rock on
  screen, the HUD shows a second line in the collect cue's slot, "CRACK IT FOR SALVAGE!"
  (`phase.crackAsteroids`, spoken once as `a11y.crackAsteroids`). Only a large rock can drop
  salvage (`settleRocks`), so a wait held only by small rocks (a cracked rock's pieces) shows no cue
  and does not announce: the wave still waits for them, as for every asteroid. The line is spoken
  each time it appears, so in the rare case where a pickup hides it and then leaves while a large
  rock is still out, it is spoken again. `showCrackAsteroidsCue(state)`
  in `render/hud.ts` is published as `HudState.crackAsteroids` through the same change-gated
  `sameHud`. When a pickup is out the pickup cue wins and the crack line is off; the two never show
  together. Same position (`collectCueTop`), one line (native shrinks it, web caps its `fillText`
  width), and every locale's line is under 40 characters (`starswarmBankedPowerUps.test.ts`).
  Derived, not stored: no engine state, save shape, network, storage or telemetry. Web draws the
  same line on its 2D canvas.
- **Collect cue (#3187):** while the wait holds the cleared wave for a pickup, the HUD shows a transient
  "QUICK, GRAB 'EM — THEY CARRY OVER!" line (#3512; it was "COLLECT THE POWER-UPS!") as
  `phase.collectPowerUps`, spoken once as `a11y.collectPowerUps` (which says power-ups collected
  now carry over to the next wave, and is also the text's accessibility label). It is derived, not
  stored:
  `showCollectPowerUpsCue(state)` in `render/hud.ts` is `phase === "ClearAwaitingPickups"` with a
  pickup still out, published as `HudState.collectPowerUps` through the existing change-gated
  `sameHud` commit (so a couple of React commits per wave clear, none per frame). It disappears the
  moment the wait ends (all collected, expired or the safety cap). No engine state, save shape,
  network, storage or telemetry. It sits at 24% of the canvas height, centered: below the HUD
  columns (score and GUNS/HULL chips left, lives and power-up timer right, #3598) and the pickup
  toast, above the ship, and clear of
  the centered MISSION COMPLETE banner. The cue says "power-ups" for every pickup kind (salvage
  crates and hull plates hold the wait too). Web draws the same line on its 2D canvas. Its top is
  `collectCueTop(height)` in `render/pickupCue.ts`: 24% of the height, floored at
  `COLLECT_CUE_MIN_TOP` (112 px) so a short canvas never puts it inside the HUD stack or the toast.
  Native passes the displayed height (`round(height * scale)`, since the overlay is unscaled), web
  the engine height (its drawing is scaled as a whole). If a canvas is too short to fit the line
  between the toast zone and the centred MISSION COMPLETE banner (under ~304 px), it is placed just
  below the banner instead.
  The line is one line: native shrinks it (`adjustsFontSizeToFit`), web caps its `fillText` width.
  Every locale's line stays under 40 characters so it is still readable shrunk on a 320 px wide
  phone (`starswarmBankedPowerUps.test.ts`).
  The cue can re-appear, and is announced again, when an extraction yield (a salvage crate from an
  in-flight shot) hands the ship back to the pickup wait.
- **Pause and saves:** pausing stops the ticks, so the wait and its pickups hold still. A paused run
  saves and restores into the same wait (the phase and `phaseTimer` are part of the save). A
  banked power-up is saved too (`bankedPowerUp`, #3512). It is optional in a save and kept out of
  `SAVE_FINGERPRINT`, so a save from before banking still loads, with nothing banked.
- **Screen:** the clear sound, haptic and spoken cue fire once, on the last kill. Ship drags stay
  live during the wait (they are ignored only during the extraction), and on web a hidden tab
  pauses the wait like combat. The next wave's countdown starts when the wave number changes,
  after the extraction, as before.

**Extraction.** The engine then enters `Extraction`. It hands the ship to an AI autopilot
(`isAutopilot`): input is ignored, and the screen keeps its commanded X on the ship. Fire stays
off (#3568: the guns are live only in the pickup wait before it), and shots and rocks already in flight stay live. Nothing is frozen and nothing new
enters. The #2945 pickup chase (#3026) is retired: pickups are resolved by the wait before the
extraction begins, so the autopilot only dodges and climbs.

The autopilot (`tickExtractionPilot`, deterministic) scores candidate lanes against every
`liveHazards(state)` entry over a 700 ms lookahead and steers for the safest one at
`PILOT_SPEED`. It holds the lane for at least `EXTRACTION_HOLD_MIN_MS` (500 ms) while hazards
resolve. Once nothing can still reach it, or at `EXTRACTION_HOLD_MAX_MS` (2.5 s) regardless, it
accelerates off the top of the screen, still dodging. When the ship is off-screen, or at
`EXTRACTION_MAX_MS` (6 s) whatever happens, the hard reset runs.

### Hard boundary reset

`clearTransientCombat(state)` is the single, explicit wave-boundary cleanup. It runs just before
`buildWaveState` builds wave N+1, and it clears:

- all player shots (Buddy's shots are player-owned, so included);
- all enemy shots (aimed, burst, twin-laser, flak, and #2845's shots at Buddy) and every released
  Carrier beam (#2843);
- all asteroids;
- every Buddy ship, with its HP, remaining bursts and steering state (#2845), and any beam charge
  or attack-run brace still on a Carrier.

Nothing from wave N can interact with wave N+1. The new wave also re-centres the ship on its lane
and ends any active Lightning/Shield, as before. The one thing that crosses the boundary on
purpose is a power-up banked during the clear (`bankedPowerUp`, #3512): `startNextWave` carries it
into the new wave, which applies it when its combat starts. Falling pickups are normally gone by then: the
pickup wait (#3132) holds the extraction until every pickup is collected or off screen. Only one
that lands during the extraction's climb, or one the safety cap removed, is lost here.

**Projectile persistence.** Apart from this boundary, a projectile leaves play only by hitting
something, despawning off-screen, or a Smart Bomb. The death of the ship that fired it never
removes it: Buddy's shots fly on after Buddy dies, and a Carrier shot at Buddy still lands after
the Carrier dies. **Plug-in point:** any new transient combat entity must be cleared in
`clearTransientCombat` and, if hostile, listed in `liveHazards` so the autopilot dodges it. #2843's
released Carrier beam is both: `liveHazards` covers its length with a chain of overlapping circles.
Buddy and its shots are allied, so they are cleared but never listed; enemy shots aimed at Buddy
are enemy shots and are listed like any other.

### Boss waves

Boss waves are **5, 9, 13, …** and contain only 1 Carrier + 4 Guardian escorts.

- Guardian escalation is active from the first tick.
- All four Guardians may dive at once: the concurrent-diver cap is lifted to 4 on a boss wave
  (`diveCap`, #3139). Ordinary waves keep the `maxDivers` caps.
- Carrier beam cadence is 1.5× faster in every stage (still never below its floor).
- No Carrier reinforcements: the wave has no original Grunts to refill.
- When the last Guardian dies, the lone Carrier goes straight from protected to **final stand**
  (the most aggressive stage), so the lone-Carrier climax stays active: fast twin fire, beams and
  attack runs until it dies. That tick is announced once, as the armor drop.
- No timed asteroid spawns, and nothing carries in from the previous wave (#2842 hard reset).
- Wave-clear bonus is doubled.
- CARRIER SIGHTED banner/sound/accessibility announcement play during entry.

The old Free Fire Zone / shooting-gallery bonus wave no longer exists.

## Carrier Encounter (#2843)

The Carrier is a staged boss encounter. Its code lives in `tickCarrier` (`engine/carrier.ts`);
the stage is derived from the live roster (`engine/roster.ts`).

### Stage looks (#3625)

All code-drawn in `render/enemies.ts` (shared by native and web; they only read existing state, and
shimmer on the effect clock `nextDiveTimer`, so a paused game stands still):

- **Armoured** (a Guardian alive): a translucent pink-violet hive-shield bubble around the Carrier
  (soft fill, a rim that breathes, six hex-cell hints drifting round it), replacing the old #2484
  ring, plus an energy link (glow, core and a bead of light) from each _living_ Guardian in
  formation to the bubble's rim. A dead Guardian's link is gone with it. A Guardian that dives, swoops
  in or returns fades its link out linearly over 40 px from its formation slot (none beyond) and it
  fades back in as the Guardian settles. The Carrier's own distance from its slot fades every link
  the same way (#3650), so no link shows while it swoops in or flies an attack run.
- **Exposed**: the bubble and links drop; the crack layer from #3593 is the look.
- **Final stand** (no Guardian or non-fleeing escort left): a red glow under the sprite and a red-hot tint over it,
  pulsing.

### Stages

`carrierStage(state)` returns `protected`, `exposed`, `finalStand`, or null when no Carrier is
alive. Each stage is more aggressive than the last, and the stage only escalates within a wave.

| Stage           | When                                                                       | Armor | Beam      | Twin lasers     | Attack run                        | Reinforcements             |
| --------------- | -------------------------------------------------------------------------- | ----- | --------- | --------------- | --------------------------------- | -------------------------- |
| **Protected**   | any Guardian alive                                                         | on    | 6–9 s     | none            | none                              | every 6.5–10 s, 2–3 grunts |
| **Exposed**     | the moment the last Guardian dies                                          | off   | 4–6.5 s   | every 0.9–1.5 s | every 7–11 s                      | every 5–8 s, 2–4 grunts    |
| **Final stand** | the Carrier is the only meaningful enemy left (fleeing grunts don't count) | off   | 2.6–4.2 s | every 0.6–1.0 s | every 4.2–7 s, deeper and quicker | none                       |

- Ranges are base values (`CARRIER_CADENCE`), divided by `min(1.6, paramScale)` (difficulty) and,
  for the beam only, by 1.5 on a boss wave. No scaling goes below the fair minimum spacing
  (`CARRIER_CADENCE_FLOOR`): beam 1.5 s of idle between one release and the next charge, twin 0.4 s,
  reinforcement 4 s, attack run 3 s. `carrierCadenceBounds(kind, stage, difficulty, bossWave)` is
  the source of truth; tests hold that each later stage has a shorter average and never a longer
  maximum.
- Every interval is a seeded roll (`rollCarrierCadence`, the engine's `rng()`), uniform within its
  bounds. None is a fixed metronomic reset, and a seeded run replays exactly.
- **Escalation.** On the first tick after a stage change, timers pull in. An action that just came
  online (twin fire, attack runs on exposure) rolls fresh. One already running keeps the sooner of
  its timer and a new roll from the new stage. The engine records the stage it last acted on in
  `state.carrierStage`.
- Screen events (`CarrierEvent`, raised by both canvases): the armor drop (`a11y.carrierExposed`,
  `carrierJustExposed`) and `finalStand` (`a11y.carrierFinalStand`,
  `carrierFinalStandJustStarted`). `finalStand` is raised only for exposed → final stand. A boss
  wave's lone Carrier jumps protected → final stand, and that is announced once, as the armor
  drop.

### Traveling beam

- **Charge (telegraph).** For `BEAM_CHARGE_MS` (600 ms in every stage), the Carrier shudders and
  its emitter swells. A thin line shows the column the bolt will take (`carrierBeamCharge`,
  `beamCharge` event, `a11y.carrierBeam`). Beam, charge orb and released bolt are "searing plasma"
  (#3625): red-orange body `#ff3a1a`, yellow-white core `#fff2b0`, orange glow `#ff8a3c`. Widths,
  lengths and timings are unchanged; only colours and layers changed.
- **Release.** The charge becomes an independent `CarrierBeam` in `state.carrierBeams`: a
  140 × 24 px bolt travelling straight down at 1.1 px/ms (it crosses the lane in about 0.4 s). The
  release raises the `beamFire` event (`carrierBeamJustFired`). The Carrier goes straight back to
  idle and rolls its next interval.
- **Persistence.** A released beam leaves play only by reaching the player, leaving the bottom of
  the screen, a Smart Bomb, or the wave-boundary reset. It survives the Carrier's death and the
  wave-clear extraction. Killing the Carrier mid-charge cancels only the unreleased charge.
- **Hit.** A beam that touches the ship's hurt circle is spent on it, shield-absorbed or not. So
  one beam costs at most one plate or one life (shield → hull → life), and `runStats.beamHits`
  counts it once. **Beams pass through rocks** (#2844): a released beam and an asteroid never
  interact. The beam is not absorbed, it does not damage the rock, and the rock does not block it.
  This keeps the beam a readable lane threat (a rock drifting across the lane can't silently eat it),
  and keeps rocks cover against bullets only. The beam stays in `liveHazards` alongside rocks so the
  extraction autopilot dodges both. The enemy-fire dev toggle stops a charge from releasing anything.

### Twin lasers

In the exposed and final-stand stages only: a pair of aimed shots (±14 px) per roll. They count
against `bulletCap()`.

**Finite combat capacity.** The Carrier's timers decide _when_ it fires and how much;
`chooseCarrierTarget` decides only _where_. The target is a `CarrierTarget`: the player, or (#2844)
a rock. An exposed Carrier with a live rock approaching within `CARRIER_FLAK_RANGE` (180 px,
`carrierFlakRock`) **diverts its whole twin volley to flak at that rock**. The volley is the same two
guns on the same timer, so the diversion replaces a player-directed volley and adds no cadence. The
flak bolts are marked `flak` (amber, outside `bulletCap()`; the price was the volley they replaced).
The armored Carrier never flaks (its force field handles rocks). #2845: failing a rock, an exposed
Carrier may put the volley on **Buddy** instead (`CarrierTarget` kind `buddy`, see
[Buddy](#buddy-2845)) — again the same two guns on the same timer. The #2487 per-ship flak roll no
longer applies to the Carrier.

### Attack run

In the exposed and final-stand stages only. When its roll comes up (never while a beam charges),
the Carrier **braces** for `ATTACK_RUN_BRACE_MS` (800 ms). It rears up 8 px, an orange ring (with a faint red halo) tightens
around it and a chevron shows under it (`carrierRunBrace`, `attackRun` event,
`a11y.carrierAttackRun`). It captures the player's X as it braces. It then flies its own heavy
swoop (enemy phase `AttackRun`, `carrierRunPath`). This is not a Grunt dive: it leans out, sweeps
down to the captured column and climbs back to its station in one slow, wide cubic. Exposed: 3.4 s
to 46% of the canvas height. Final stand: 2.8 s to 56%. It never reaches the player lane, so there
is no body collision. It keeps its twin-fire timer during the run, and on return it rolls the next
run.

**Path vetting (#3131).** When the brace ends, the run is checked against every live rock that is
already on screen before the Carrier commits (`pathStrikesRock`, a pure, rng-free helper in
`asteroids.ts`). Each rock is projected in a straight line (`x + vx·t`, `y + vy·t`). The run is
sampled every 100 ms (`PATH_CHECK_STEP_MS`) and each segment is swept, with the same exact
closest-approach geometry as `asteroidThreatens`, against the circle that encloses the Carrier's
rectangular hitbox: half its diagonal plus a 4 px `PATH_CHECK_MARGIN`, so a corner graze counts.
The sweep gives the time the run would first touch each rock. A candidate is rejected only if it
strikes a rock that **holding station would not have met by then**. A rock that would reach the
Carrier on station no later than the run would reach it is ignored, because it is already on
course and still hits. A rock that would reach the station only later, after the run has flown
into it, still rejects the run. The Carrier tries fixed-order alternatives (`carrierRunCandidates`): the
planned run, the mirrored lean, then a shallower run (`ATTACK_RUN_SHALLOW_FACTOR`, 75% depth) with
the planned lean, then mirrored. All of them return to the same station. If every candidate is
blocked, the Carrier stays braced on station and re-checks each tick, with `runTimer` running below
zero. After `ATTACK_RUN_HOLD_MAX_MS` (1.5 s) it stands down and re-rolls its run timer. Only the
choice made at commit time changes. A rock that enters after the run is committed, a rock still off
screen, and two moving bodies that happen to meet are all out of scope, and they collide as before.

Telegraphs never overlap: a beam charge never starts during a brace, and a brace waits for a
charge to finish. While exposed, the beam also holds for the whole run. In the final stand, beam,
direct fire and movement can combine: a charge may start mid-run, with its usual telegraph.

### Reinforcements

- A seeded interval and launch count per stage (table above). None on Ensign, in the final stand,
  or on a wave with no original Grunts (a boss wave).
- Only **vacant original Grunt slots** are refilled (`originalGruntCount(wave)` slots, taken from
  the wave's layout). The live Grunt count never exceeds the wave's original simultaneous Grunt
  population. A per-wave total cap of half the original slots (`reinforceCap`) also applies.
- **Bay-open telegraph (#3561).** When the interval runs out and a launch is possible (a vacant
  slot, cap room and population room), the Carrier opens its bay for `REINFORCE_BAY_OPEN_MS`
  (400 ms, `engine/tuning.ts`) before any Grunt appears. The pending batch is
  `state.carrierBayOpen` (ms left, 0 = shut; it counts down in `Playing` only). It is part of a
  pause save (`ADDED_STATE` in `saveShape.ts`: a save without it reads as shut, so old saves keep
  loading) and `buildWaveState` resets it to 0 at the wave boundary. A bay that could launch
  nothing never opens, so the cue and sound never promise Grunts that won't come. Since #3625 the
  glow and hatch sit on the Queen sprite's hangar bay under her abdomen (0.86 of the box down,
  0.24 of it wide), in hive pink-violet.
- **Cadence.** The cadence timer re-rolls when the bay _opens_ and keeps counting down through
  the telegraph, so launch-to-launch stays the rolled interval (the gap between launches is not
  stretched by the 400 ms). The first batch of a wave launches 400 ms after its timer first
  expires; later launches stay on the rolled interval. A stage escalation pulls the timer in
  (the sooner of what was pending and a fresh roll, #2843) on every eligible tick, with the bay
  open or shut, so one that lands mid-telegraph still shortens the next gap.
- **Attack run.** The bay only opens with the Carrier on station (`Formation` phase, no
  brace); a batch that comes due during a brace or an attack run waits, its timer un-rolled,
  until the Carrier is back. In turn an attack-run brace does not start while the bay is open
  (`CarrierCtx.bayOpen`): it waits for the bay to close, at most 400 ms, so the two telegraphs
  never overlap and the Grunts always launch from the Carrier's station.
- **Beam charge.** The bay and the beam charge form at the same point under the Carrier, so they
  never share it: the bay does not open during a charge (the due batch waits, un-rolled, for the
  release), and a charge that comes due while the bay is open waits for it to close (at most
  400 ms). Each warning is always seen on its own.
- **Launch.** When the telegraph ends, the slots, the count (stage range) and the cap are decided
  from the roster as it is then (unchanged rules), and each Grunt starts at the Carrier's bay, its
  underside centre (`x`, `y + height / 2`, where the beam charge forms too). It flies
  `bayLaunchPath` (`engine/geometry.ts`): a short drop out of the bay that swings out to
  alternating sides (wider every third ship), then settles into the slot from above. It is
  deterministic per launch index, with no `rng()`. The flight keeps `SWOOP_DURATION` and the
  200 ms stagger (a Grunt waiting its turn holds the bay point). These are ordinary Grunts: they
  can be shot and can collide at once, and the launch is not vetted against asteroids (the paths
  are short). `reinforcedThisWave`, `runStats.reinforced` and `carrier.gruntsLaunched` count on
  the launch tick, as before.
- **Cancellation.** The batch is cancelled (no Grunts, `reinforcedThisWave` untouched, the timer
  already spent) if the Carrier is gone before the telegraph ends, the same way killing the
  Carrier mid-charge cancels an unreleased beam. The same holds if the Carrier can no longer
  reinforce (it enters its final stand, or combat stops). **A Smart Bomb does not cancel it**:
  the rule is "cancel only on the Carrier going away", so a bomb that clears the Grunts and
  Elites while Guardians remain leaves the batch coming (the Carrier is still protected). A bomb
  that leaves the Carrier alone puts it in its final stand, which cancels like any final stand.
- Reinforcements never touch `startingNonLeaderCount`, so the 35% / ≤3 latches are unaffected once
  crossed. Killing the Carrier early is the wave's objective.

### Rendering and sound

`render/carrier.ts` (`carrierOps`) holds the shared geometry: the charge telegraph, each released
bolt (glow, core and a white-hot head), the brace ring/chevron and, while `carrierBayOpen` is
counting down (#3561), the bay cue: a violet glow that swells and a pale hatch that widens on the
Carrier's underside (`carrier-bay-glow`, `carrier-bay-hatch`; `carrierBayCue(state)` is the
selector, null with the bay shut or the Carrier dead). The native Picture
(`buildFrame`) appends it, and the web canvas replays the same ops, so the two cannot drift.
Sounds (#3526, table in [Sound](#sound)): `starswarm.beamcharge` (the 600 ms charge, cut to
`BEAM_CHARGE_MS`), `starswarm.attackrun` (the 800 ms brace sized to `ATTACK_RUN_BRACE_MS`, then a roar-away tail into the swoop),
`starswarm.beamfire` (release), `starswarm.reinforce` (#3561: on the **bay-open** edge,
`reinforcementBayJustOpened`, not the launch: the 1.35 s file's latch and "pfft" cover the 400 ms
telegraph and its turbine spin-up, which starts about 0.18 s in, swells into the launch;
`reinforcementsJustLaunched` stays exported but no longer drives a sound), and the boss-wave sting
(`starswarm.bosswave`) for the final stand. `playCarrierEvent` picks one per `CarrierEvent`;
only the final stand shares a file with another event.

## Buddy (#2845)

Buddy is a real allied ship, not a ghost: it has HP, it evades, enemies shoot at it, and it can be
destroyed. Its value is its own offence plus the enemy fire it draws away from the player.

### Sortie

`applyPowerUp(s, "buddy")` or a Buddy pickup launches one (`runStats.buddyLaunched`). It enters
from a side edge (picked by a hash of its id) and flies through three phases (`BuddyPhase`):

1. **Entering**: flies to its station at `BUDDY_TRANSIT_SPEED` (0.34 px/ms).
2. **OnStation**: holds a lane 55 px below the lowest ship in formation (never above 40% of the
   canvas height, never within 90 px of the player lane), strafing ±55 px about its target line.
   It makes `BUDDY_BURSTS` (3) **attack runs**: the first comes 700 ms after it arrives, then one
   every 2.2 s. For the last `BUDDY_RUN_MS` (700 ms) before each burst it lines up under its target
   and climbs 24 px, then fires one 3–4-shot spread (±20°, 0.5 px/ms) at it. Each shot is `piercing` but capped: it carries
   `pierceLeft` (starts at `BUDDY_PIERCE_HITS`, 2), loses one per ship it hits, and is spent on the
   last (that hit still lands). The counter is persisted in `saveShape`. Lightning and the player's
   own piercing carry no counter and are never capped. Its target is
   the exposed Carrier; otherwise it is the centre of the other ships on screen. The armored Carrier
   is never Buddy's target, because the field would stop the burst. A burst is only spent when
   the whole fan fits under the player-bullet cap (`MAX_PLAYER_BULLETS`, which Buddy's shots
   share). Until then Buddy holds its run, lined up. Its station time keeps running, so a blocked
   burst never stretches the sortie.
3. **Leaving**: 0.8 s after its last burst, after `BUDDY_STATION_MS` (9 s) on station, or as soon
   as the wave's last enemy dies (extraction), it peels off the nearer side edge. Bursts it has not
   fired are lost.

**Standoff.** On station Buddy never comes within `BUDDY_STANDOFF` (150 px) of the Carrier: its
lane is at least that far below the Carrier, and its evasion never dodges up into that band. So
it makes attack runs from a distance, never a point-blank pass through the Carrier. The only
exception is the floor: if the Carrier's own attack run dives deeper than the floor minus 150 px,
Buddy holds its floor lane, just above the player's.

### Durability

`BUDDY_HP` is 9 (#2880: the offense was the problem, not toughness, so HP only moved 10 → 9;
the sim also measured 8, see [Balance simulation](#balance-simulation-2880)). Hostiles damage
Buddy, and the player's shield never covers it:

| Source                                                                                      | Damage                                 | Then                                        |
| ------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------- |
| Any enemy shot (any tier, the exposed Carrier's twin fire, flak, shots aimed at the player) | the shot's damage (1)                  | the shot is spent on Buddy                  |
| Released Carrier beam                                                                       | `BUDDY_BEAM_DAMAGE` (3)                | the beam is spent on Buddy                  |
| Asteroid (`asteroidHits`)                                                                   | `BUDDY_ROCK_DAMAGE` (2), once per rock | a small rock shatters, a large one flies on |

Hostiles resolve against Buddy before the player in the same tick, so a shot that reaches Buddy
first is spent there. At 0 HP Buddy explodes and is removed (`runStats.buddyLost`,
`buddyJustLost`, which drives the screen's `a11y.buddyDown` announcement). Its unfired bursts go
with it. The shots it already fired are separate entities and fly on.

The HP bar is shared geometry (`render/buddy.ts`, `buddyOps`). It shows one pip per hit point
above the ship: cyan, then amber at half, then red at a quarter (#3592 restyle, the generator's
`CYAN` and `STINGER`). A hit flashes a red ring. The native Picture appends it after each Buddy
sprite, and the web canvas replays the same ops. The sprite is `buddy-escort.webp` (B1 Escort, a
small silver delta drone drawn by `tools/assets/draw_starswarm_art.py`); it faces its direction of
travel (`facingRight`) and is mirrored horizontally when it flies left.

### Enemy targeting and finite capacity

Every tier may shoot at Buddy, but it costs them. **A shot at Buddy replaces a shot at the player.**
No ship gains a gun or any cadence because Buddy is on the field.

- **Ordinary ships.** Grunts, Elites and Guardians fire from formation, dives, circling or bursts.
  When one of them is about to release a shot at the player, and a Buddy is on screen, within
  380 px and at least 20 px below it, that same bullet (same ship, same timer, same id) is
  re-aimed at Buddy on a divert roll. The roll is a stateless hash of the bullet id, so it never
  draws from the seeded rng. The bullet is tagged `target: "buddy"`.
- **Carrier.** Its volley goes through the `chooseCarrierTarget` seam. A threatening rock comes
  first (#2844), then Buddy on the Carrier's divert roll, then the player. `CarrierTarget` has the
  kinds `player`, `rock` and `buddy`. The armored Carrier never targets Buddy (`buddyTargetFor`
  returns null), because it has no aimed guns then. **From the moment the last Guardian dies** it
  treats Buddy as hostile. It does not wait for its final stand.
- **Not focus-fired.** At most `BUDDY_MAX_INCOMING` (3) shots may be in flight at Buddy. Past that
  cap, ships keep shooting at the player, and a Carrier volley already chosen for Buddy is turned
  back onto the player.

`BUDDY_TARGETING` sets each tier's effectiveness (`aimAtBuddy`). The ordering is the design, and
tests hold it:

| Tier     | Divert chance | Shot speed (px/ms) | Aim error (± rad) | Leads Buddy's motion |
| -------- | ------------: | -----------------: | ----------------: | -------------------: |
| Grunt    |           12% |               0.28 |              0.22 |                   0% |
| Elite    |           25% |               0.35 |              0.12 |                  40% |
| Guardian |           40% |               0.46 |              0.06 |                  75% |
| Carrier  | 55% (exposed) |               0.52 |              0.02 |                 100% |

A ship that is evading a rock has its player-directed aim degraded (#2844). A shot it diverts to
Buddy keeps its `BUDDY_TARGETING` aim instead; the degrade's rng draws are still taken, so the
seeded stream is the same whichever target the shot went to.
`runStats.buddyShotsDrawn` counts the diverted shots. Each shot at Buddy replaces a shot at the
player: it is never an extra shot. Over a whole run, though, a Buddy on screen also changes what
the enemy does (evasion, dive picks, aim), so total fire can drift a little either way (#3639). A
counterfactual test, run over several seeds and Buddy ids, holds what the design promises: with
a Buddy, fire at the player drops, and total enemy fire stays within 10% of the player-directed
fire without Buddy.

### Evasion

Buddy actively dodges enemy shots, released Carrier beams and rocks (`buddyHazards`). A rock
counts only when `asteroidThreatens(rock, buddyThreatCircle(b, 6), 900)` says it will reach Buddy.
Every `BUDDY_REPLAN_MS` (220 ms) Buddy scores its station and a ring of nearby points (±90 px
across, ±40 px up or down) against those hazards over a 720 ms lookahead, sampled every 40 ms at
its capped speed. It steers for the safest point, pulled toward its station.

- **Strong.** It sees 720 ms ahead and weighs near danger most.
- **Bounded and readable.** On station it moves at no more than `BUDDY_SPEED` (0.14 px/ms), within
  a small ring, and stays inside the field and outside the Carrier standoff.
- **Imperfect.** It notices each hazard only with `BUDDY_NOTICE` odds (shots 80%, beams 90%, rocks
  85%), decided by a stateless hash of the hazard's id, and it reacts only on re-plans. A shot
  _aimed at Buddy_ (`target: "buddy"`, a deliberate leading shot) uses its own, lower
  `BUDDY_NOTICE_AIMED` (60%) instead of the 80% shot rate; beams and rocks are unchanged. An
  unnoticed hazard is simply not dodged.

Player shots are allied and never count as hazards to Buddy.

### Allied collision policy

The player and Buddy are allies. These are explicit rules, with `shotHarmsAllies` as the one
predicate (only enemy-owned shots hurt an ally), not omissions:

- player shots pass through Buddy harmlessly;
- Buddy's shots (player-owned, `source: "buddy"`) pass through the player harmlessly;
- player and Buddy shots never collide with or cancel each other;
- the player's hull and Buddy's hull overlapping costs neither anything.

Both still meet hostiles and rocks normally. Buddy's shots kill enemies, pierce up to two ordinary hulls and
are spent on rocks. Enemy hulls do not ram Buddy: divers fly the player's lane, and ramming is a
player-only rule.

Kills by Buddy's shots score exactly as the player's own do (tier base × dive multiplier × difficulty
multiplier, `resolvePlayerShots` in `collisions.ts`) and go to the same score. Only the wave-stats kill
method differs: they are tallied as `buddy` (see [Combat, damage and Buddy counters](#combat-damage-and-buddy-counters-3248)).

### Carrier armor

Multi-hit and armor bypass are now separate `Bullet` flags. `piercing` means multi-hit through
ordinary hulls (one hit per enemy per bullet). `armorPiercing` means the shot gets through the
escorted Carrier's field. Buddy's burst is `piercing` only (plus the `pierceLeft` hit cap, a third, Buddy-only concept), so the armored Carrier's field
**spends** those shots (ring, `runStats.armorDeflects`, no damage). Lightning is both, as the one
explicit exception. Once exposed, the Carrier is Buddy's first target.

### Projectile persistence

Every released shot is its own entity, so these trades are valid:

- Buddy fires, then dies, and its shots still kill the Carrier.
- The Carrier fires at Buddy, then dies, and its shot still lands.
- In near-simultaneous mutual destruction, both die on the same tick.

### Extraction and reset

On the wave's last kill every Buddy switches to Leaving, through the pickup wait (#3132) and the
extraction. `weaponsFree` is false, so it fires nothing new. `hazardsLive` is true, so shots
already in flight can still damage it. A Buddy pickup collected during the wait (or the
extraction) is banked (#3512): it launches when the next wave's combat starts. The extraction
autopilot dodges shots aimed at Buddy (they are ordinary enemy shots), and Buddy and its shots are
never hazards to the player. `clearTransientCombat` removes every Buddy and every shot either side
fired, and `saveShape` persists Buddy's full state.

### Balance simulation (#2880)

`frontend/tooling/starswarm/` is a seeded, headless balance harness for Buddy. It drives the
real `tick()` with an autoplayed player and launches Buddy through `applyPowerUp(s, "buddy")`.
Nothing in the engine is instrumented. Every metric comes from diffing consecutive states:
which enemy shot vanished on Buddy's hull, which ship a Buddy shot newly pierced, and which of
Buddy's attack runs fired it. The attribution is checked against Buddy's real HP loss
(`Attr. misses`: a shot fired and landed within one tick is invisible to diffing, which is rare).

- **Scenarios.** `boss-exposed`: wave 5, launched the tick the last Guardian dies.
  `boss-start`: wave 5, launched as combat starts. `normal-start`: wave 3, launched as combat
  starts, against the full 45-ship fleet. `normal-mid`: wave 3, launched once a seeded 15–75% of
  the wave is dead. `normal-exposed`: wave 3, launched at Carrier exposure.
- **Pilots.** `autoplay`: a fallible player. It sweeps under its target and fires. It dodges
  shots, rocks, beams, beam telegraphs and divers over a 720 ms lookahead, but notices only 85%
  of hazards and re-plans every 120 ms at 0.45 px/ms. It has Guns L2, and its lives are topped up
  so it always finishes the fight. `invincible`: the same player, never hurt. `duel`: invincible,
  and it stops firing at launch, so whatever dies, Buddy killed. It measures Buddy vs the
  Carrier, and whether one sortie can clear a wave alone.
- **Pairing.** Each seed plays to the launch point once. It then forks the exact state and
  engine counters into a with-Buddy branch and a without-Buddy branch, so the Carrier's
  time-to-kill is compared on the same seed. Seeds are hashed (`cellSeed`, `_shared/simRandom`),
  because the engine's LCG makes neighbouring seeds nearly identical. The same index gives the
  same seed in every cell and variant.
- **House rules.** Pickups are removed as they spawn, so no stray Bomb or Shield skews a sortie.
- **Overrides.** The engine's sweepable tunables are a `Tuning` object (`engine/tuning.ts`;
  `DEFAULT_TUNING` is the shipped game), and `tick`, `initStarSwarm` and `applyPowerUp` take one
  (#2988). `tooling/starswarm/engineVariant.ts` binds the real engine's entry points to
  `DEFAULT_TUNING` plus a variant's overrides — no source is read or patched, and the shipped
  engine is never modified. Behaviour prototypes (the Carrier tracking Buddy, its run aimed at
  Buddy, Buddy's shot damage and lane floor) are `Tuning` knobs that are no-ops at their shipped
  defaults. An override naming something that is not a `Tuning` key throws, and the smoke test
  resolves every preset. The variants and presets are data in `tooling/starswarm/presets.ts`.

**Rebalance and results.** The sim found Buddy's problem was per-sortie _output_, not toughness: 3
runs of 5–7 shots with unlimited pierce wiped 43–52% of a normal wave per sortie and solo-killed
the exposed Carrier 96–100% of the time, while its evasion kept it at about 0% destroyed. The
shipped tuning (the sim's `legacy (pre-#2880)` variant is the old one; `base` is the real engine):

| Setting                             | Before    | Now                                          |
| ----------------------------------- | --------- | -------------------------------------------- |
| Fan size                            | 5–7       | 3–4                                          |
| Hits per Buddy shot                 | unlimited | 2 (`BUDDY_PIERCE_HITS`, `Bullet.pierceLeft`) |
| `BUDDY_HP`                          | 10        | 9                                            |
| `BUDDY_SPEED` (evade)               | 0.2 px/ms | 0.14                                         |
| `BUDDY_REPLAN_MS`                   | 140       | 220                                          |
| Notice chance, shots aimed at Buddy | 0.8       | 0.6 (`BUDDY_NOTICE_AIMED`)                   |

Runs per sortie (3), finite capacity (a shot at Buddy replaces a shot at the player) and
determinism are unchanged. Results
at 200 seeds per cell (`--preset proposal`, same seeds before and after), range over the ten
difficulties Ensign to Fleet Admiral:

| Measure (target band)                                                     | Before                | After                                                                                  |
| ------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------- |
| One sortie vs a full 45-ship wave, duel: fleet killed, mean (15–30%)      | 42–54%                | 27–29%                                                                                 |
| …p90 (≤ 35%) / max                                                        | 44–60% / 51–64%       | 29–33% / 31–38%                                                                        |
| …wave cleared by the sortie alone (never)                                 | 0%                    | 0%                                                                                     |
| Duel, exposed Carrier: Buddy destroyed (25–40%)                           | 0–1%                  | Ens 1, LtJG 10, Lt 20, LCdr 16, Cdr 28, Capt 35, RAdm 27, VAdm 34, Adm 36, FAdm 36 (%) |
| …Carrier solo-killed by Buddy (≤ 35%)                                     | 95–100%               | 0–35% (Ens 35, VAdm 24, rest ≤ 18)                                                     |
| With the player, exposed Carrier: Buddy's share of Carrier damage (≤ 25%) | 12–40%                | 8–19%                                                                                  |
| With the player: Carrier time-to-kill with / without Buddy                | 1.5–2.3 s / 1.6–3.6 s | 1.5–3.1 s / 1.6–3.6 s                                                                  |
| Normal waves, with the player: Buddy destroyed (≤ 10%)                    | 0–1%                  | 0–1%                                                                                   |

Where it misses the band. Low difficulties are under the duel band (Ensign 1%, Lt. JG 10%, Lt. Cdr.
16% destroyed; Lt. is at 20%) because the Carrier fires slowly there. Nothing is above it (the top
is 36%). The autoplay boss-start run at Rear Admiral is an outlier (33% destroyed, the rest of
the row is 0–12%). HP was not tuned further. At `BUDDY_HP` 8 the duel rates are Ens 3%, LtJG 21%,
Capt 46%, FAdm 46% (HP 9: 1%, 10%, 35%, 36%), which fixes the low end and overshoots the top, so
9 was kept. The autoplay pilot is more accurate than a human, so a real Carrier fight lands
between the autoplay and duel numbers; waves 3 and 5 only, pickups disabled.

**Counterfactual alignment.** Buddy's own entities (the ship, its shots, its wreck's explosion)
take ids from a separate range (`BUDDY_ID_BASE`, a second counter carried in `engineCounters()`
as the optional `buddyNextId`). Carrier targeting and every hazard-notice hash are keyed on ids,
so with one shared counter a with-Buddy branch drifts from the without-Buddy branch just because
Buddy allocated ids. Now the main stream is identical in both, and the paired time-to-kill and
player-hit comparisons hold; a test pins it. Buddy's range is seeded from the main counter's
position at launch (read only), so its id, and with it its side, fan size and noticing, still vary run to run.

**Sweeps.** `SWEEPS`, `CANDIDATES` and `OFFENSE` are deltas on the **pre-#2880** tuning
(`LEGACY`), so `--preset sensitivity|offense|candidates` reproduce the investigation. `BASE` is
the shipped engine, and `--preset shipped` is a small sweep around it (HP 8/10, evade speed,
aimed-notice chance). The no-evade and notice sweeps also set the aimed-notice chance
(`BUDDY_NOTICE_AIMED`), because `BUDDY_NOTICE` no longer covers shots aimed at Buddy.

The files follow the Hearts sim layout, and are ready for a regression gate (#2884):

| File                                 | Role                                                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tooling/starswarm/balance.ts`       | Pure and deterministic, with no output. `runCell` / `measureCell(engine, {scenario, difficulty, pilot, variant, seeds})` returns a plain `CellSummary`. |
| `tooling/starswarm/engineVariant.ts` | `loadEngineVariant(overrides)`: the real engine bound to a `Tuning` override set (#2988); `resolveTuning` validates the keys.                           |
| `tooling/starswarm/presets.ts`       | The variants (as `Tuning` overrides), `engineFor`, and the presets: `fast`, `baseline`, `offense`, `sensitivity`, `candidates`, `shipped`, `proposal`.  |
| `tooling/starswarm/report.ts`        | Markdown tables built from `CellSummary`.                                                                                                               |
| `tools/sim/simulate-starswarm.ts`    | The CLI.                                                                                                                                                |

The `fast` preset (3 seeds, two cells) is the jest smoke test in
`tooling/starswarm/__tests__/balance.test.ts`, which runs with `npx jest tooling/starswarm` in about 15 s. The
full runs use the CLI:

```bash
# from the repo root
npx --prefix frontend tsx tools/sim/simulate-starswarm.ts --preset baseline --jobs 4 --md /tmp/base.md --json /tmp/base.json
npx --prefix frontend tsx tools/sim/simulate-starswarm.ts --preset offense --jobs 4       # fan / pierce / damage, 3 runs fixed
npx --prefix frontend tsx tools/sim/simulate-starswarm.ts --preset sensitivity --jobs 4   # one-at-a-time sweeps
npx --prefix frontend tsx tools/sim/simulate-starswarm.ts --preset candidates --jobs 4    # survivability combos on the offense core
npx --prefix frontend tsx tools/sim/simulate-starswarm.ts --preset proposal --jobs 4      # pre-#2880 tuning vs the shipped one, same seeds
# filters: --seeds 200 --seed-base 0 --diffs Captain,Ensign --scenarios boss-exposed
#          --pilots autoplay,duel --variants base,hp8
npx --prefix frontend tsx tools/sim/simulate-starswarm.ts --merge /tmp/a.json,/tmp/b.json --md /tmp/all.md
```

A boss-wave seed takes about 0.2 s. An ordinary-wave seed takes 0.3–1.5 s, because the pilot has
to play the wave down to the launch point. The whole baseline is roughly 1 CPU-hour, which is why
`--jobs` forks shard processes.

## In-Run Ship Upgrades (#2488)

Two ladders that live and die with the run. Nothing persists between runs and nothing is sold, so
the leaderboard stays fair.

| Ladder | Levels                                                            | Source                                                                                   | Lost on                            |
| ------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------- |
| Guns   | L1 single → L2 twin (±7 px) → L3 twin + spread pair (±0.14 px/ms) | **Salvage crate**: always dropped by a large asteroid broken by a shot, whoever fired it | one level per life lost (floor L1) |
| Hull   | 0 → 1 → 2 plating                                                 | **Hull plating**: always dropped when the Carrier dies                                   | one level per hit absorbed         |

- Hit order is **shield → hull → life**. Plating absorbs a shot, a rock, a Carrier beam or a ram (the
  rammer still dies), flashes a ring on the ship and grants 600 ms of grace. Lightning still
  multiplies fire rate on top of the gun level (its piercing shots at every level).
- `MAX_PLAYER_BULLETS` is 40 (was 20): L3 fires four bullets a volley.
- Collecting salvage at L3 or plating at 2 does nothing (and awards no points) — but still shows
  the `GUNS MAX` / `HULL MAX` cue, so the player knows the pickup registered.
- HUD shows two stacked chips under the score, `GUNS L{n}` and `HULL {n}` (#3598, see
  [HUD](#hud-3598)); the screen speaks `a11y.gunsUp/gunsDown/hullUp/hullHit`.
- **Pickup look (#2847, art #3595).** Both pickups are drawn by `render/pickups.ts`
  (`pickupOps`), replayed by the native Picture and the web canvas alike: a generated sprite (a
  gold crate with a white up-chevron for guns, a steel-blue armour plate with a white plus for
  hull) over a pulsing halo ring (phase from `despawnTimer`, so no clock). The halo and glyph mark
  them as rewards, never rocks (grey-brown, spinning); their shapes and the halo keep them apart
  from the hexagonal timed power-up tokens. See [Pickups](#pickups-3595-epic-3590).
- **Pickup cue (#2847).** `render/pickupCue.ts` (`pickupCues(prev, next)`) fires `GUNS +1` /
  `HULL +1` on a ladder rise, or `GUNS MAX` / `HULL MAX` when a pickup is collected at the top of
  its ladder (spotted as a pickup that vanished onto the ship). The toast is drawn under the HUD's
  centre column (`HUD_LAYOUT.pickupCueCenterY`) in the pickup's accent colour, with a glow in it, pops in, drifts up and fades over `PICKUP_CUE_MS`
  (1.3 s), and is non-modal. Native animates it on the UI thread; it is hidden from screen readers
  because `a11y.gunsUp/hullUp` already speak the change. Strings: `hud.cueGuns`, `hud.cueGunsMax`,
  `hud.cueHull`, `hud.cueHullMax`. Mechanics are untouched — the cue only reads two states.
- Dev panel: "salvage" and "hull" buttons under Power-ups (`applyPowerUp`).
- Sounds (#3526, see [Sound](#sound)): a crate or plating is a pickup, so both play the shared pickup
  sound (`starswarm.salvage`, `starswarm.hullup`). A gun level change adds a riff of as many shots as
  the NEW level (`guns1`–`guns3`), on a rise (`gunsUp`) and on a fall (`gunsDown`, with the lost life)
  alike; hull plating has no riff. A crate therefore plays pickup + riff on the same tick (the
  pickup comes from the collection, `powerUpCollected`, so a crate at max level sounds too). Plating
  absorbing a hit is `starswarm.hullhit`.

## Grunt Rout (#2489)

The moment no Elite, Guardian or Carrier is left alive in the Playing phase and at least one grunt is,
the wave's grunts break and run: `state.routed` latches for the wave and every surviving grunt in
any phase but swoop-in enters `Fleeing` — a cubic path from where it is to off-screen top on its
nearer side, 1.5–2.1 s long (× 1.4 on Ensign) after a 0–375 ms hesitation. A reinforcement still
swooping in when it happens runs the moment it lands. Fleeing grunts never shoot, dive or ram;
they still roll to dodge rocks and can be struck by them.

- **Caught** on the way out: `TIER_SCORE.Grunt × 2` (the dive multiplier) and `runStats.routCaught`.
- **Escaped** (`pathT ≥ 1`): removed with no score, `runStats.routEscaped`. The wave clears once
  nothing is alive, escapes included.
- The ≤3-survivor straggler rule stands down for a routed set; it still engages when an Elite or
  Guardian is among the survivors (the grunts don't rout then).
- Boss waves have no grunts, so nothing routs there. Killing the leaders last farms nothing: the
  Carrier's reinforcements only refill original grunt slots (and are capped per wave), so they
  bound how many grunts can exist, and each caught one pays double.
- "ROUT!" banner (`phase.rout`) while any grunt is fleeing, a looping `starswarm.rout` thruster
  hum for as long as the banner shows (it starts at the rout and stops when the last fleeing grunt
  escapes or dies; see [Sound](#sound)) and an `a11y.rout` announcement with the count. Dev panel: "Rout off" restores the old mop-up ending.

## Hazards: Errant Asteroids (#2486, #2844)

From wave 2, a rock crosses the field every 12-20 s of the Playing phase (never during swoop-in,
the pickup wait or the wave-clear extraction, or on a boss wave; at most 2 in flight from timed spawns). It is a neutral
third party:

- **Both sides can hit it.** Any bullet, from either owner and piercing or not, that reaches a rock is
  spent on it, so a large rock is temporary cover. Large rocks (22 px, 6 HP) split into two small
  ones (12 px, 2 HP); small ones are removed. Released Carrier beams pass through rocks.
- **It hits both sides.** A rock deals 1 damage to any ship it touches, once per ship, including
  reinforcements still swooping in mid-combat once they are on screen (during the wave's own
  swoop-in nothing takes damage, #2842). A small rock shatters on impact; a large one keeps going.
  On the player it acts like a shot: the shield absorbs it, otherwise it costs a life; either way
  it shatters. For the Carrier see _Carrier vs asteroids_ below.
- **Nobody scores.** Breaking a rock and enemies a rock kills award no points and don't advance the
  power-up kill counter (they do count toward wave clear and the Elite/Guardian thresholds).
- The smart bomb clears rocks. Rocks in flight stay live through the pickup wait and the wave-clear
  extraction and are cleared by the hard reset before the next wave (#2842); none ever carries
  into a new wave. A large rock broken after the last kill can still drop salvage, and the wave
  waits for it (#3132).
- Dev panel: "Asteroids off" (timed spawns) and "Throw asteroid" (`throwAsteroid()` in the engine).
- Drawn (#3596, `render/asteroids.ts`, the same ops on native and web) as one of 2 large or 2 small
  generated rock shapes, tinted per rock into R1 basalt, R2 rust iron or R3 slate blue-grey (the
  shape and palette hash from the rock's id; the art ships neutral and is tinted by a cached colour
  matrix on native and prebuilt tinted canvases on web, `render/rockTint.ts`). Large rocks carry gold
  ore veins (they can drop salvage), drawn untinted over the body; small rocks have none. The art is
  2 × radius plus a 2 px margin and spins with `rotation` (`spin` rad/ms); collision still uses the
  radius circle. A hit shows the shared hit-flash burst (white-hot core, orange ring, sparks) on
  `ASTEROID_HIT_FLASH_MS`. When a large rock splits, a glowing crack opens between the two halves
  for 220 ms of the dust explosion's clock, drawn over the dust and under the Smart Bomb flash
  (`splitCrackOps`, part of `effectOps`); it is read from existing state (the halves are
  consecutive small rocks whose midpoint travels from the dust along the parent's velocity), so it
  needs no engine field. While the art loads, the procedural 9-point outline is drawn in
  basalt with a light rim. A broken rock's dust (the `rock` explosion) is drawn in that rock's
  palette: the explosion carries the rock's id as an optional, render-only `srcId` (kept out of the
  save fingerprint, like `kind`), and an explosion without one (an older save) uses the default
  brown dust.

**Protected feature (#3131): do not remove or bypass.** Asteroids threaten enemies, enemies
shoot at and avoid them, and collisions damage enemies (`rocksStrikeEnemies`, called from
`resolveRockContacts`). No tier is immune beyond the armored Carrier's force field. Rocks never
deflect off a hull and always fly straight on. A rock already on course to hit a ship still hits
it. The #3131 fix only changes how the Carrier, Elites and Guardians _choose_ a path when they
commit a move (see _Attack run_ and _Enemy AI: asteroid response_). It never changes whether a rock
hurts them.

Salvage drops are #2488. Since #3533 a large rock broken by a shot **always** drops a Salvage crate
(it was 40%), whoever fired it: a rock broken by an enemy shot still drops. Small rocks never drop,
and hull-shattered (#2540) and bomb-cleared rocks (both marked shattered) never drop. The rate is
the `Tuning.SALVAGE_DROP_CHANCE` field (default 1), so tests and the balance sim can override it.
The random draw is now unconditional: before #3533 it ran only for large, unshattered rocks, so the
random stream shifts for every rock break, which is why the golden fixtures changed. With 100%
crates the post-clear pickup wait (#3132) can be longer, and a crate collected at Guns L3 only shows
"GUNS MAX". **Telemetry shift:** `powerUps.spawned.salvage.rock`, `powerUps.collected.salvage` and
`pacing.gunsPeak` rise from the release that ships #3533; compare cohorts across that release with
care.

### Entry geometry (#2844)

`planAsteroidEntry(canvasW, canvasH, radius, actors, rand)` plans one rock. It draws an entry
region, an off-screen start point, a point in the play space to cross and a speed:

| Region             | Odds | Start (always fully off-screen)                |
| ------------------ | ---- | ---------------------------------------------- |
| left edge          | 28%  | just left of the canvas, y in 4-54% of height  |
| right edge         | 28%  | just right of the canvas, y in 4-54% of height |
| top edge           | 26%  | just above the canvas, x in 10-90% of width    |
| upper-left corner  | 9%   | up to 20 px diagonally beyond the corner       |
| upper-right corner | 9%   | up to 20 px diagonally beyond the corner       |

The rock is aimed through a random point in 15-85% of the width and 25-70% of the height, at
0.15-0.22 px/ms (size still 65% large / 35% small). A candidate is rejected and redrawn (up to
`ASTEROID_ENTRY_ATTEMPTS` = 8) unless it:

- heads downward at least `ASTEROID_MIN_ANGLE` (0.3 rad) below horizontal: no flat skim;
- spends at least half the canvas width of path inside the field (`ASTEROID_MIN_CROSS_FRAC`): it
  crosses meaningful space instead of skimming a corner;
- leaves at least 1.5 s (`ASTEROID_MIN_REACTION_MS`) between touching the screen and being able to
  reach the player's row (`asteroidEntryMetrics`);
- does not start overlapping any ship, including Grunts waiting at the Carrier's bay (#3561: reinforcements launch on screen, at the bay), or Buddy.

If the random attempts all fail (common on a short landscape canvas), a deterministic fallback scans
side-edge entries at the slowest speed over fixed angles, so a timed spawn is not dropped; it obeys
the same fairness rules. If even that is blocked by ships, no rock spawns this time (the timer still resets). Everything is
drawn from the seeded `rng()`, so a seeded run replays exactly. Timed spawns still respect
`MAX_ASTEROIDS`.

### Enemy AI: asteroid response (#2487, #2844)

When a rock will cross a ship's hitbox within the next 700 ms (sampled at +200/+400/+700 ms
against where the ship will be, on its path if it is swooping, diving or returning), the ship is
**threatened** and rolls **once per rock** to dodge. Success chance is `base × difficulty
paramScale`, capped at 97%. Only threatened ships react: a far-off ship is untouched.

| Tier     | Dodge base | Flak base | Dodge action                                         |
| -------- | ---------- | --------- | ---------------------------------------------------- |
| Grunt    | 25%        | 30%       | formation: 22 px sidestep (600 ms); on a path: nudge |
| Elite    | 55%        | 70%       | same                                                 |
| Guardian | 80%        | 90%       | same                                                 |
| Carrier  | never      | see below | heavy: no sidestep, see _Carrier vs asteroids_       |

A path nudge splits the curve at the ship's current progress and shifts the _remaining_ segment's
control points 40 px away from the rock, restarting it from the ship's position with the time it
had left: the ship doesn't jump, and it still arrives where it was going. Ships still off-screen
(`pathT < 0`) are not threatened; circling ships are detected but have nothing to sidestep with,
so they skip the roll (see _Diver awareness_). A failed roll takes no action, so the
collision follows naturally and reads as a botched dodge.

**Flak.** A ship holding formation (divers and circlers: see _Diver awareness_) fires one aimed shot at a rock approaching within 120 px
(probability `flak base × min(1.3, paramScale)`, 900 ms cooldown per ship). Flak is an enemy
bullet marked `flak`: it is drawn amber, sits outside `bulletCap()`, is spent on the rock like any
shot, and can still hit the player if it misses. The dev "Enemy missiles off" toggle silences it.

**Attention cost (finite combat capacity).** Answering a rock is paid for out of the ship's own
offensive capacity, never on top of it. All three costs act on the ship's next-shot timer or aim
and scale by tier (`ASTEROID_ATTENTION`, `asteroidAttention(tier)`). The order is the design: Grunt
most distracted, then Elite, then Guardian, then Carrier least.

| Tier     | Threatened (once per rock) | Flak fired | Aim spread while evading |
| -------- | -------------------------- | ---------- | ------------------------ |
| Grunt    | +350 ms                    | +1200 ms   | 0.60                     |
| Elite    | +220 ms                    | +800 ms    | 0.40                     |
| Guardian | +120 ms                    | +450 ms    | 0.22                     |
| Carrier  | +60 ms                     | +250 ms\*  | 0.10 (it never evades)   |

- **Nearby threat:** a mild local distraction. `withAsteroidAttention(timer, tier, "threat")` adds
  the threat cost to the ship's next-shot timer once per rock, whether or not its dodge roll succeeds.
- **Debt, not just a timer bump:** every cost is also booked as `enemy.attentionMs`, a floor that
  is re-applied under the ship's next-shot timer after every tick. A dive launch (which zeroes the
  timer) or the straggler rule (which caps it) therefore cannot cash the debt in early.
- **Flak engagement** (only for a ship the rock actually threatens; a rock passing wide costs
  nothing): firing flak adds the flak cost to the same timer, so the gun that shot at the
  rock is not also shooting at the player. Flak stays outside the global bullet cap; the timer is
  what pays for it.
- **Active dodge:** a successful dodge (sidestep or nudge) sets `enemy.evadeMs` to 600 ms. While it
  runs, the ship still fires, but each player-directed shot's `vx` is kicked sideways by
  0.5-1 × the tier's aim spread × the shot's speed, in a random direction (`degradeAim`). It is
  always a real miss-angle, bigger for the more distracted tiers. Flak is never degraded.
- \* The Carrier's flak is its twin volley diverted (below), so its cost is the volley it replaces.

**Never steer into a passing rock (#3131).** The protected feature above stands: rocks threaten,
hit and damage every tier. On top of it, a ship holding station never _commits_ to a move straight
into a rock that would have passed it by:

- **Carrier attack run:** vetted when the brace ends. See _Attack run_ for the alternatives, the
  hold and the stand-down.
- **Elite and Guardian dives:** vetted at launch, when the wiggle ends. The dive's single `rng()`
  jitter is drawn exactly as before. The ship then tries rng-free variants in a fixed order
  (`diveCandidates`): the planned dive, the mirrored opening sweep, then the `LATE_NUDGE_PX` nudges
  (+60 px, then −60 px). All of them share the same endpoint. A variant is rejected only if
  `pathStrikesRock` says it strikes an on-screen rock that holding station would not have met by
  then (the same rule and hitbox circle as the Carrier's run). Only the part of the dive the ship
  actually flies is vetted: down to the depth where it hands over to Returning or Circling (60% of
  the canvas height for the shallow dives, 85% otherwise). **Known limit:** the return or circle
  that follows the dive is not vetted. If every
  variant is blocked, the wiggle continues, with `wiggleTimer` running below zero and a re-check
  each tick. The planned path is kept in `path` so nothing is redrawn. After `DIVE_HOLD_MAX_MS`
  (700 ms) the ship settles back into Formation. Seeded runs stay deterministic, and no new `Enemy`
  field is added, so saves are unaffected.
- **Grunts are unchanged**, as is everything after a path is committed (dodge, flinch, the late
  nudge). Only rocks that are already on screen are considered.

### Diver awareness (#2881)

Diving ships stay committed to their path and may still hit a rock, but they visibly react. In
`tickAsteroidThreats`, a ship in **Wiggling, Diving, Returning, Fleeing or Circling** (`REACTION_PHASES`)
that a rock threatens gets one reaction opportunity per rock **per phase**: `reactedAsteroidIds`
is cleared whenever the ship's phase changes, so a ship that rolled against a rock in formation can
still react when it dives, with no per-tick spam. The opportunity is three independent rolls, all on
the seeded `rng()`:

| Tier     | Flinch (`FLINCH_CHANCE`) | Late nudge (`LATE_NUDGE_CHANCE`) | Flak at the rock                         |
| -------- | ------------------------ | -------------------------------- | ---------------------------------------- |
| Grunt    | 100%                     | 35%                              | `FLAK_BASE` x 0.8 x min(1.3, paramScale) |
| Elite    | 85%                      | 50%                              | same                                     |
| Guardian | 60%                      | 60%                              | same                                     |
| Carrier  | never                    | never                            | unchanged (diverted twin volley)         |

- **Flinch.** Sets `evadeMs` to `FLINCH_MS` (450 ms), so the existing aim degrade applies to
  player-directed shots, and `flinchMs`, which drives a render-only wobble (`flinchWobble` in
  `render/flinch.ts`: a decaying lateral jitter of up to 3 px and a tilt of up to 0.22 rad, shared by
  the native display list and the web canvas).
- **Flak** (`DIVER_FLAK_FACTOR`). Pays the tier's `flakMs` into `shootTimer` and `attentionMs`
  through `payAttention`, so it displaces a shot at the player rather than adding one. It respects
  the per-ship `flakCooldown` and stays outside `bulletCap()`.
- **Late nudge** (`LATE_NUDGE_PX` = 60). Only when the ordinary dodge did not happen on this
  tick: the remaining path segment's control points shift 60 px away from the rock; p0 and the dive
  endpoint p3 are untouched. It needs a path, so Wiggling and Circling ships get flinch and flak only.
- **Circling** is no longer skipped: it is detected, pays the threat cost and gets flinch and flak.
  It has no sidestep or path, so the ordinary dodge roll does not apply to it.
- The armored Carrier and the exposed Carrier's AttackRun are unchanged (the latter never evades).
  A Fleeing ship never fires, so it gets flinch and the late nudge only. Diver flak uses the same envelope as formation flak (rock approaching and within `FLAK_RANGE`). The dev "Dodge off" toggle gates only the dodge roll and the nudges, and "Flak off" gates all flak (formation and diver); the flinch is gated by neither.

`frontend/tooling/starswarm/asteroidAwareness.ts` is a seeded headless sim over the real
`tick()` that measures each phase (threat, flinch, flak, dodge and hit rates, and how often a
"successful" dodge still collides) against a control run with dodge and flak disabled.
`measureAwareness()` is pure and returns plain data, so a future gate can diff it against a
baseline. Run the full sweep with
`SIM=1 npx jest tooling/starswarm/__tests__/asteroidAwareness.sim.test.ts`; the fast smoke runs
with the normal suite. Unit tests are in `__tests__/diverAwareness.test.ts`.

### Carrier vs asteroids (#2844)

Immunity derives from the armor state, never from `tier === "Carrier"`. `rocksStrikeEnemies` takes
`armored` (the tick's starting roster, like the rest of #2484's armor rule):

- **Armored** (any Guardian alive): the force field shatters the rock, the ring plays, the Carrier
  takes no damage, and `runStats.armorDeflects` counts it. Flagged as shattered, so the rock does not
  split or pay salvage.
- **Exposed** (the tick after the last Guardian dies): the Carrier is an ordinary hull. The rock
  deals 1 damage (once per rock, like any ship) and a large rock keeps going. A Carrier the rock kills
  still drops its hull plating. No score is awarded (rocks never pay).
- **Heavy:** the Carrier never sidesteps and never nudges its path. A rock bearing down takes a small
  attention cost (above) and, while exposed, the Carrier's twin volley is diverted to flak at the
  rock (`carrierFlakRock` / `chooseCarrierTarget`), replacing a player-directed volley with no extra
  cadence. The armored Carrier ignores rocks entirely. #3131: its attack run is vetted against
  on-screen rocks when it commits (see _Attack run_). Once committed, it is never steered.

### Shared threat and collision contract (for Buddy, #2845)

Enemies, the extraction autopilot and Buddy ask the same pure questions through these exports:

| Helper                                         | Answers                                                               |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| `asteroidThreatens(rock, circle, lookaheadMs)` | Exact closest-approach: will the rock reach the circle in the window? |
| `asteroidHits(rock, circle)`                   | Overlap right now, circle vs circle                                   |
| `asteroidHitsBox(rock, box)`                   | Overlap right now, circle vs a centred box (how ships are hit)        |
| `enemyThreatCircle(enemy)`                     | A ship's hitbox as a `ThreatCircle`                                   |
| `liveHazards(state)`                           | Every hostile thing in flight, rocks included, as moving circles      |
| `ASTEROID_STATS`, `MAX_ASTEROIDS`              | Rock radius/HP and the in-flight cap                                  |

A `ThreatCircle` is `{ x, y, r, vx?, vy? }`; give it a velocity to have the test run in the
relative frame. Pad `r` for a safety margin. A destroyed rock (hp <= 0) never threatens or hits.
Buddy owns its own HP, avoidance odds and damage response; this contract only says which rocks
threaten and which have hit. Rocks deal 1 damage to enemy ships (`rocksStrikeEnemies`). Buddy
(#2845) uses the same contract: `asteroidThreatens` against `buddyThreatCircle` for its evasion,
`asteroidHits` for impact, and the same one-hit-per-rock rule (`hitRockIds`); it takes
`BUDDY_ROCK_DAMAGE`.

**Counters.** `state.tierStats` records per tier: rolls, dodged, pathRolls, pathDodged, struck and
flak. They carry across waves and reset on a new game; see _Telemetry_ below for how to read them.

## Telemetry: run stats (#2491)

Two sets of counters live on the engine state, both carried across waves and reset on a new game:

- `tierStats` (per tier, #2487): dodge rolls, dodged, path rolls, struck, flak shots.
- `runStats` (whole run): reinforcements launched, armor deflections (ordinary shots the escorted
  Carrier shrugged off), beam hits on the player (released Carrier beams that cost plating or a
  life — a shield-absorbed beam is not one), rocks spawned, rocks broken by the player's shots and by
  enemy shots (flak included; a bomb or a hull shatter credits nobody), fleeing grunts caught
  (shot or bombed) or escaped (#2489), and (#2845) Buddy ships launched, Buddy ships lost, and enemy
  shots drawn by Buddy (each one a shot that would have gone at the player).

`dodgeRateByTier(state)` is the pure selector the dev panel and the breadcrumb share: one row per
tier with the base odds, the effective odds at this run's difficulty, and the counts.

**Dev panel** (dev builds only, same `__DEV__` guard as the other toggles): a _Run stats_ section
shows the tier table and the run counters, refreshed 4× a second from a timer — never per frame —
plus _Dodge off_, _Flak off_ and _Kill escorts_ next to _Throw asteroid_. See
[`docs/TESTING.md`](../TESTING.md#star-swarm-tuning-with-the-run-stats-dev-panel-2491) for how to
use it when tuning.

**Sentry.** At game over the screen adds one `starswarm.run_stats` breadcrumb (info level) with
the run counters, the tier table, wave reached, difficulty and score — counts only, nothing that
identifies the player — once per run. Since #3251 it is supplementary: a breadcrumb is uploaded
only with an error that follows it, while every finished run's waves reach the backend as
[`wave_completed` events](#sending-wave_completed-3251). `EXPO_PUBLIC_TEST_HOOKS=1` builds also expose
`globalThis.__starswarm_getRunStats()` for an E2E driver.

## Per-wave stats

(#3245, epic #3244) The run-wide counters above say what happened in a run; the per-wave stats
say what happened in each wave, for tuning. They are observations only: nothing in play reads
them.

**Model.** `state.waveStats` (`engine/waveStats.ts`) is the current wave's accumulator, in
sections that match the `wave_completed` schema pinned on epic #3244 (v1; v2 since #3535): `pacing`, `powerUps`,
`rocks`, `buddy`, `carrier`, `rout`, `combat` and `damage`, plus a `dev` flag. Every keyed table is
dense by construction — `emptyWaveStats()` builds it from the registries, so every key is present,
0 until counted. That also means a new registry value compiles without complaint and simply
counts 0: the guard that forces a real counter is the contract test (below), not the compiler.
(The compiler does hold a hand-written `Record` keyed by a registry type to list every value.)
Counters change through
`bumpWave(stats, path, n)`, copy-on-write like `bumpRun`: `path` is a typed tuple such as
`["combat", "kills", "Grunt", "shot"]` (a path that isn't a counter doesn't compile), and `n === 0`
returns the same object. Booleans and nullable fields (`rout.triggered`/`atMs`,
`carrier.stageReachedMs`) aren't counters, so they have typed setters (`markRouted`,
`markStageReached`). Every section is filled: #3245 `pacing`, #3246 `powerUps`, #3247 `rocks`,
#3248 `combat`/`damage`/`buddy` and #3249 `carrier`/`rout`.

- `pacing.durationMs` is the sum of `tick` dt over every phase of the wave, swoop-in to close
  (the screen's frozen pre-wave countdown isn't ticked, so it isn't counted).
- `pacing.start` is the ship's loadout (lives, guns, hull) when the wave opened; the snapshot adds
  `pacing.end`, the loadout when it closed. `pacing.bonusLives` counts bonus lives granted on it.
- `pacing.gunsPeak` (#3510) is the highest Guns level (1–3) the ship held at any point in the wave:
  it opens at `start.guns`, rises where the guns do (a collected Salvage crate, or the dev panel's,
  through `noteGunsPeak`; never per frame), and the close takes the higher of it and `end.guns`.
  So `gunsPeak ≥ max(start.guns, end.guns)`, and it is above both when the ship reached a level and
  lost it to a death in the same wave. It is what to chart for the Guns L2/L3 reach rate (waves or
  runs with `gunsPeak ≥ 2`, `= 3`). Always sent (part of `pacing`), 13 bytes of JSON a wave
  (`,"gunsPeak":2`); additive, so `v` stays 1. Builds before it send no `gunsPeak`, and the backend
  (`WavePacing.gunsPeak`, optional) stores their waves without one.
- `dev` is set when a dev-panel action touches the wave: `applyPowerUp`, `throwAsteroid` or
  `killEscorts` doing something, any dev toggle on during a tick (fire, rocks, dodge, flak, rout,
  straggler pause), or a run that opens past wave 1 (the wave jump). The dev panel's infinite
  lives is applied by the canvas, outside the engine: when it undoes a lost life the canvas flags
  the wave itself (`devRevert`, #3251; see [below](#sending-wave_completed-3251)). Every path that
  flags a wave also flags its **run** (`devAffected`, #3510; see
  [Dev-affected runs](#dev-affected-runs-3510)).

**Power-ups** (#3246, `waveStats.powerUps`). Every pickup carries a `source` (`PowerUp.source`,
passed to `makePickup`), and its life is counted by type:

- `spawned[type][source]` — `kill`: the kill-count drop (`resolvePickupCollection`); `carrier`: hull
  plating from a dying Carrier (shot, rock or bomb); `rock`: salvage from a broken rock
  (`settleRocks`); `dev`: a dev-panel power-up (`applyPowerUp`, which has no falling pickup — it
  counts as spawned from `dev` and `collected` at once, so the books still balance). Some type x
  source pairs never happen (a bomb is never plating).
- `collected[type]` — the ship touched it. `missed[type]` — its despawn timer ran out or it fell
  off the bottom (`tickPowerUps`). `leftover[type]` — still on screen when the wave closed.
- `expired[type]` — a timed buff (lightning, shield) ran out. `activeMs[type]` — the ms a buff was
  live this wave. `shieldAbsorbed` — shots (bullets and rocks) the shield soaked this wave; the
  per-buff `activePowerUp.shieldAbsorbed` is unchanged.
  A buff replaced by a dev `applyPowerUp` (lightning or shield) isn't counted as `expired`: it
  didn't run out.
- **Conservation:** per wave and type, `spawned = collected + missed + leftover` (asserted over
  seeded multi-wave runs in `waveStats.powerUps.test.ts`).
- **Banked power-ups (#3512).** A power-up collected after the last kill and banked is counted
  across two waves with no field counted twice and no schema change. The wave it was **collected**
  in owns the collect: `collected[type]` and the timeline's `PICKUP` entry (so per-wave
  conservation still holds there). The wave it is **applied** in owns what it does: `activeMs`,
  `expired` and `BUFF_END` for Shield and Lightning (and `shieldAbsorbed`), `buddy.launched` (and
  `runStats.buddyLaunched`) for Buddy, and the bomb's kills, rocks and rout catches for the Smart
  Bomb. That wave has no `collected` count or `PICKUP` entry for it, so its timeline still
  reconciles (`PICKUP` = `collected`, `BUFF_END` = `expired`, per wave). A second banked
  power-up replacing the first was collected too, so both are counted in `collected`; one banked
  when the run ends is counted only as collected.
- **Wave boundary.** Pickups never carry across it, so there is no "carried in" case and no
  schema field for one: `buildWaveState` starts with no pickups and no active buff. Pickups on screen at
  a cleared close are `leftover` — counted where they are removed (`endPickupWait`, the #3132
  safety cap) or, failing that, at `startNextWave` just before the close; a died close counts the
  pickups on screen when the run ends. A running buff is cut off at the boundary: its ms stay in
  the wave they happened in, and it isn't `expired` (it didn't run out). A restore with fresh
  stats counts the pickups already falling as spawned.
- **Saves.** `source` is optional in a saved pickup and kept out of `SAVE_FINGERPRINT` (the
  `POWER_UP` spec omits it), so paused runs survive; a pickup without one reads as `kill`. The
  golden-replay hash leaves `source` out, like `waveStats`. (#3710 does the same for an enemy
  bullet's `tier`.)
- The `[StarSwarm analytics]` `__DEV__` logs are gone; the dev panel's Run stats section shows the
  current wave's table.

**Carrier and rout (#3249).** Each counter is bumped beside its run-wide twin, so the run totals
`reinforced`, `routCaught`, `routEscaped`, `armorDeflects` and `beamHits` equal the sum of the
per-wave values (a test asserts it over a seeded multi-wave sim).

- `carrier.gruntsLaunched` — grunts a Carrier reinforcement launch sent (`reinforced`).
- `carrier.armorDeflects` — shots spent on the escorted Carrier's field, including rock strikes.
- `carrier.beamsFired` — beams actually released into play (a release held by the combat gate
  isn't counted); `carrier.beamHits` — beams that landed on the ship (plating or a life; a
  shield-absorbed beam doesn't count, as in `beamHits`).
- `carrier.attackRuns` — attack runs that left station (the brace's telegraph, or a brace that
  stands down without a clear path, isn't counted).
- `carrier.stageReachedMs[stage]` — ms into the wave (`pacing.durationMs` at that moment) when the
  Carrier was first seen at `protected`, `exposed` or `finalStand` during combat. `null` = never
  reached. On the wire a stage reached at 0 ms is sent as `0`, a `null` is left out. A boss wave's
  lone Carrier goes protected → final stand, so its `exposed` is `null`.
- `rout.triggered` / `rout.atMs` — the rout latched, and ms into the wave when it did (`null` if
  it never did). `rout.grunts` — grunts set fleeing (a reinforcement still swooping in counts when
  it lands); `rout.caught` — fleeing grunts killed by a shot or a Smart Bomb; `rout.escaped` —
  fleeing grunts that left off the top. `caught + escaped ≤ grunts`.
- A routed wave has no Carrier (the rout needs nothing but grunts left), so the two sections are
  mutually exclusive in practice. That is tested, not a schema rule.

**Registries.** `engine/registries.ts` holds the content lists as `as const` arrays, and the union
types are derived from them (`PowerUpType`, `EnemyTier`, `AsteroidKind`, `CarrierStage`), so a list
and its type can't drift. `stats.ts`'s `TIER_ORDER` is `ENEMY_TIERS` itself.

| Registry           | Values                                               |
| ------------------ | ---------------------------------------------------- |
| `POWERUP_TYPES`    | `lightning` `shield` `buddy` `bomb` `salvage` `hull` |
| `POWERUP_SOURCES`  | `kill` `rock` `carrier` `dev`                        |
| `ENEMY_TIERS`      | `Grunt` `Elite` `Guardian` `Carrier`                 |
| `ASTEROID_KINDS`   | `large` `small`                                      |
| `ROCK_BREAKERS`    | `player` `enemy` `bomb` `contact`                    |
| `HIT_CAUSES`       | `bullet` `rock` `beam` `ram` (what hit the player)   |
| `BUDDY_HIT_CAUSES` | `bullet` `beam` `rock`                               |
| `HIT_RESULTS`      | `life` `plating` `shield`                            |
| `KILL_METHODS`     | `shot` `dive` `rout` `bomb` `ram` `rock` `buddy`     |
| `CARRIER_STAGES`   | `protected` `exposed` `finalStand`                   |

The values are wire vocabulary: the backend mirrors them (`StarSwarmWaveStats`, #3250), so renaming
one is a schema change.

**Cross-checks (#3252).** `__tests__/waveStats.invariants.test.ts` plays a seeded run at every
difficulty tier and checks, per closed wave, that the sections agree with each other and with the
rest of the engine: `score.total` is the wave's `summarizeScoreLedger` total and the waves add up
to the final score; per power-up type `spawned = collected + missed + leftover`; per tier Σ kill
methods = the ships that died (escaped routed grunts excluded); `rout.caught + rout.escaped ≤
rout.grunts`; lives lost = start lives − final lives + bonus lives; `pacing.end` of a wave =
`pacing.start` of the next; the paired counters match (`rocks.playerHits` = `damage.hits.rock`,
…); and the waves sum to every run-wide `RunStats` / `TierStats` counter they share. The runs
are steered (dev-panel Smart Bombs and Buddies, thrown rocks moved onto Buddy and onto the ship
with a shield or plate armed in turn, a first wave that opens with only its grunts so it routs,
and a long Ensign run that earns a bonus life), and the test asserts that a listed set of
counters is non-zero in some run: rout grunts, caught and escaped; Buddy's shots drawn, kills,
rock hits and losses; Smart Bomb kills; rock hits on the ship for each result; bonus lives; and a
few more. Counters off that list (a ram kill, for one) may be 0 in every run, so the invariants
over them hold trivially there; the golden replay has a ram kill. The per-wave checks live in
`__tests__/helpers/waveInvariants.ts`. The golden replay (seed 42) runs them over its own closed
waves, pins each scenario's closed waves and leaderboard result in
`__fixtures__/golden-replay-seed42.waves.json`, and checks that the score, wave and gameplay hash
are those the fixture held before the per-wave stats existed.

Every number in a snapshot, and so on the wire, is an integer: `closeWave` rounds all ms and counter
values once at close (the live accumulator keeps the fractional dt), because the backend takes
`StrictInt` and drops the whole event otherwise.

**Close points.** A wave closes exactly once, into a frozen snapshot (`closeWave(state, outcome)`)
kept on `state.lastClosedWave`:

- **cleared** — when its extraction completes, before the next wave is built (`startNextWave`);
  the next wave opens with fresh `waveStats`.
- **died** — when a tick's final phase is GameOver. `tickBonusLives` can revert a same-tick
  GameOver, so the close waits for the end of the tick; GameOver is terminal, so it can't close
  twice. `damage.deathCause` holds the cause of the hit that took the last life, and
  `damage.deathPhase` (#3535) when it landed (see the combat counters below).

The snapshot is `{v: 2, wave, difficulty, outcome, dev, pacing, score, …sections}`. `score` is read
from the score ledger, never counted twice: `pts` is that wave's ledger entry (`{}` if it scored
nothing), `total` its sum, and `runningTotal` the run's score at the close.
`waveJustClosed(prev, next)` returns the snapshot on the tick a wave closed (compare
`routJustStarted`). At each close the engine also appends the snapshot's wire form
(`toWirePayload`) to `state.closedWaves`, the run's list of closed waves, oldest first (#3251):
carried across waves like the score ledger, `[]` on a new run.

**Wire rules.** `toWirePayload(snapshot)` keeps every top-level section but drops zero counters
and objects left empty inside them (the backend reads a missing key as 0). `v`, `wave`,
`difficulty`, `outcome`, `dev`, `pacing`, `score`, `rout` and `damage.deathCause` are always sent
whole. `carrier.stageReachedMs` holds times, not counters: a stage never reached (null) is left out,
one reached at 0 ms is sent. `damage.deathPhase` (#3535) is sent only on a died wave; a cleared
wave leaves it out (absent means null). A payload is at most `WAVE_STATS_MAX_BYTES` (4096) serialized; the
worst case — every counter at 99999, every score source on the wave — measures about 3.7 KB.

**Saves.** `waveStats` is saved with a paused run; `lastClosedWave` is not written to disk, and a
restore always sets it to null (`restoreSavedState`), whatever an older save holds — a restored
run has nothing to compare it with, so no close is reported after a restore. Both are
observations, so they are kept out of `SAVE_FINGERPRINT` (`ADDED_STATE` in `saveShape.ts`):
adding them didn't discard paused runs. A save without `waveStats` — or with stats that don't fit
this build (a registry key missing or extra, a negative or non-numeric counter or time, a death
cause outside `HIT_CAUSES`, a death phase outside `DEATH_PHASES`, guns outside 1–3, hull outside 0–2, or lives that aren't a
non-negative integer) — restores with fresh stats
seeded from the restored ship. `closedWaves` (#3251) is saved too, also in `ADDED_STATE`; it
restores as saved when every entry looks like this build's wire form (its keys, `v` 2, a known
difficulty and outcome, a `damage.deathPhase` only when it is a `DEATH_PHASES` value, `wave` ≥ 1, only non-negative counts, waves in order), else as `[]` — an
older save, or one that doesn't fit, loses the waves closed before it rather than sending
anything invalid. #3510: a saved `waveStats` from a build before `pacing.gunsPeak` is kept, not
started over: `withSavedGunsPeak` fills the field in as the higher of the wave's `start.guns` and
the restored ship's guns (a high reached and lost before the save is not recoverable). #3535: one
from a build before `damage.deathPhase` is kept too, the field filled in as null by
`withSavedDeathPhase` (exact: a saved run hasn't died). #3710: one from before `damage.hitsByTier`
is kept as well, the table filled in as zeros by `withSavedHitsByTier` (nothing was tiered before,
so zeros are exact); a saved `closedWaves` entry without it is valid (it is sparse). A v1 save's `closedWaves` restores as `[]`
(the general older-save rule; the app was not live on v1). The run's
`devAffected` is saved too (`ADDED_STATE`); see [Dev-affected runs](#dev-affected-runs-3510).

### Wave timeline diagnostics (#3391)

**Status: implemented** (epic #3390, #3392-#3396); the release-mode device benchmark is pending
owner QA ([protocol and thresholds](../PERFORMANCE.md#star-swarm-timeline-diagnostics-release-mode-benchmark)).
The per-wave stats above count what happened in a wave. A second, additive event,
`wave_timeline`, records when the wave's major transitions happened, in order: plating and life
damage with cause and quantized X, the terminal entry, phase changes, Carrier stages and its
death, and selected power-ups. It holds at most 32 small integer entries a wave, stamped with the
wave's gameplay clock, and is gated by the replay dial. It does not change `wave_completed`,
gameplay, scoring or anything described here (the golden replay's gameplay hashes and wave
fixtures are the same with it on, `goldenTimelines.test.ts`). The schema, budget, trigger points,
caps and test plan are in [Star Swarm diagnostics: the wave timeline](starswarm-diagnostics.md).

Lifecycle:

1. **Run start.** The canvas asks the replay dial once (`timelineEnabled` →
   `isRecordingEnabled("starswarm")`) and creates the run with `timelineOn`. Off, the engine never
   allocates a buffer.
2. **Each wave.** The engine appends an entry at each trigger point, inside the step that bumps the
   matching counter (no per-frame scan, no serialization, no I/O). At the wave's close it keeps
   the timeline if the wave was the death or a damaged cleared wave (D1-C), within 16 KB and 64
   timelines a run, with room held for the death.
3. **Pause / background.** The live buffer and the kept timelines ride in the paused-run save
   (`timelineSave.ts`); a restore continues them exactly (a save from an older build marks the
   rest of the run `unrecorded`).
4. **Run end** (game over, or abandoned for a new run). `sendClosedWaves` records every
   `wave_completed`, then the timelines (the death's first), in the recorder's one save ahead of
   `game_ended`. The wave in progress at an abandon is never sent.
5. **Upload and storage.** An ordinary REPLAY-tier row: sampled by `replay_sample_rate`, held
   until the session ends, validated by `backend/starswarm/timeline.py`, counted against
   `STARSWARM_CAP` and pruned after 30 days. `scripts/replay_game.py <game_id>` prints it beside its
   `wave_completed` with the reconciliation checks.

Measured sizes (#3396): a kept timeline is 118-238 B of compact JSON over seeded runs (median 179 B compact and 426 B stored with row overhead; mean 415 B stored); the widest a device can keep is 690 B, under the
1,024 B per-event cap. Seeded runs keep 1.8 timelines a run (776 B stored); a run hit in every
wave reaches the 64-row cap at 8 KB of JSON.

Limitations: it is a sampled diagnostic of major transitions, not a replay (no positions between
events, no shots, no input); salvage, shield absorptions and kills other than the Carrier's are
not entries; a sampled-out session's timelines are deleted on the device unless an error, a bug
report or a crash upgrades it; a run killed and never resumed sends nothing; dev-panel waves are
flagged `dev` and not reconciled.

Kill switch (no app release): `UPDATE game_types SET replay_enabled = false WHERE name =
'starswarm';` stops the capture for runs created after the app's next catalog fetch (it also stops
`wave_completed` while off). `replay_sample_rate` turns the uploads down without touching
`wave_completed` (the D2 trigger is in [DATA-INVENTORY §2a](../DATA-INVENTORY.md#2a-replay-storage-budget)).

### Sending wave_completed (#3251)

Nothing is sent during play. The engine collects the run's closed waves on `state.closedWaves`
(`engine/closedWaves.ts`), and when the run ends the screen queues them all as `wave_completed`
events on the run's session, oldest first, so SyncWorker sends them with the run's other events
in one batch (`GAME_EVENT_BATCH_SIZE` 200) instead of a request per wave. A run ends one of two
ways:

- **Game over.** The waves are queued in `StarSwarmScreen`'s game-over path, before
  `syncComplete` queues `game_ended`, so their `event_index`es come first. The engine closes the
  final wave as `died` on the GameOver tick, before the canvas calls `onGameOver`, so it is
  already in the list, last.
- **Abandoned for a new run.** Every new run starts through `startRun` — the picker's Start (after
  the header's or the pause overlay's New Game, or a difficulty change), the card's Play Again
  and the dev panel's New Game. Before `startRun` restarts the session (which abandons the old
  one), it queues the old run's closed waves on the **old** run's session, ahead of the abandon.
  The wave the run was on never closed, so it isn't sent.

Details:

- **Once per run.** A per-run flag (like the run-stats breadcrumb's) means the waves are queued
  once: a second game-over call (the E2E hook's `endRun`, say) or the Play Again after a game over
  queues nothing more; a new run re-arms it.
- **Pause, restore, app kill, leaving the screen.** The list is part of the run's state, so a
  pause saves it and a restore — in the same process or after the OS killed the app — brings it
  back; the restored run sends every wave when it ends, the ones closed before the pause included.
  Leaving the screen mid-run normally pauses and saves the run (its session is abandoned, nothing
  is sent): the waves go out when the run is restored and then ends, or is abandoned for a new
  one. Nothing is sent twice, since nothing is sent before the run ends and a run ends once. A run
  that is killed (or left) and **never resumed** — its session swept as abandoned — sends none of
  its waves: that loss is accepted. **The difficulty picker over a run (#3270):** a run the picker
  covers (after the header's or the pause overlay's New Game) is saved on the header's Back, on
  the app going inactive or to the background, and on a blur, like a live one
  (`isRunUnderPicker`); the picker stays up over it, and a kill restores it paused. Leaving the
  screen (Back, unmount) abandons the run's **session**, as on any leave, and the saved run
  resumes on a new session (or the killed process's, #2654); only the picker's Start discards
  the saved run itself, abandoning its session once, in `startRun`. Android's hardware Back and
  web's Escape on the picker (its `onRequestClose`) close it and return to the run it covers
  (#3463, `CLOSE_PICKER`): the run is left paused, its save and session untouched, nothing
  abandoned; a later leave saves it as above. The picker's Lobby chip (`ModalCard`'s `onHome`, #3969)
  shares the header Back's `goHome` handler, so it saves a held run and returns to the lobby;
  it never starts a run. With no run under the picker (the cold start's, or a
  finished run's) there is nothing to return to and they start a run like Start. The header's ⋯ menu already paused and
  saved the run as it opened (#2944); the gap was a run paused with the pause button (which
  doesn't save) and then sent to the picker from the pause overlay.
- **Caps.** One wave's payload is at most `WAVE_STATS_MAX_BYTES` (4096, the backend's cap; the
  event queue's own per-row cap, `MAX_EVENT_PAYLOAD_BYTES`, is 8 KB), and a run's waves together
  at most `WAVE_STATS_RUN_MAX_BYTES` (64 KB, the sum of their `JSON.stringify` lengths). Both
  are defined with the other recording caps in `game/_shared/eventQueueConfig.ts` (#3274; the
  engine re-exports them). A wave
  over the per-wave cap is never sent; the rest go oldest first until the next one would pass the
  run cap, and no later wave is sent after that. The engine already keeps the list within these
  caps (`collectClosedWave`), so memory and the pause save stay bounded however long the run: a
  wave it can't keep is counted in `state.closedWavesOverflow` (waves, bytes, largest wave's
  bytes, and whether the run cap closed the list), saved with the run like `closedWaves`
  (`ADDED_STATE`, `NO_OVERFLOW` if missing or invalid). The kept list's size is a running total,
  `state.closedWavesBytes`, so a close serializes only the new wave; a restore recomputes it from
  the restored list. **The shared recorder is the send (#3280).** The screen runs
  `useGameRecorder("starswarm", { policy: "on_session_end" })` (a `useGameSync` plus
  `game/_shared/gameRecorder.ts`, [GAME-CONTRACT §2.10](../GAME-CONTRACT.md#210-recording-gameplay))
  and, from `sendClosedWaves` (the game-over and abandon hook, never the tick or render loop),
  calls `record("wave_completed", { ...wave })` for each closed wave in order. The recorder holds
  them in memory and saves them in **one** `enqueueEvents` call when the session ends
  (`syncComplete` / `syncRestart` / unmount), ahead of `game_ended`. It applies the caps from
  `gameEventRegistry.starswarm` in `eventQueueConfig.ts` (`maxBytes` 4096 for the type,
  `sessionMaxBytes` 80 KB since #3393: the run's 64 KB of waves plus 16 KB of wave timelines,
  D4), so there is no Star Swarm copy of them. `wave_completed` is
  registered with `envelope: false`: the payload goes out exactly as the engine built it, with no
  `unit`, `t_ms` or `actor` added and no `v` rewritten, and the caps measure that same JSON. If a
  wave is left out the **recorder** sends one throttled Sentry warning for the session
  (`gameRecorder: recorded events over the size caps not saved`, sent only for an oversize or session-cap drop (#3493), tag `subsystem: gameRecorder`,
  `game_type: starswarm`) with counts and sizes only (`recorded`, `saved`, `dropped_oversize`,
  `dropped_session_cap`, `saved_bytes`, `largest_bytes`, ...). Waves the engine itself left off
  are reported by the screen, throttled to one per app session
  (`captureThrottledMessage`, key `starswarm.waveStats.engineDrop`, message
  `starswarm: wave_completed / wave_timeline events over the payload caps not sent`, tag
  `subsystem: starswarm.waveStats`; `engine_dropped`, `engine_dropped_bytes`, and since #3393 the
  timeline counts below; built by `engineDropCounts` in `waveEvents.ts`). With no game session open at the run's end, nothing is recorded (as
  `syncEnqueue` was a no-op then), so no wave is carried into the next run.
  At the measured worst case (about 3.7 KB a wave) 64 KB holds 17 waves; a typical wave is a few
  hundred bytes. Tests: `waveRecorder.test.ts` (payload identity, nothing in the frame loop),
  `waveEvents.test.ts` (the caps through the recorder), `StarSwarmScreen.waves.test.tsx`.
- **Isolated.** Queueing the waves runs inside a try/catch (a failure goes to Sentry with
  `subsystem: starswarm.waveStats`), so it can never stop `syncComplete` from recording the run or
  its leaderboard row.
- **Dev flag.** Dev-panel actions flag the wave in the engine (above). The dev panel's infinite
  lives undoes a lost life after `tick` — by then a run-ending hit has already closed the wave as
  `died` — so the canvas (native and web) flags the wave's stats `dev` and, if that tick closed a
  wave, marks that `closedWaves` entry (and `lastClosedWave`) `dev: true` too. The reverted
  `died` entry is still sent, flagged, and so is the same wave's later `cleared` close: two
  entries for one wave number, both `dev`. Filter on `dev` to leave them out. For whole runs, use
  the run's own flag, `games.metadata.dev_affected` ([below](#dev-affected-runs-3510)).
- **Wave timelines (#3393).** The run's kept wave timelines (`state.closedTimelines`, the
  [diagnostics design](starswarm-diagnostics.md)) go out from the same `sendClosedWaves` call, the
  same once-per-run flag and the same open-session check, as `wave_timeline` events (registered
  `envelope: false`, `maxBytes` `TIMELINE_MAX_BYTES` 1,024, REPLAY tier, not on the keep-list).
  They are recorded **after every `wave_completed`**, the `died` timeline of the highest wave first
  and then the others oldest first (`timelinesInSendOrder`, `waveEvents.ts`), so any cap that
  bites — the recorder's session cap or 256-raw-event hold, or the server's prefix rule — cuts
  timelines before a wave summary, and cleared-wave timelines before the death's. The screen
  hands the canvas `timelineEnabled` (the replay dial's `isRecordingEnabled("starswarm")`), which
  the canvas asks once each time it creates a run (`initStarSwarm(..., { timelineOn })`); a
  restored run keeps its saved flag. The pause save carries every timeline field, restored by
  `restoreTimelineFields` (`timelineSave.ts`) under the rules in
  [Pause, resume, abandonment, process death, duplicates](starswarm-diagnostics.md#pause-resume-abandonment-process-death-duplicates-3393).
  The engine-drop warning above fires when waves or timelines were lost to a cap
  (`closedWavesOverflow.waves`, `closedTimelinesOverflow.waves` or `.full`) and carries
  `timeline_dropped`, `timeline_bytes`, `timeline_clean`, `timeline_dev_repeats` and
  `timeline_unrecorded`; the last three never fire it alone. Tests: `timelineRecorder.test.ts`,
  `timelineRecorder.dial.test.ts`, `timelineSave.test.ts`, `StarSwarmScreen.timeline.test.tsx`.

### Dev-affected runs (#3510)

A run the dev panel touched is flagged once, for the whole run, so a build that ships with dev
tools on can't quietly put dev runs on the leaderboards or into the stats. Owner decision on #3510:
such a run is **saved, but kept off the leaderboards, the `/stats/me` roll-ups and analytics**; one
reaching production raises a Sentry warning; the server never rejects it.

- **The flag.** `StarSwarmState.devAffected` (engine, `types.ts`) is latched — never cleared,
  carried across waves by `startNextWave`. It is set by the dev panel's **New Game** (the screen
  adds `devRun: true` to its `DevOptions`; the canvas opens the run with
  `initStarSwarm(..., { devAffected: true })`, whatever the panel's options) and by every path that
  flags a wave `dev` (`markWaveDev` sets both: dev power-ups, a thrown asteroid, killed escorts, any
  live switch, the wave jump, the infinite-lives revert). The dev panel's own handlers also latch
  it directly (`onDevAction` → the screen's `latchDevAffected` → the canvas's `markDevAffected`):
  a power-up, a thrown asteroid, killed escorts, or a live switch turned on — even one the engine
  ends up ignoring. A run started while a live switch is on counts from its start. The sound mixer
  and the frame readout change nothing in the run and don't flag it. All of these are dev-panel
  handlers or the existing dev branches; the frame loop does no new work.
- **How it relates to the per-wave `dev`.** `dev` on a `wave_completed` (and `wave_timeline`) says
  that **wave's** numbers aren't a real player's, so a per-wave analysis can drop just those waves;
  it starts over each wave. `devAffected` says the **run** was touched anywhere, including by a dev
  New Game whose waves are otherwise unflagged, or a dev wave the caps kept off `closedWaves`. A run
  with any `dev` wave is always `devAffected`; the reverse need not hold.
- **Sent once, at the run's end.** At game over the screen adds `dev_affected: true` to the
  completion's result (`devAffectedResult`, `devAffected.ts`). A run **abandoned** by the hook — a
  new run's restart, or leaving the screen — carries it too: the screen registers a progress
  snapshot (`setProgressSnapshot`) that is `{ result: { dev_affected: true } }` for a flagged run,
  so the abandon's `PATCH /complete` (and its `game_ended` event data) carry it, through the same
  `StarSwarmResult` validation, into `games.metadata.dev_affected`. A clean run sends nothing
  extra either way, and no new request is made (no migration: the existing JSON column).
- **Its waves.** When a flagged run's waves are sent (`sendClosedWaves`, at game over or the
  abandon), every `wave_completed` and `wave_timeline` goes out with `dev: true` (`asSent`), so
  per-wave analytics drop a dev run's waves even where the engine left a wave unflagged (a dev New
  Game's waves). `dev: true` is shorter than `dev: false`, so the caps still hold.
- **The one gap.** A dev run killed by the OS and **never resumed** has no result: the stale-session
  sweep closes its row as abandoned without `dev_affected`, and it sends none of its waves (as for
  any such run). Such a row ranks nowhere (abandoned) and adds no play time (no `duration_ms`); it
  still counts as one `/stats/me` session.
- **Pause and resume.** `devAffected` is saved with a paused run (`ADDED_STATE`, so older saves
  still load). A save without it (or with anything but `true`) restores as flagged when its live
  wave or any saved closed wave is `dev`, else clean.
- **Sentry tag.** `starswarm.dev_affected` is a per-session tag (`setGameSessionTag` in
  `game/_shared/sessionTags.ts`): written only while the run's session is tagged, and reset to
  `"none"` with the `game.*` tags when that session completes, is abandoned or discarded, a new one
  starts, or the stores are cleared — so it never rides another game's events. The screen writes
  it (`tagDevAffected`) at a run start (`"true"` / `"false"`, dev-tools builds only), on a restored
  run (`"true"` for a flagged run in any build, `"false"` in a dev-tools build) and on the first
  dev-panel latch (`"true"`). A store build never writes it at a run start.
- **Server.** `StarSwarmResult.dev_affected` (optional; a non-boolean value reads as `true`, never a
  400). `games.filters.not_dev_affected()` (only JSON `true` excludes) is in every board's
  `board_filters` (the rank route says `not_rankable`) and in every `/stats/me` query, so a flagged
  run adds nothing to `sessions`, `completed` (XP), `best_value` or `time_played_ms`. In production
  (`ENVIRONMENT=production`) `StarSwarmModule.reconcile_result` sends one Sentry warning,
  `starswarm: dev-affected run in production` (fingerprint `starswarm-dev-affected-in-production`,
  tags `game_type`, `dev_affected`; no ids, no values), throttled to one an hour per process. The
  pre-launch API the internal builds use is not production, so their dev runs say nothing.
- **Analytics.** Any query over Star Swarm runs or their `wave_completed` rows should join
  `games` and leave out `metadata->>'dev_affected' = 'true'` (and per-wave `dev` for wave-level
  work).
- **Store builds.** `DEV_TOOLS` (`__DEV__ || isPreLaunchApiBuild()`) gates the DEV button, the
  panel and the canvas's dev options, so in a store build no handler can set the flag
  (`StarSwarmScreen.devAffected.store.test.tsx`).
- **Volume, caps, dial (epic #3273), `damage.hitsByTier` (#3710).** On the existing
  `wave_completed`, which is a keep-list type: **never pruned** and uploaded from every session
  whatever the replay sample rate, in the same single batch at session end (never during play;
  counting is at hit time, a handful a wave, nothing on the frame path). Measured by
  `waveStats.hitsByTier.test.ts` and `backend/tests/test_starswarm_hits_by_tier.py`: the worst case
  (all 12 cells at 99,999) adds **236 B** (`,"hitsByTier":{...}` compact), a hit on one tier 34 B,
  a typical damaged wave about 60-100 B. Estimate (assumptions, not measured in the field: 8
  waves a run, half the waves damaged, 1,000 runs a day): about 30 B a wave, 0.25 KB a run, 0.25 MB
  a day, about 7.5 MB a month, about 90 MB a year unpruned (18% of the 500 MB Free plan a year at
  that volume; negligible at today's). **Cap:** the 4 KB per-wave (`WAVE_STATS_MAX_BYTES`) and 64
  KB per-run caps are unchanged and bound it (the worst-case wave test still fits; at worst a run
  keeps one wave fewer). **Dial:** the server env var `STARSWARM_HITS_BY_TIER` (default `true`;
  Render env, redeploy, no app release): `false` strips `damage.hitsByTier` at
  `validate_wave_completed` before storage, the rest of the event unchanged (the bytes still arrive
  but are tiny and capped). `game_types.replay_enabled = false` is still the coarse switch and stops
  the whole wave. Deploy order: **backend first** (`WaveDamage.hitsByTier`; before that the field
  would be silently dropped as an unknown key). `gunsPeak`: 13 B a wave on the existing `wave_completed`,
  under its 4 KB per-wave and 64 KB per-run caps, uploaded only by the on-session-end recorder and
  turned off with the rest of the wave by the replay dial's kill switch
  (`game_types.replay_enabled = false`). `dev_affected`: 20 B (`,"dev_affected":true`) on the
  completion or abandon of a flagged run only (plus the same on that abandon's `game_ended`) — none
  on a clean run, at most one per session. The Sentry warning:
  at most 24 a day per backend process. Tests: `devAffected.test.ts`,
  `StarSwarmScreen.devAffected*.test.tsx`, `backend/tests/test_starswarm_dev_affected.py`.

### Rock counters (#3247)

The counter paths and the helpers that bump related counters together live in
`engine/waveCounters.ts`; the scenarios are in `__tests__/waveStats.rocks.test.ts`.

- `rocks.spawned[kind]` — every rock that entered play: timed spawns (`tickAsteroids`) and dev
  throws (`throwAsteroid`). **Dev-throw rule:** a dev throw counts in `spawned[kind]` _and_ in
  `rocks.devSpawned`, so `spawned` is everything that entered play and `devSpawned` the subset the
  dev panel threw. The two halves a broken large rock splits into are not spawns (the run-wide
  `rocksSpawned` doesn't count them either), but their own breaks do count in `broken`, so
  `broken` can exceed `spawned`. Σ `spawned` over a run's waves = `runStats.rocksSpawned`.
- `rocks.broken[breaker]` — each rock counts once, when its HP reaches 0, by what did it:
  - `player`: player-owned shots that finished it (`absorbBulletsIntoRocks` in
    `resolveRockContacts`) — Buddy's burst shots are player-owned and included, as they are in
    `runStats.rocksBrokenByPlayer`;
  - `enemy`: enemy shots, flak included (= `runStats.rocksBrokenByEnemy`);
  - `bomb`: every rock still whole when a Smart Bomb goes off, collected or from the dev panel (a
    rock a shot already broke earlier in the same pass is the shot's);
  - `contact`: a rock that shattered on impact — a rock on the player's hull (absorbed by the
    shield or not), a small rock on an enemy ship, any rock on the escorted Carrier's force field,
    and a small rock on Buddy. A large rock that strikes a ship or Buddy flies on and isn't broken.
- `rocks.enemiesStruck[tier]` — strikes that damaged a ship (the run-wide `tierStats[tier].struck`
  for the wave); `rocks.enemiesDestroyed[tier]` — the strikes that took its last HP, which are
  also `combat.kills[tier].rock`. A rock shattering on the escorted Carrier's field is a deflect
  (`carrier.armorDeflects`), not a strike. `rocksStrikeEnemies` reports the kills and shatters for
  counting only; what a strike does is unchanged (the #3131 PROTECTED FEATURE).
- `rocks.playerHits[result]` — the same events as `damage.hits.rock[result]` (see the multi-hit
  rule below).
- `rocks.buddyHits` / `rocks.buddyDestroyed` — the same events as `buddy.hits.rock` /
  `buddy.destroyed.rock`.
- `rocks.dodge[tier]` — `rolls`, `dodged`, `pathRolls`, `pathDodged` and `flak`, bumped beside
  every run-wide `tierStats` bump (`tickAsteroidThreats`, and the Carrier's diverted flak volley in
  `tickEnemies`), so Σ over a run's waves = `tierStats`.

### Combat, damage and Buddy counters (#3248)

The scenarios are in `__tests__/waveStats.combat.test.ts`, with the seeded multi-wave invariants.

- `combat.spawned[tier]` — the roster the wave was built with (counted at open), plus the
  Carrier's reinforcements as `Grunt` (the same launches `carrier.gruntsLaunched` counts).
- `combat.kills[tier][method]` — one per ship death. The method is `killMethod(mod, by)` in
  `scoreLedger.ts`, next to `scoreSource`: the kill's ledger modifier where it has one (`dive`,
  `rout`, `bomb`, `ram` — `KillModifier` is a subset of `KillMethod`, so they can't disagree),
  `shot` for a plain shot kill, and `rock` / `buddy` for the killers the modifier doesn't name. A
  Buddy shot's kill is `buddy` whatever phase the ship was in, though it still scores under the
  shot's ledger source. For each tier, Σ methods = ships of that tier that died on the wave; a
  routed Grunt that escapes didn't die, and the dev panel's `killEscorts` isn't counted (its wave
  is flagged `dev`). Combinations that can't happen: Carrier × `dive` / `rout` / `ram`, and
  Elite / Guardian × `rout` (the contract rows list them as `UNREACHABLE`).
- `combat.shotsFired` — the player's bullets as each trigger pull spawns them (`tickPlayer`),
  and one per Lightning beam per pulse (#3562, see [Lightning beam](#lightning-beam-3562));
  `combat.shotsHit` — those bullets that damaged a ship, once per bullet on the first ship it
  damages (a piercing shot through three ships is one hit; a shot the Carrier's field deflects is
  none), so `shotsHit ≤ shotsFired`; `combat.shotsOnRocks` — those bullets spent on rocks. Buddy's
  shots are not the player's and count in none of the three. The three don't partition
  `shotsFired`: a piercing shot that hits a ship and is then absorbed by a rock counts in both
  `shotsHit` and `shotsOnRocks`, so only `shotsHit ≤ shotsFired` holds.
- After a restore, wave stats that start fresh (an older save, or stats that don't fit this build)
  — and kept stats from a build before #3248, whose `combat.spawned` is all 0 — take the saved
  roster, every ship of the wave alive or dead, as `combat.spawned`, so the kills still to come
  have spawns to match (`restoreSavedState`).
- `damage.hits[cause][result]` — hits on the player as `resolvePlayerHit` resolves them.
  **Multi-hit rule:** the shield takes every projectile, and each counts — one `shield` hit per
  bullet, rock and beam it absorbed. Anything that gets through costs one plate or one life for the
  whole tick however much landed, so it is one hit, charged to one cause: the ram (a ram only
  lands alone or beside absorbed projectiles), else `beam` > `rock` > `bullet`. The other
  projectiles that landed on that tick are spent but count no hit (a rock among them still counts
  as a `contact` break). The shield never takes a ram, so `ram` × `shield` can't happen.
  (`powerUps.shieldAbsorbed` counts bullets and rocks only, so it is Σ `shield` less the beams.)
- `damage.hitsByTier[tier][result]` (#3710, additive on `v` 2) — the same grid by the enemy tier
  that landed the hit (`ENEMY_TIERS` × `HIT_RESULTS`, no new vocabulary), counted beside `hits` in
  `countPlayerHit`. **Attribution:** an enemy bullet is charged to the tier of the ship that fired
  it (`Bullet.tier`, stamped where a shot enters play: the `fireShipShots` funnel in
  `engine/enemies.ts`, which also covers the Carrier's twin lasers and its flak, and the fighters'
  flak in `engine/asteroids.ts`; a restored Carrier laser with no stamp reads as Carrier through
  its `source`); a ram to the rammer; a beam to Carrier; a rock to no one (rocks stay in
  `hits.rock` only). The shield charges each soaked bullet to its own tier. A plate or life is one
  hit per tick (rule above), so when several bullets land on one tick it goes to the **first in
  array (firing) order**. A bullet restored from a save from before #3710 has no tier and is
  counted in none. So, per result, `Σ hitsByTier + hits.rock = Σ hits` for a run made on this
  build (`expectPairedCounters`); a run that spans the update can fall short by that one paused
  run's pre-update bullets. `Bullet.tier` is never read by play, is left out of the save spec and
  `SAVE_FINGERPRINT` (like pickup `source`) and out of the golden `sha()`: no hash moved. Wire:
  sparse like every table, inside `damage` (a wave with no hits sends nothing). Surface: the dev
  panel's Run stats "hits on you this wave, by tier" table only (no end-of-run card, no new locale
  keys). Volume below.
- `damage.deathCause` — the cause of the hit that took the last life, set when it lands; a
  same-tick bonus life that rescues the ship clears it again. Null on a wave closed `cleared`.
- `damage.deathPhase` (#3535, `v` 2) — when that hit landed: `combat` (`Playing`), `pickupWait`
  (`ClearAwaitingPickups`: the last enemy is down, pickups still falling) or `extraction`
  (`Extraction`), from `DEATH_PHASES` in `engine/registries.ts` (`deathPhaseOf`). Written once,
  in `tickCollisions`' `dead` branch from the same end context the game-over card reads (#3534,
  `withDeathPhase`); cleared with `deathCause` by a same-tick bonus-life rescue (`tickBonusLives`).
  Null on a cleared wave and left out of its wire form. So a `wave_completed` row alone says
  whether the player died after the last kill (a beam released before the Carrier fell, a rock
  in the pickup wait), with no timeline needed. Cost: about 20-26 B (`,"deathPhase":"combat"` is
  22 B, `"pickupWait"` / `"extraction"` 26 B) on the one died wave of a run, nothing on cleared
  waves. Dev only: the dev panel's infinite-lives revert (`devRevert`) undoes the GameOver but not
  the wave's `deathCause` / `deathPhase`, so a dev-flagged wave that is later cleared can still
  carry both. Such a wave is always `dev: true`; on a real run's cleared wave both are null.
- `buddy.launched` — pickups collected and dev-panel launches (= `runStats.buddyLaunched`).
- `buddy.hits[cause]` — every enemy shot, Carrier beam and rock that landed on a Buddy, the fatal
  ones included; `buddy.destroyed[cause]` — each Buddy lost, charged to the cause whose damage
  brought it to 0 HP in resolution order (shots, then beams, then rocks). `resolveBuddyHits`
  returns both; Σ `destroyed` = `runStats.buddyLost`.
- `buddy.shotsDrawn` — enemy shots diverted at Buddy (= `runStats.buddyShotsDrawn`);
  `buddy.kills[tier]` — the same kills as `combat.kills[tier].buddy`.

### Adding content

This checklist is for the `wave_completed` payload vocabulary. A new Star Swarm event _type_ is a
different change: see [Adding an event type](../GAME-CONTRACT.md#adding-an-event-type) (the app's
`gameEventRegistry`, a seeding migration and a validation decision, held together by
`backend/tests/test_event_registry_contract.py`).

**Checklist: adding a power-up, enemy tier or hit cause** (or any other registry value). Each step
has a test that fails until it is done:

1. **Registry entry** — add the value to its array in `engine/registries.ts`. The stats tables pick
   it up on their own (at 0), so the build passes; only hand-written `Record`s keyed by that type
   fail to compile until they list it. The values are wire vocabulary, pinned by the "hold the v2
   schema's values" test in `__tests__/waveStats.test.ts`: update it in the same change.
2. **Counter** — count it where it happens with `bumpWave` (on a hot path, hoist the path as a
   `const` tuple; see `engine/waveCounters.ts`). A power-up needs its spawn (with a `source`) and
   collect / miss / leftover counted, an enemy tier its spawns and kills, a hit cause its hits.
   Where a run-wide `RunStats` / `TierStats` twin exists, bump both together:
   `__tests__/waveStats.invariants.test.ts` checks that the waves sum to it, and that the other
   cross-section invariants (power-up conservation, kills = deaths, lives, score, pacing) still
   hold at every difficulty tier.
3. **Contract row** — this is the guard. `__tests__/waveStats.contract.test.ts` fails, naming the
   value and the row file (`__tests__/waveStatsContract/<section>.ts`) that needs a row proving the
   new value is counted (an enemy tier needs one in each of `rocks`, `buddy` and `combat`). A
   section's `pending` list spells out values one by one (it is never derived from the
   registries), so a value added later is never silently pending. A new section field needs a row
   too.
4. **Backend Literal** — add the value to its `Literal` in `backend/starswarm/models.py`
   (`StarSwarmWaveStats`, #3250), or the server logs it as unknown.
5. **Registry fixture** — add it to `backend/tests/fixtures/starswarm_wave_stats_v2_registries.json`.
   Two parity tests read that file (#3252): the app's `__tests__/waveStats.parity.test.ts` fails
   until it equals `registries.ts` exactly, and the backend's
   `tests/test_starswarm_wave_stats_parity.py` fails until the `Literal` sets cover it — so a value
   added on one side only fails CI, with a message naming the file to edit. Also add the value to
   the sample payload, `backend/tests/fixtures/starswarm_wave_stats_v2.json`, in the table its
   registry is read from (e.g. `powerUps.collected`, `combat.spawned`, `damage.hits`): the
   backend's `test_the_fixture_has_a_key_from_every_registry` requires each of those key sets to
   equal its `Literal`.
6. **Golden fixtures** — re-record the golden replay (`UPDATE_GOLDEN=1`, see
   `goldenReplay.test.ts`) if the change moves a counter in it
   (`__fixtures__/golden-replay-seed42.waves.json`, the replay's closed waves and leaderboard
   result) or alters play (`golden-replay-seed42.json`), and say which in the PR. A new field on a
   bullet, pickup or other state object that only labels the stats (like `Bullet.tier`, #3710, or a
   pickup's `source`) stays out of the gameplay hash: strip it in `sha()`
   (`__tests__/helpers/goldenRuns.ts`) and out of the save spec (`saveShape.ts`, `Omit` plus an
   optional fit check), so no hash and no paused run is lost.
7. **`v` bump — only if the shape changes.** A new value in an existing keyed table is not a shape
   change (the backend keeps unknown table keys). A new section, field or table, a rename, or a
   changed meaning is: bump `WAVE_STATS_VERSION` on both sides in the same release (see
   [wave_completed event (backend)](#wave_completed-event-backend)).
8. **Wave timeline (#3392)** — the timeline sends registry values as array indices
   (`engine/waveTimeline.ts`), so append a value, never insert or reorder one: an append keeps every
   index, a reorder is a `wave_timeline` `v` bump. A new hit cause is recorded by the existing
   `HULL_HIT` / `LIFE_LOST` / `RUN_LOST` entries once `resolvePlayerHit` charges it. A new power-up
   records nothing until it is given a code: decide whether it belongs in the timeline
   (diagnostics doc, decision D9), and if so add it to `tlPickup` (and `tlBuffEnd` for a timed buff)
   with a capture test in `__tests__/waveTimeline.capture.test.ts`. A new Carrier kill path needs a
   `tlCarrierDown` beside its `countKill`, and a new `GamePhase` an entry in `TIMELINE_PHASES`.
   New codes and their trigger points are listed in the
   [code table](starswarm-diagnostics.md#code-table-v1).
9. **Sound (#3526)** — a new power-up is a pickup: give it a `starswarm.<name>` key on the shared
   pickup file in `sounds.ts` (and a `SfxVolumes` entry plus a dev panel `MIXER` row) and call it
   from `playPowerUpCollect`; a timed one that should hum while active is a loop, and one that
   should mark its start, warning and end gets cues in `soundCues.ts` (see [Sound](#sound)). A new sound file needs an entry in `SOUND_CREDITS.md` or
   `__tests__/assetCredits.test.ts` fails.

## Scoring

All positive score awards are multiplied by the selected difficulty multiplier.

| Event                               |     Base score |
| ----------------------------------- | -------------: |
| Grunt kill                          |            100 |
| Elite kill                          |            200 |
| Guardian kill                       |            400 |
| Carrier kill                        |           1000 |
| Enemy killed while Diving/Circling  |        2× base |
| Fleeing Grunt caught by player fire |            200 |
| Fleeing Grunt killed by Smart Bomb  |            100 |
| Ordinary wave clear                 |     500 × wave |
| Boss-wave clear                     | 500 × wave × 2 |

### Zero-score events

No direct points are awarded for:

- destroying an asteroid with player fire;
- destroying an asteroid with enemy fire/flak;
- an asteroid killing an enemy;
- a routed Grunt escaping;
- collecting a power-up;
- collecting salvage at Guns L3;
- collecting hull plating at Hull 2.

Asteroid-caused enemy deaths still count toward wave clear/escalation but do not advance the normal
player-kill power-up counter. Smart Bomb kills do award normal enemy base score because the bomb is
a player power-up.

### Per-wave score breakdown (#2837)

Every award goes through `frontend/src/game/starswarm/scoreLedger.ts`, which credits it to the
current wave on `state.scoreLedger` (saved and restored with a paused run, so a resumed run never
counts a point twice). Sources are keyed by the engine's tier id, so a renamed tier needs no change:
`<tier>` (shot kill in formation), `<tier>:dive` (shot kill while Diving/Circling), `<tier>:rout`
(fleeing Grunt caught), `<tier>:bomb` (Smart Bomb, pickup or dev panel), `<tier>:ram` (a diver that
rammed the ship), and `clear` (wave-clear bonus, credited to the wave it cleared). Readers must
treat the source set as open. Since #2843 the escort tier's sources are `Guardian`,
`Guardian:dive`, … . Results from older builds carry `Boss`, `Boss:dive`, … for the same tier.
The backend keeps both unchanged (it validates shape, not names), so a reader that aggregates
across builds should treat `Boss*` as `Guardian*`.

Game over sends it as the result's `score_breakdown`:
`{v: 1, earlier?: {first, last, total, pts}, waves: [{wave, start, end, total, pts}], unattributed?}`.
The run starts at 0 and waves that scored nothing are absent; `earlier.total` + every
`waves[].total` + `unattributed` (present only when non-zero) equals `final_score`. A wave's
`start`/`end` are the ledger's running total and exclude `unattributed` points; the backend
reports a kept breakdown with non-zero `unattributed` to Sentry as a sign that a scoring path
bypasses the ledger. It is bounded:
the ledger keeps the last 20 scoring waves in detail and folds older ones into `earlier`, and the
summary folds further until its compact JSON is ≤ 4 KiB (`BREAKDOWN_MAX_BYTES`), so the whole result
stays well under the backend's 8 KiB limit (worst case measured ≈ 4.3 KB as the server counts it).
The breakdown is in the result only, not the `game_ended` event. The owner sees it on Game Details (Profile → Recent Games → a run; `frontend/src/components/gameDetail/`, #2840) as one row per wave with its sources, the `earlier` fold as one "Waves X–Y" row, and a note when it doesn't add up to the score.

`StarSwarmResult` checks the block adds up (per wave `end - start == total == sum(pts)`, each
wave starting at the previous `end` or at `earlier.total`, waves strictly ascending, strict
non-negative integers) and, when the completion's `final_score` is in the validation context,
that it reconciles to it. A block that fails is dropped to `null` and reported to Sentry
(`starswarm-result-breakdown-dropped`, field paths and error types only); the run still completes
and ranks.

Adding `scoreLedger` to the saved state changed `SAVE_FINGERPRINT`, so a run paused on a build
before #2837 is discarded once, not restored, after the update (Star Swarm is hidden in store
builds, so this is accepted). #2843 did the same again (`carrierBeams`, `carrierStage`, the
Carrier's `runPhase`/`runTimer`, and the Guardian renames of `startingNonLeaderCount` and the
`guardian*ThresholdCrossed` latches), so a run paused before it is discarded once too. No save
restores with a `"Boss"` tier id.

## Leaderboard and Run Reporting

- **Metric and direction:** `final_score`, higher is better, labelled `score` (`board` in `backend/starswarm/module.py`; `BOARDS.starswarm` in `frontend/src/api/vocab.ts`). It is the points at game over.
- **Tie-break:** none declared. Equal scores go to the entry the server received first (`received_at`), the last tie-break on every board.
- **Partitions:** `difficulty_tier`: each of the ten tiers in `DIFFICULTY_TIERS` (`backend/starswarm/models.py`) is its own board, and only those tiers have one (`partition_values`). A row with no tier counts as `LieutenantJG` (`partition_defaults`). A row with any other tier is stored but never ranks.
- **Recorded, not partitioned:** result (`StarSwarmResult`): `outcome`, `wave_reached` and `score_breakdown` (#2837, [above](#per-wave-score-breakdown-2837)) (`difficulty_tier` is repeated there too). The owner reads them back in `metadata` from `GET /games/{id}`.
- **Max value:** none (#2519 decision 14).
- **Outcomes:** `has_winner = False`: a run ends when the ship is lost. Game over records `completed` (score-only, no win) with `final_score` and the result `{outcome, wave_reached, difficulty_tier, score_breakdown}` (#2626, #2837). Starting another run while one is open, or leaving the screen, records `abandoned` with no result and no score.
- **Duration:** `useGameSync`'s active-play window. The screen sends no `durationMs` of its own (never `0`): the engine keeps no run clock (the per-wave `pacing.durationMs`, [above](#per-wave-stats), is for the wave stats only). The window restarts when a run begins (`beginRun`), so time on the difficulty picker is not counted.
- **How it reaches the server:** since #2626 the run's own `useGameSync("starswarm")` session row is its leaderboard entry. The row opens when the run begins, with `difficulty_tier` as creation metadata. `SyncWorker` sends `POST /games` and `PATCH /games/{id}/complete`. If the player has a display name (`PUT /players/me`), the row ranks with no further step. Each tier's board shows each named player's best run on that tier once. The legacy `POST /starswarm/score` was removed in #2644. Shared rules: [Leaderboard routes](../GAME-CONTRACT.md#leaderboard-routes-2618).
- **Where the player sees it:** the result card reads the run's rank on its tier's board through `lookupGameRank` (`GET /games/{id}/rank`). It asks for a display name only when the player has none. The card's "View leaderboard" link and the ⋯ menu open the Leaderboard screen (#2633) on the finished run's tier, else the current tier. Stats (#2635) are in the ⋯ menu. The device keeps the best score for the card's "Best" and "New best": the shared personal best (#3757, `game/_shared/personalBest.ts`, key `personal_best_v1:starswarm`; the old `starswarm.bestScore` is moved in on the first read), read when the screen mounts and written only when a run beats it (a 0 score never sets one). On a reinstall it is seeded once from the server's best score across tiers (the stats the app already fetches, #3802); nothing is written to the server. Store builds hide Star Swarm (`HIDDEN_GAMES`, `frontend/src/entitlements/gameVisibility.ts`), so there it has no leaderboard or stats entry point.

### Game-over card: how the run ended (#3534)

The shared result card (`GameResultModal`) shows one cause line under "Reached wave N", in a pill:
bullet "Hit by enemy fire", rock "Hit by an asteroid", beam "Hit by a Carrier beam", ram "Rammed by
an enemy" (`starswarm:result.end.<cause>`). When the lethal hit landed in `ClearAwaitingPickups` or
`Extraction`, a smaller second line reads "after the last enemy fell" (`result.end.afterLastKill`):
the player who killed the last enemy and then died to a beam already in flight can see why.

- **Where it comes from.** `StarSwarmState.endContext` (`{ cause, phase }`) is set in
  `assembleCollisionState` when `resolvePlayerHit` returns `dead`, from the same
  `damage.deathCause` that `withDeathCause` just set, with the phase in effect when the lethal hit resolves; #3535 sends that phase as `damage.deathPhase` on the wire. A hit on the same tick the last enemy dies
  therefore shows the cause without "after the last enemy fell". A same-tick
  bonus life that rescues the ship clears it again (`tickBonusLives`, next to `withDeathCause(.., null)`).
- **Client-only.** The object itself is not in `WaveStats`, the result sent to the server or the
  leaderboard post; since #3535 its phase reaches `wave_completed` as `damage.deathPhase`. It is not saved: a finished run is never saved as paused.
- **Reaching the card.** `handleGameOver` copies it from `canvasRef.current.getState()` into
  `RunResult.end`; the screen passes it as the card's `endNote` prop (`label`, optional `note`), which
  is also spoken in the card's `a11y.announce`. No cause (an older run, a run the dev panel ended) shows no pill. Dev only: the dev infinite-lives
  revert can leave a stale `endContext` until the next real lethal hit.
- **New hit cause.** Add its `result.end.<cause>` string to every locale (the template literal in
  `StarSwarmScreen` would otherwise show a raw key).
- **Cost.** One assignment on the lethal hit; no network, no logging, nothing per frame.

## HUD (#3598)

The in-game HUD, restyled in the art epic (#3590) to the owner's pick **H1-A**, the flight HUD
redistributed across both top corners so the centre stays clear for the Carrier and its Guardians:

| Position        | Content                                                                                                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Top left        | `SCORE` caption (Manrope 700, dim) over the grouped score (`12,450`; Space Grotesk 700, white, glow).                                                                                         |
| Under the score | The `GUNS L{n}` and `HULL {n}` chips, **stacked** (never side by side): rounded outline chips, cyan GUNS and plating-blue HULL, Manrope 700. Each grows to fit its label.                     |
| Top centre      | `BEST` over the best score (Space Grotesk 400, dim), the difficulty line (`Lieutenant ×1.5`, Manrope 600) under it.                                                                           |
| Top right       | `WAVE` over the wave number (Space Grotesk 700, white, glow).                                                                                                                                 |
| Under the wave  | The lives as mini ships (the player's chosen ship, #3600), right-aligned; under them the power-up timer: the power-up's hex chip token (#3595), its name and a 10-segment bar, right-aligned. |
| Centre          | Clear. The pickup toast, the collect / crack cues and the banners keep their slots.                                                                                                           |

- **One source of truth.** `render/hudStyle.ts` holds every HUD text style (family, size, line
  height, colour, glow), the geometry (margins, chip and icon sizes, gaps, segments) and the
  segment maths (`segmentsLit`, `litBarWidth`). Native turns the styles into RN text styles
  (`hudTextStyle`, glow = a text shadow with no offset, no per-frame Skia blur) and lays the three
  columns out in `GameCanvas.tsx` (the lives and timer in `LivesIndicator` / `PowerUpIndicator`);
  web draws the same layout with the same numbers into its 2D canvas (`components/starswarm/
webHud.ts`). `hudStyle.test.ts` and `webHud.test.ts` pin the fonts, the layout and the parity.
- **Fonts.** Space Grotesk for numerals and banners, Manrope for captions, chips and body
  (`theme/typography.ts`, `docs/BRANDING.md`). Banners: MISSION COMPLETE, ROUT!, CARRIER SIGHTED,
  "— WAVE N —", the countdown digit and 1UP are Space Grotesk with a soft glow in their role colour;
  the pickup and banked toasts are Space Grotesk glowing in the toast's colour; the collect and
  crack cues are Manrope 700. The pause overlay's title is Space Grotesk with the accent glow and
  its buttons Manrope (`Controls.tsx`). The 6–7 px captions in the mock are 8 px, the HUD's floor.
- **Web fonts.** The web canvas uses the faces `App.tsx` registers with expo-font (CSS font
  `18px "SpaceGrotesk_700Bold", sans-serif`, no weight, since each face is already its weight).
  Canvas text never loads a webfont on its own, and on Safari expo-font resolves before the face
  has loaded, so the canvas calls `document.fonts.load` for every HUD font on mount
  (`loadHudFonts`). Until a face is ready the text draws in `sans-serif`; the loop redraws every
  frame, so the brand face takes over on the frame it lands. A face that cannot load leaves a
  Sentry breadcrumb (no event, no cost). Web now also shows the 1UP flash native always had.
- **Numbers (owner).** The score and the best are grouped in the app language's style, always
  in Western digits: `formatHudNumber` in `render/hudStyle.ts` (`Intl.NumberFormat` with
  `-u-nu-latn`, one formatter per locale, native digits mapped to 0–9 if an engine returns them,
  hand grouping if Intl is missing). Native formats only when the HUD commits; web caches the
  string and re-formats only when the number or the language changes. Screen readers hear
  "SCORE 12,450". The score column is a side column's width at most
  (`hudSideColumnWidth`), the centre column 120 px (`HUD_LAYOUT.centerMaxWidth`): the widest
  realistic score fits, and anything wider shrinks rather than overlapping.
- **Font scaling.** Native HUD text scales with the device setting up to `HUD_MAX_FONT_SCALE`
  (1.3×) and stays on one line; the columns flow top-down, so a larger caption pushes the chips,
  lives and timer down with it (nothing is measured). The countdown digit does not scale.
- **RTL.** The HUD does not mirror in Arabic or Hebrew: it is part of the playfield, like the
  canvas, and native runs with RTL layout off (`i18n/i18n.ts`). Only the strings are translated;
  the score stays top left and the wave top right. Every new string is at most 10 characters
  (`starswarmHudLabels.test.ts`), and the chips grow to fit, so nothing overlaps or clips.
- **Accessibility.** Screen readers hear "SCORE 120", "BEST 500" and "WAVE 3" as one element each
  (`hud.scoreValue` etc. as the group's label); the chips say GUNS and HULL in words, so no meaning
  is carried by colour alone. Every HUD text colour is in the contrast tests
  (`gamePalettes.test.ts`), the chips' text measured on the chip fill.
- **Cost.** No new engine state, `HudState` field, React commit, image or font file: the lives and
  timer reuse the ship and pickup sprites already bundled, and the HUD draws in the three brand
  weights the app already loads.
- **Strings:** `hud.scoreLabel`, `hud.bestLabel`, `hud.waveLabel`, `hud.powerUpShield`,
  `hud.powerUpLightning` (new, every locale), `hud.guns`, `hud.hull`, `tier.*`.

## Pause, Backgrounding, and Resume

Star Swarm **does persist paused runs**.

`frontend/src/game/starswarm/pauseStore.ts` stores the paused run in AsyncStorage under
`starswarm.pausedRun`. It saves the complete engine state, difficulty, and engine id/RNG counters
needed to resume safely after a cold process restart.

- Manual pause saves the run.
- Background/inactive transitions save it so the OS can kill the process safely.
- The next process hydrates the save before the screen mounts, with a bounded timeout.
- Corrupt/incompatible saves are dropped rather than restored.
- The screen resumes the shared server session where possible.
- The run's closed waves (`closedWaves`) are saved with it and sent when the run ends, at game
  over or when a new run abandons it (#3251, [Sending wave_completed](#sending-wave_completed-3251)).
- New Game / finish / abandon clears the saved run as appropriate.

This replaces the old, incorrect statement that Star Swarm had no local resume state.

## Sound

Every Star Swarm sound effect is an **original sound synthesized in-house** by
`tools/assets/synth_starswarm_sfx.py` (#3560); none uses Kenney audio. The background music,
`starswarm-bgm.mp3`, is one original, project-owned 6:52.7 track (Round 46, #3638), which replaced the
four Pixabay tracks in #3638. **No third-party audio remains in Star Swarm.**
Credits: `frontend/assets/sounds/SOUND_CREDITS.md`. Why each sound sounds the way it does (the
owner's brief, the variants auditioned, the feedback) is in the
[sound design log](starswarm-sound-design.md).
The background track's provenance, starting points, originality check and playback are in the
[music design log](starswarm-music-design.md); every round's generator and render is archived by the owner outside the repo (#3637). How it plays is under
[Background music](#background-music) below.
The registry is `src/game/starswarm/sounds.ts`; the hook that plays them is
`src/hooks/useStarSwarmAudio.ts`; the screen hands the canvas the callbacks. Overhauled in #3526.

### Key, file, trigger and default volume

Default volumes are `DEFAULT_SFX_VOLUMES` in the hook. They are hand-tuned by ear in the dev panel
mixer (every `SfxVolumes` key has a row there), not derived from anything. The exception is
`bombblast`, `bonuslife` and `beamcharge` (#3763): they were lowered by about 3 dB (1.0, 0.9, 0.9 to
0.7, 0.6, 0.6) because their pile-ups clipped the output, and `useStarSwarmAudio.mix.test.ts` bounds
the summed volume x file peak of the known pile-ups. The mixer steps by 0.1
(rounded to a tenth); its **Music** row (`music`, #3638) steps by 0.05, finer because the music sits
under every effect. Relative loudness between the parts of one effect is baked into the files
(`shield-on` is louder than the shield hum, the Buddy parts are quieter than the Shield's), so related
keys share a default.

| Key (`starswarm.`)                                                 | File                           | Trigger                                                                                                                                                                                                 | Default |
| ------------------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------: |
| `poweruplightning`, `powerupshield`, `powerupbuddy`, `powerupbomb` | `starswarm-pickup.ogg`         | An ordinary power-up is collected, banked (#3512) or not                                                                                                                                                |     0.8 |
| `salvage`, `hullup`                                                | `starswarm-pickup.ogg`         | A salvage crate / hull plating is collected (also at the top of its ladder)                                                                                                                             |     0.8 |
| `bombblast`                                                        | `starswarm-bombblast.ogg`      | A Smart Bomb detonates (below)                                                                                                                                                                          |     0.7 |
| `shieldon`                                                         | `starswarm-shield-on.ogg`      | Once, on the tick the Shield becomes active (below)                                                                                                                                                     |     0.8 |
| `shieldloop` (loop)                                                | `starswarm-shield-loop.ogg`    | While the Shield power-up is active                                                                                                                                                                     |     0.8 |
| `shieldwarn`                                                       | `starswarm-shield-warn.ogg`    | Once per Shield, when `SHIELD_WARN_MS` (1 s) of it is left                                                                                                                                              |     0.8 |
| `shieldoff`                                                        | `starswarm-shield-off.ogg`     | Once, when an active Shield stops in-run (expiry, Lightning, wave boundary)                                                                                                                             |     0.8 |
| `buddyin`                                                          | `starswarm-buddy-in.ogg`       | A Buddy is launched (it starts `Entering`)                                                                                                                                                              |     0.7 |
| `buddyloop` (loop)                                                 | `starswarm-buddy-loop.ogg`     | While any Buddy is `OnStation`                                                                                                                                                                          |     0.7 |
| `buddyout`                                                         | `starswarm-buddy-out.ogg`      | A Buddy turns `Leaving` (peels off); not when it is shot down                                                                                                                                           |     0.7 |
| `buddydown`                                                        | `starswarm-buddy-down.ogg`     | A Buddy is shot down (`buddyJustLost`); replaces the generic sound for its own wreck                                                                                                                    |     0.8 |
| `lightningloop` (loop)                                             | `starswarm-lightning-loop.ogg` | While Lightning is active (replaced the per-shot laser, below)                                                                                                                                          |     0.7 |
| `rout` (loop)                                                      | `starswarm-rout-loop.ogg`      | While any grunt is `Fleeing` (the ROUT! banner's condition)                                                                                                                                             |     0.5 |
| `guns1`, `guns2`, `guns3` (one `guns` volume)                      | `starswarm-guns-{1,2,3}.ogg`   | `gunsUp`: the NEW level picks the file (one, two, three bright rising blips)                                                                                                                            |     0.7 |
| `gunsdown1`, `gunsdown2` (the same `guns` volume)                  | `starswarm-gunsdown-{1,2}.ogg` | `gunsDown`: the NEW level picks the file (one or two dull falling blips), so a loss never sounds like a reward (#3560)                                                                                  |     0.7 |
| `hullhit`                                                          | `starswarm-hullhit.ogg`        | Hull plating absorbs a hit                                                                                                                                                                              |     0.7 |
| `beamcharge`                                                       | `starswarm-beamcharge.ogg`     | Carrier beam charge (0.60 s, fits `BEAM_CHARGE_MS`)                                                                                                                                                     |     0.6 |
| `attackrun`                                                        | `starswarm-attackrun.ogg`      | Carrier attack-run brace (0.8 s, `ATTACK_RUN_BRACE_MS`) + 0.5 s roar-away tail                                                                                                                          |     0.9 |
| `beamfire`                                                         | `starswarm-beamfire.ogg`       | Carrier beam released (0.9 s; a bolt crosses the lane in about 0.4 s, the rest is ring-out)                                                                                                             |     0.9 |
| `reinforce`                                                        | `starswarm-reinforce.ogg`      | Carrier opens its bay for a reinforcement batch (#3561: the telegraph start; the Grunts launch 0.4 s later)                                                                                             |     0.6 |
| `bosswave`                                                         | `starswarm-bosswave.ogg`       | Boss wave sighted, and the Carrier's final stand                                                                                                                                                        |     0.6 |
| `waveclear`                                                        | `starswarm-waveclear.ogg`      | Wave cleared                                                                                                                                                                                            |     0.8 |
| `bonuslife`                                                        | `starswarm-bonuslife.ogg`      | Bonus life                                                                                                                                                                                              |     0.6 |
| `playerhit`                                                        | `starswarm-playerhit.ogg`      | A life is lost (not the fatal hit)                                                                                                                                                                      |     0.7 |
| `gameover`                                                         | `starswarm-gameover.ogg`       | Game over                                                                                                                                                                                               |     0.8 |
| `asteroidsplit` (one `asteroid` volume)                            | `starswarm-asteroid-split.ogg` | A large rock breaks (shot, bomb or contact); one sound per tick, the larger wins (below)                                                                                                                |     0.5 |
| `asteroidsmall` (the same `asteroid` volume)                       | `starswarm-asteroid-small.ogg` | A small rock breaks, including shattering on a hull (below)                                                                                                                                             |     0.5 |
| `explosion`                                                        | `starswarm-explosion.ogg`      | Any new explosion except rock breaks and a downed Buddy's wreck; not on a Smart Bomb tick                                                                                                               |     0.2 |
| `bgm`                                                              | `starswarm-bgm.mp3`            | Background music: one original 6:52.7 track (6.60 MB), looped; carried over between games, opens each visit at a starting point (below). Volume `music` (`STARSWARM_BGM_VOLUME`), the mixer's Music row |    0.57 |

The only intentional file shares are the pickup sound (six keys, one file) and `bosswave` (boss
sighted and final stand). `__tests__/sounds.test.ts` pins the registry: every key resolves, the six
pickup keys share one file, and no entry points at a deleted file.

### Pickup sound vs action sound

- **Pickup** = collecting the item, banked or not. Every ordinary power-up and both ladder crates play
  the one pickup sound. The canvas reports it from `powerUpCollected(prev, next)` (the wave's
  `collected` tally rising, for all six types), so a crate collected at the top of its ladder, which
  fires no upgrade event, still sounds, and a banked power-up sounds when it is banked and not again when it
  takes effect on the next wave. A dev-panel injection plays it only for Shield and Lightning (their buff rising); injected Buddy, Bomb, salvage and hull make no pickup sound (a Bomb still blasts).
- **Action** = the effect running. Timed power-ups get a loop (Shield, Buddy, Lightning), the Smart Bomb gets
  `bombblast`, a gun level change gets its riff. The gun and hull ladders have no timer, so they have
  no "active" sound.
- A salvage crate below the top plays the pickup sound (from the collection) and the gun riff
  (`playUpgrade`, which plays no pickup itself, so there is never a double) on the same tick; both sound (owner default;
  tune the two volumes in the dev panel).

### Smart Bomb detonation

`bombJustDetonated(prev, next)` (`engine/powerups.ts`) is true when `bombFlashTimer` rises, which every
detonation sets: collection in combat (`applyBombBlast`), a banked bomb on the next wave's first combat
tick (`applyBankedPowerUp`), and the dev panel. The canvas calls `onBombBlast` and does NOT call
`onExplosion` that tick, so the bomb's explosions do not stack the generic sound on the blast. It is a
field compare of two states the loop already has: no new per-frame work, no React commit.

### Rock break sounds

`rockBreakCount(prev, next)` and `rockBreakKind(prev, next)` (`soundCues.ts`) decide from two ticked states.
A tick broke rocks when the sum of `waveStats.rocks.broken` rose (#3247 counts each rock once; only
compared within one wave, so a wave boundary reports nothing). The kind is `large` when a large rock
of `prev.asteroids` is gone from `next.asteroids` by id and was not leaving the screen (the same bounds
`tickAsteroids` culls on, projected one 33 ms frame step), else `small` (also the fallback when the
counter rise cannot be attributed). One sound per tick, the bigger event.

Both canvases call one helper, `emitTickSounds` in `soundCues.ts`, so native and web share the rule.
A bomb blast replaces every other explosion sound that tick. A Buddy shot down plays `onBuddyLost`.
Its own explosion does not also play the generic one, but a kill or rock break on the same tick still
sounds. `onExplosion` plays when the explosions spawned this tick exceed those of the rocks and Buddies
that broke. Spawned explosions are counted by id, so explosions expiring the same tick don't hide a new
one. `onRockBreak(kind)` plays the stone sound.
Rocks leaving the screen make no sound. Both keys share the `asteroid` volume (dev-panel row "Asteroid break").

### Shield and Buddy cues

The Shield sits on the player, so its sounds are a second way (besides the HUD timer) to know when it
is up and when it is about to drop. `soundCues.ts` holds the pure edge checks (`shieldJustOn`,
`shieldWarnCrossed`, `shieldJustOff`, `buddyJustEntered`, `buddyJustLeft`) and `emitSoundCues(prev,
next, emit)`, which the canvas calls on each ticked state and around a dev-panel injection (the
tick's `prev` already includes an injection, so the injection path emits for itself) and which reports
through `onSoundCue(cue)` (the screen's `playCue`). Allocation-free, like `updateLoops`.

- **Shield on**: `activePowerUp.type` rises to `shield` (collected, a banked one applied on the next
  wave, the dev panel, or replacing Lightning). **Warn**: `remainingMs` crosses from above to at or
  below `SHIELD_WARN_MS` (1000, in `soundCues.ts`) while the Shield is active on both ticks, so it
  fires once per activation and never for a Shield that ended or was replaced first (a re-collected
  Shield restarts its time and may warn again). **Off**: an active Shield stops for any in-run reason;
  not at game over, a new run or unmount (those just silence the loops).
- **Buddy in**: `runStats.buddyLaunched` rises (every launch, so a re-launch cues again). **Out**: a
  Buddy's phase becomes `Leaving`. **Down**: `buddyJustLost`, played by the screen's `handleBuddyLost`
  with the spoken cue; the Buddy's own explosion does not also play the generic `onExplosion`
  (`emitTickSounds`), but another kill on that tick still does.
  The Buddy loop covers `OnStation` only (the in/out sounds cover `Entering` / `Leaving`).

### Loops

Shield, Buddy, Lightning and the rout are loops: `useLoopSound` in `src/game/_shared/` (a looped `expo-audio`
player with idempotent `start` / `stop`, live volume sync, and mute stopping it).

- **Conditions** (`soundLoops.ts`, `updateLoops`): `activePowerUp?.type === "shield"`;
  any `buddyShips` entry in phase `OnStation`; any alive enemy in `Fleeing` (the `fleeingCount > 0`
  of the ROUT! banner); Lightning's beam on, `lightningBeamOn` (#3560; #3562: the loop follows the
  beam, so it stops when the extraction takes the ship, though Lightning runs on to the boundary).
- **Edge-triggered.** The canvas keeps the last reported value of each condition and calls
  `onLoopChange(loop, on)` only when it changes. The check allocates nothing and runs inside the tick
  the loop already does, never per render: a loop costs a few native calls per run, not per frame.
- **Stops** on pause, the difficulty picker opening over a live run (`loopsHeld`; the music keeps
  playing over the picker by design), game over, a new run (`resetTick` clears every condition), unmount and mute.
  **Resumes** on unpause only if its condition still holds (the canvas keeps tracking edges), and on
  unmute while the condition holds.
- Changing a loop's volume in the dev panel applies to the running loop.
- The rout's one-shot handler keeps the spoken `a11y.rout` announcement; its old sting is gone.

### Background music

One original track, `starswarm.bgm` (`starswarm-bgm.mp3`, Round 46 with a loop edit, 6:52.7, −21.5 LUFS), played by the
shared `useBackgroundMusic` hook with Star Swarm's options (#3638):

- **Volume 0.57** (`STARSWARM_BGM_VOLUME`, the `music` key of `DEFAULT_SFX_VOLUMES`), not the shared
  0.2: about +9 dB, which brings the quieter track level with the old tracks (about −12 LUFS). The
  loop edit's +2.9 dB is in the file (owner option b); the game volume did not change. The dev
  mixer's Music row tunes it live.
- **Carry-over within a visit.** Game over pauses the music. The next game (New Game, play again, or
  a new game from the pause screen) resumes the same player from the same position; it never picks
  another track or restarts. Pause holds and resumes it as before.
- **Starting points.** `src/game/starswarm/bgmCues.ts`: 0:00, 1:06.5, 2:36.5, 3:43.5, 4:50.5 (the owner's
  Round 46 leads into the Gathering Swarm, the organ, the second rise and the choir). On leaving
  the screen (unmount) or the app going inactive or to the background (an iOS app-switcher swipe
  kills it from inactive), the first starting point strictly after
  the current position is saved to AsyncStorage under `bgm.resume.starswarm` (wrapping to 0:00 after
  4:50.5). One write per leave, never during play.
- **Next visit.** The saved point is read once and validated (it must be one of the cues; anything
  else, a first visit or a storage error starts at 0:00). The player seeks there on its first loaded
  status (if none arrives within 3 s, the seek is skipped), then fades in from 0 to 0.57 over 1.5 s
  in 10 steps. Pause, mute or game over during the fade ends it; muted, the music stays silent.
  A resume after game over re-arms the #2923 self-heal, so a lost resume `play()` is retried.
- **Loop.** The track loops 6:52.7 → 0:00 (`loop = true`; the file's last 3 s are an equal-power seam into its opening,
  made by `tools/assets/make_starswarm_bgm_loop.py`).
- **Device check pending (owner):** carry-over across 3 games, resume at the next starting point
  after relaunch, no gap or click at the start, a seek or the loop seam, and the volume under the
  effects, on an iOS and an Android device. Mahjong's music is unchanged (0.2, a random track per
  game, from 0:00).

### Per-shot sounds must not play during normal fire

Normal fire is about 14 shots a second at the top of the ladder: a sound per shot is a stream of
`seekTo(0)` -> `play()` bridge calls on the thread that runs the frame loop, and it is grating.
History (#1106): the laser played on every shot and was hidden by setting its volume to 0; it was
then gated to Lightning fire (`onLaserFire`, about 12 shots a second). #3560 retired the per-shot
laser: Lightning now has `lightningloop`, a loop that runs while it is active, and the `laser` key,
volume, file and `onLaserFire` plumbing are gone. #3562 turned Lightning into a continuous beam,
and the loop plays while the beam is on. A new per-shot sound follows the same rule (a loop or nothing),
and a sound is never "disabled" by a zero volume.

## Client-Side Engine

- Location: `frontend/src/game/starswarm/engine.ts`, a barrel over the `engine/` package ([ARCHITECTURE.md §3.4](../ARCHITECTURE.md#34-star-swarm-engine-layout-2988)); determinism and the engine counters are in [§3.2](../ARCHITECTURE.md#32-determinism-rng-and-counters-2985-2999)
- Screen: [`frontend/src/screens/StarSwarmScreen.tsx`](../../frontend/src/screens/StarSwarmScreen.tsx) (its header lists the screen's concerns; see [GAMEPLAY_STANDARDS §8](../GAMEPLAY_STANDARDS.md#8-screen-layer))
- Rendering: `@shopify/react-native-skia` on native, Canvas 2D on web (`GameCanvas.web.tsx`)

### Player ship and Buddy sprites (#3592, epic #3590)

The player ship is **five stacked layers** of one ship (`player/p1-{base,guns2,guns3,plating1,
plating2}.webp`), not one image. `render/ship.ts` picks them from the held levels: `base` always,
`guns2` at gun level 2 and up, `guns3` at 3, `plating1` at hull 1 and up, `plating2` at hull 2.
The ship id is a parameter (`FrameOptions.ship`, default `"p1"`); the player chooses it in the
ship picker (#3600, below). All three ships' layers (15 images, about 21 KB) are loaded up front by
`assets.ts` and `GameCanvas.web.tsx`, in the order P1, P2, P3, so starting a run never waits on a
ship.

Each layer is 126 x 126 px: the 34 x 34 game box at 3x plus 12 px of transparent margin, so it is
drawn into a 42 x 42 game-px rect centred on the ship (`SHIP_SPRITE_PAD`). The hitbox (`PLAYER_W`,
`PLAYER_H`) is unchanged. Buddy's sprite has the same margin. Native emits one `ship` op carrying
the layer keys (a shared constant list, so no per-frame array); a layer that has not loaded is
skipped, and until the chosen ship's base layer (`p1Base`, `p2Base` or `p3Base`) loads the player is
a cyan triangle on both platforms.

**Ship picker (#3600).** Three free, purely cosmetic ships, named after birds of prey: **Falcon**
(P1 arrow hull, the default for a new player), **Raptor** (P2, forward-swept wings) and **Osprey**
(P3, twin booms). The pre-game modal is titled "Ready to launch". Only the
sprite layers differ: the hitbox (`PLAYER_W`, `PLAYER_H`), `PLAYER_HURT_RADIUS`, stats and guns are
the same, and the ship id never reaches the engine. There are no unlocks, no stat differences and no
premium gating, and nothing is sent to the server: no telemetry, not part of the profile.

- Screen: the pre-game modal (`launch.title`; `difficulty.selectTitle` is only the tier group's a11y label) shows `ShipPicker`
  (`components/starswarm/ShipPicker.tsx`) above the difficulty picker: three tiles, each the ship's
  base layer at 60 dp with its name under it (`ship.p1`..`ship.p3` in the `starswarm` namespace).
  The row is a `radiogroup` (label `ship.title`); a tile is a `radio` named by the ship and
  `accessibilityState` checked/selected. testIDs `starswarm-ship-p1`..`p3`. The tiles share the
  width equally, names wrap to two lines or shrink, so it fits 320 px and large font scales.
  The selected tile has an accent border (theme tokens).
- Persistence: `game/starswarm/shipChoice.ts`, AsyncStorage key `starswarm.ship`, the
  `lastDifficulty` pattern: never rejects, failures go to Sentry, an unknown stored value is P1.
  The choice is restored on mount; a tap before the read lands wins. A tap applies at once (the
  canvas behind the modal shows it); it is **saved when the run starts** (Start, Play Again, the
  dev panel's New Game), like the difficulty, and only if the player tapped a ship (no tap, no
  write). A restored paused run flies the saved/selected ship;
  the ship is not stored in the pause save.
- Canvases: both take a `ship` prop (default P1) and read it through a ref, so a new pick applies
  from the next published frame. Native passes it to `buildFrame`; the web canvas also builds the
  chosen ship's armour glows (`prebuildShipGlows`) when the images load and when the pick changes.
  Glow slots are `shipId * 9 + gun * 3 + hull`, so no ship draws another's glow.

**Armour outline (hull 1 and 2).** A blue (`#1fb6ff`) glow around the composed ship, thin at hull 1
and bold at hull 2 (`ARMOUR_OUTLINE` in `render/ship.ts`; the same numbers as the generator's
`armour_outline()` simulation). It costs no image bytes.

- Native: the first time a gun and hull combination is drawn, `shipGlowImage` draws its layers
  through a Skia image filter (dilate, tint, blur) onto a small offscreen surface and snapshots
  it. The snapshot is kept in the draw cache (`glows`, keyed by `shipGlowKey`), so a frame draws
  one cached image under the layers and no filter runs per frame. It waits until every layer has
  loaded. A build that fails (no surface, or a Skia call that throws) is cached as "no glow", so
  the ship draws without the outline instead of retrying every frame.
- Web: `render/outlineGlow.ts` builds the same glow once per gun and hull level into an offscreen
  canvas (dilate by drawing the silhouette at 24 offsets, tint with `source-in`, blur with
  `shadowBlur`), then draws it under the layers with one `drawImage`. `ctx.filter` is not used
  because not every browser supports it.

**Code-drawn effects (`render/playerFx.ts`, shared by both renderers).** Shield: a soft cyan-blue
bubble with a brighter rim and a faint hexagon. Plating flash: an armour-blue ring with a pale
core. Lightning: an electric-blue halo with sparks that jump around the ship. Timings are as
before. Colours are in `render/palette.ts` and mirror the generator's palette.

### Enemy sprites (#3593, epic #3590)

The hive is original art from `tools/assets/draw_starswarm_art.py` (design log
[`starswarm-art-design.md`](starswarm-art-design.md)), in `frontend/assets/starswarm/enemy/`.
`render/enemies.ts` decides what each enemy looks like, and both renderers replay its ops (native:
`buildFrame` appends them; web: `drawEnemyOps` replays them on the 2D context), so the platforms
match. The visuals only read existing state (tier, HP, phase, path, the Carrier's armour). No
engine field was added, and sizes, hitboxes, HP and behaviour are unchanged.

| Tier     | Sprites (bottom to top)                                                                                                                         | Code-drawn                          |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Grunt    | `grunt` (G2 Wasp)                                                                                                                               |                                     |
| Elite    | `elite` (E2 Mantis); `elite-attack` (scythes spread) while Diving or Circling; `elite-hurt` at 1 HP (snapped scythe, wins over the attack pose) | At 1 HP, a core flickering 2 frames |
| Guardian | `guardian` (GD1 Scarab); plus `guardian-plate` at 3 HP and below; plus `guardian-cracks` at 2 HP and below; plus `guardian-plate2` at 1 HP      | At 1 HP, smoke from two vents       |
| Carrier  | `carrier` (C1 Queen, hangar bay under the abdomen); plus `carrier-cracks` once its armour is down (exposed and final stand)                     |                                     |

- **Sprite rect.** Each image is the tier's box at 3x plus 12 px of transparent margin, so it is
  drawn into the box grown by `ENEMY_SPRITE_PAD` (4 game px) on every side, centred on the enemy.
  A look whose first sprite has not loaded draws the tier's base sprite; if that has not loaded
  either, one fallback shape per tier (a dart, an arrowhead, an octagon shell, a broad hull) in the
  shell's light violet. Damage layers that have not loaded are skipped.
- **Banking (a lean).** Enemies lean into their sideways motion, capped at 35° (`BANK_MAX_RAD`,
  owner review: turning fully to face the travel was too much motion). `enemyBank` takes the
  direction of travel (the cubic's tangent at `pathT` for SwoopIn, Diving, Returning, Fleeing and
  the Carrier's AttackRun, and the loop's tangent while Circling) and leans by `BANK_MAX_RAD`
  times its sideways share: straight down or up is 0, straight sideways the full 35°. The sprite
  never turns to face up, and the lean is continuous, so it never flips. Formation and Wiggling
  face down. The lean eases in over the first `BANK_EASE_PX` (28 px) from the path's start and out
  over the last 28 px to its end (the end points survive a rock nudge), and over `BANK_EASE_RAD`
  at each end of a loop. The flinch tilt adds on top. Native rotates the image op about its centre
  (`canvas.rotate`), web the same way (`ctx.rotate`).
- **Hit flash** (same timing and radius as before, `hitFlash`): a white-hot core, a ring in the
  crack orange and four sparks, in world space. **Flinch**: the wobble, plus two short rim-light
  ticks either side of the ship that fade with it.
- **Clock.** The flicker and the smoke step with `state.nextDiveTimer`, offset per enemy id, so
  they need no clock of their own and no engine field (accepted in review). That timer counts down
  only in the Playing phase, so the effects freeze while the game is paused and during the
  pre-wave countdown, and jump phase when the dive timer resets after a dive is scheduled. A
  smoke puff's age is read off the countdown in reverse, so puffs grow and fade forward in time.
- The web-only HP pips are gone: the damage looks show HP on both platforms.
- The Carrier's armour ring, telegraphs and beams are unchanged here; #3625 restyles them.

### Projectiles (#3594, epic #3590)

Every shot is one of five original sprites (`frontend/assets/starswarm/shot/`, generated by
`tools/assets/draw_starswarm_art.py`) with its glow baked in. `render/shots.ts` (`shotOps`) picks
it and both renderers replay the ops (native: `buildFrame` appends them; web: `drawEnemyOps`), so
the platforms match. Friendly fire is an elongated cool bolt, danger is warm and round:

| Shot                                            | Sprite             | Art box | Turns along travel |
| ----------------------------------------------- | ------------------ | ------- | ------------------ |
| The player's bolt (L1-L3 patterns unchanged)    | `shotPlayer` cyan  | 5 x 14  | yes (spread pair)  |
| Buddy's bolt (`source: "buddy"`)                | `shotBuddy` mint   | 4 x 10  | yes (its fan)      |
| An enemy shot                                   | `shotEnemy` red    | 7 x 7   | no (round)         |
| Flak at a rock (`flak`, whoever fired it)       | `shotFlak` amber   | 5 x 8   | yes                |
| The Carrier's twin lasers (`source: "carrier"`) | `shotCarrier` pink | 8 x 8   | no (round)         |

- **One op per shot**: an image op of the art box plus `SHOT_PAD` (2 px) on every side, centred
  on the shot, with `rotate = atan2(vx, -vy)` for a bolt or shard that does not fly straight up
  (render-only, from the velocity the engine already stores). Native draws it with a source rect
  cached per sprite in the draw cache, so a shot makes one rect per frame, as the plain rect it
  replaced did. Hitboxes are unchanged: the art box is not the hitbox (a player bolt is drawn at
  its own size, so a charged bolt from an older save keeps its width).
- **`source: "carrier"`** is set on the Carrier's aimed twin lasers (`carrierTwinVolley`; not on
  its flak) and read only by the renderer. `Bullet.source` was already optional in the save shape,
  so the fingerprint does not change and an older build ignores it.
- **Fallback** while a sprite loads: one plain shape in its body colour (`SHOT_*_RGB` in
  `render/palette.ts`): a rect, or a circle for an orb, the same on both platforms.

### Pickups (#3595, epic #3590)

Every pickup is one of six original sprites (`frontend/assets/starswarm/pickup/`, generated by
`tools/assets/draw_starswarm_art.py`, owner pick "C-hex") with a soft glow baked in.
`render/pickups.ts` (`pickupOps`) picks it from the pickup's type and both renderers replay the
ops (native: `buildFrame` appends them after the Buddy ships; web: `drawEnemyOps` at the same
place), so the platforms match:

| Pickup                 | Sprite        | Look                                                  |
| ---------------------- | ------------- | ----------------------------------------------------- |
| Shield                 | `puShield`    | Hex token, silver bevel, blue face, shield crest      |
| Lightning              | `puLightning` | Hex token, yellow face, bolt                          |
| Buddy                  | `puBuddy`     | Hex token, mint face, up-arrow ship                   |
| Smart Bomb             | `puBomb`      | Hex token, orange face, round bomb with a fuse spark  |
| Salvage crate (guns +) | `puSalvage`   | Gold crate, dark band, white up-chevron; pulsing halo |
| Hull plating           | `puHull`      | Steel-blue armour plate, blue rim, white plus; halo   |

- **One op per pickup**: an image op centred on the pickup, `fit: "fill"`, of its draw box plus
  `PICKUP_PAD` (2 px) on every side. The four tokens draw in `PICKUP_TOKEN_SIZE` (30 px, 25% larger
  than their 24 px hitbox, so they read as big as the crate and plate in their halo); the crate and
  plate draw in the pickup's own 24 px box (`POWERUP_W` x `POWERUP_H`). The draw size is render-only:
  collision still uses the 24 px box. The salvage crate and
  hull plate also keep their code-drawn halo and ring under the sprite (two circles, #2847), so
  they cost three ops; the timed power-ups have no halo, as before. Native draws the image with
  the source rect cached per sprite in the draw cache, so a pickup makes one destination rect per
  frame and no paint. Hitboxes and engine state are unchanged (render-only).
- **Rewards, never danger**: the Bomb token is orange like enemy fire, so its silver-rimmed
  hexagon (well over nine times the area of a 7 px enemy orb) carries the difference. The generator's
  tests hold it: every pickup reads at 3:1 or more on `#000010`, the four tokens differ by at least
  30 degrees of hue, every two pickups differ in hue or silhouette, and the Bomb's rim is silver
  where the orb's is saturated red-orange.
- **Fallback** while a sprite loads, the same on both platforms: a power-up is a hexagon (at the
  token's 30 px draw size) in its face colour (`PICKUP_*_RGB` in `render/palette.ts`) with a silver rim; the crate and plate are
  their code-drawn shapes (gold crate, band and chevron; steel-blue plate, blue rim and plus)
  inside the halo.

### Effects and background (#3597)

Explosions, the Smart Bomb flash and the background are drawn in code; there are no explosion
images. The design and colours are in the
[art design log](starswarm-art-design.md#decisions-log).

- **Explosions** (`render/explosions.ts`, `explosionOps`) are shared ops both canvases replay: a
  hot core, a growing fire ring, smoke puffs and debris ticks. An explosion's `kind`
  (`ExplosionKind`, set where it spawns: `enemyExplosion` picks it from the tier) sizes it: `pop`
  for a Grunt (r 14), `burst` for an Elite, a Guardian, the player's ship or Buddy (r 22), `blast`
  for the Carrier (r 40), `rock` for a broken rock (r 20, in rock colours). `kind` is
  render-only: play never reads it, the default `pop` is left off the object, and it is kept out
  of the save fingerprint like `PowerUp.source` (an absent or unknown one draws as a pop). Its age
  is the existing frame clock (`EXPLOSION_FRAMES` x `EXPLOSION_FRAME_MS`, 560 ms), read smoothly
  between frames. Ops per explosion: 4 to 7 for a pop, at most 23 for the Carrier's blast.
- **Smart Bomb flash** (`bombFlashOps`): while `bombFlashTimer` runs (300 ms), a warm tint over
  the screen, a shockwave ring from the ship to the far corner, and a white-hot flash at the ship
  early on; 1 to 4 ops. `effectOps` draws every explosion and then the flash, and both canvases
  draw it at the top of the playfield: native as the last ops of `buildFrame`, web right after its
  rocks. (Before #3597 the web canvas drew the flash under its rocks and explosions.)
- **Background**: the N2 teal-violet nebula (`render/nebula.ts`, a few soft radial gradients) is
  baked once with the background fill: native records it into the backdrop Picture
  (`recordStarfield`), web paints it into an offscreen canvas once per size and blits it each frame.
  It does not scroll. The three star layers are tinted by depth (`Star.rgb`: far pale violet, mid
  pale teal, near cool white). Per-frame cost: none on native (the same Picture draw as before);
  one `drawImage` on web, in place of the old background `fillRect`.

### Native rendering pipeline (epic #2562)

The engine (`engine.ts`, a re-export barrel over the `engine/` package — see
[ARCHITECTURE.md §3.4](../ARCHITECTURE.md#34-star-swarm-engine-layout-2988)) is pure and ticks
on the JS thread in the canvas's RAF loop. Every
drawing decision for the native canvas lives in `render/frame.ts`: `buildFrame(state, { loaded,
width, height })` returns a flat, back-to-front display list of primitive ops (`fill`, `rect`,
`circle`, `image`, `ship`, `poly`, `line`) — plain data, no Skia objects. Colours are packed `0xAARRGGBB`
numbers, and op keys are built only for tests (#2963). Sprite-vs-fallback choices, the
Carrier's armor ring, hit-flash bursts, the Carrier's beams and telegraphs (`render/carrier.ts`,
shared with the web canvas), Lightning's beams (`render/lightningBeam.ts`, #3562, likewise
shared), the invincibility
blink and the #2334 hidden-ship-at-game-over rule are all decided there and unit-tested in
`__tests__/frame.test.ts`. `render/drawFrame.ts` replays the ops and decides nothing (see below).

`render/publish.ts` gates when a frame is published at all (#2563): only when something drawn
changed, so a paused or finished game does not re-render.

The background and starfield are not in the display list (#2963). The star layout is fixed for a
canvas size, so `render/starfieldPictures.ts` records it once — the background and its nebula
(#3597) plus one Picture per depth layer — and `components/starswarm/StarfieldLayers.tsx` draws them under the scene,
sliding each layer by its own offset (`layerOffset`) from a scroll clock the loop writes to a
shared value. Each layer is drawn twice, a canvas-height apart, so stars wrap at the bottom. A
frame where only the stars move is therefore never published.

Since #2565 the display list is drawn on the UI thread. Each published frame, the RAF loop builds
the list and writes it into one Reanimated shared value; a `useDerivedValue` worklet replays it
with `render/drawFrame.ts` into a Skia `Picture` (`createPicture`), and the canvas renders a single
`<Picture>`. So the pipeline is engine → `buildFrame` (JS thread) → shared value → `drawFrame`
(UI thread) → Picture. `drawFrame` decides nothing and is tested against a recording fake of the
Skia API in `__tests__/drawFrame.test.ts`. A throw inside it is reported to Sentry once
(`starswarm.drawFrame`) and never takes down the UI thread. Sprite images reach the worklet as a
stable set that changes only when an image finishes loading.

Since #2566 the HUD and overlays are the only React state the loop touches, and only on change.
`render/hud.ts` derives a small `HudState` (score, wave, difficulty, guns and hull, lives, the
countdown digit and each banner's visibility, the active power-up) from each published frame and
the loop calls `setHud` only when `sameHud` says a field moved, so steady play with nothing
scored re-renders React zero times. The two cues that do move every frame, the mission-complete
fade and the power-up bar, are shared values (`hudCues`) driving `useAnimatedStyle` on the UI
thread (#3598: the bar's ten segments come from `litBarWidth`, a worklet, so a segment going out
is not a React commit either). Gameplay is the Picture; the HUD is on-change React.

The Picture is the only native renderer: phase 5 (#2567) removed the phase-2 declarative path
and its dev switch after the side-by-side device measurement in `PERFORMANCE.md`. The web renderer (secondary platform) still
derives the same rules itself.

The dev panel's _Frame readout_ switch (#2567) shows frame-time average and p95 and the canvas's
React commits per second over the game. See
[`TESTING.md`](../TESTING.md#star-swarm-reading-the-frame-readout-2567) for how to read it and
[`PERFORMANCE.md`](../PERFORMANCE.md#star-swarm-native-renderer-2567) for the measured numbers.

## Backend

- Module: `backend/starswarm/module.py`, registered in `backend/games/registry.py` (#2623)
- Metadata model: `StarSwarmMetadata` in `backend/starswarm/models.py` — `difficulty_tier` only (extra keys forbidden)
- Result model: `StarSwarmResult` — `outcome`, `wave_reached`, `difficulty_tier`, `score_breakdown` (`StarSwarmScoreBreakdown`, #2837), all optional; unknown keys are ignored. A `score_breakdown` that doesn't validate (over 64 waves or 48 sources a wave, a source over 32 characters, a non-integer) is dropped to `null` and the run still completes and ranks
- Tiers: only a `difficulty_tier` in `DIFFICULTY_TIERS` (`backend/starswarm/models.py`) has a board — `Ensign`, `LieutenantJG`, `Lieutenant`, `LieutenantCommander`, `Commander`, `Captain`, `RearAdmiral`, `ViceAdmiral`, `Admiral`, `FleetAdmiral`, the client's `DIFFICULTY_TIERS` (`frontend/src/game/starswarm/engine/tuning.ts`). Creation and completion accept any other string up to 32 characters (`captain`, a forged tier) and store it, so the run is never dead-lettered; that row never ranks, and naming it or requesting its board is a 400. `tests/test_starswarm_module.py` parses the client list and fails if the two drift, so **a tier added to the app must be added to the backend in the same release**, or its runs stay off the leaderboard. A missing or `null` tier is allowed
- Board: `final_score` desc, one board per `difficulty_tier` (`GET /games/leaderboard/starswarm?difficulty_tier=Captain`), no cap. A row with no tier counts as `LieutenantJG` (`DEFAULT_DIFFICULTY_TIER`), and a request without `difficulty_tier` is the `LieutenantJG` board; an unknown tier is a 400. `has_winner = False`
- Stats: default pass-through `stats_shape` (inherited from `GameModuleBase`, `default_stats_shape`)
- Endpoints: none of its own — the generic `/games` routes. The legacy `POST /starswarm/score` (unused since #2626) and `GET /starswarm/leaderboard` (unused since #2633, when the Ranks tab moved to the shared `LeaderboardScreen`; the tab itself was retired in #2634) were removed in #2644
- Scoring: each run's session row (`useGameSync("starswarm")`) completes with its `final_score` and is the leaderboard entry on its tier's board (#2626); see [Scoring](#scoring)

## Accessibility

Starswarm uses a Skia canvas for all rendering. Accessible text overlays for score and game state are required. See [`docs/ACCESSIBILITY.md §4`](../ACCESSIBILITY.md#4-screen-readers). Sound is never the only cue: the rout, a boss wave, a banked power-up, a lost Buddy and ladder changes are also spoken or drawn, and the loops (Sound, above) stop with mute.

## Entitlement

Star Swarm is a **premium/hidden** game in the v1.0 store build. Development/internal/pre-launch
builds can expose it under shared visibility/entitlement rules.

Server premium authorization is based on the current session's entitlement database state; the
cached JWT is the client's navigation/offline cache. See
[ARCHITECTURE.md §10](../ARCHITECTURE.md#10-premium-entitlements) and
[SECURITY.md](../../SECURITY.md).

## Current Refinement Work

The broad game contract is documented above, including all of the #2776 epic. Buddy's tuning
numbers (`BUDDY_HP`, `BUDDY_TARGETING`, `BUDDY_NOTICE`) are starting values; set them from
survival-time data (`runStats.buddyLost` against `buddyLaunched`, and `buddyShotsDrawn`) and the
[balance simulation](#balance-simulation-2880) (#2880).

Other active bugs/tuning work belongs in GitHub rather than a duplicated Known Issues list.

## wave_completed event (backend)

Star Swarm sends one `wave_completed` gameplay event per wave, all queued when the run ends (epic
#3244; event type seeded by migration `0034`; client side:
[Sending wave_completed](#sending-wave_completed-3251)). The backend validates it through the module's `validate_event` hook
(`backend/starswarm/models.py`, `StarSwarmWaveStats`); a sample payload is
`backend/tests/fixtures/starswarm_wave_stats_v2.json`, and the registry vocabulary both sides are
checked against is `backend/tests/fixtures/starswarm_wave_stats_v2_registries.json` (#3252, see
[Adding content](#adding-content)).

- **Schema version.** `v` must be `2`. A breaking change to the shape bumps `v` and the backend
  must learn the new version in the same release; an unknown `v` is dropped. Version history:
  `1` (#3244/#3250) the original shape; `2` (#3535) added `damage.deathPhase` (optional, one of
  `combat` / `pickupWait` / `extraction`; an unknown value drops the event). The app was not live
  on v1, so only v2 is accepted; the fixtures are `starswarm_wave_stats_v2*.json`.
- **Sparse wire form.** Zero counters are omitted; a missing key means 0. The stored `data` is the
  wire form as sent (nothing is densified).
- **Unknown keys.** Inside a keyed table (a new power-up type, say) they are kept and logged.
  Unknown top-level or section keys are dropped.
- **Size cap.** 4096 bytes of compact JSON (`json.dumps(data, separators=(",", ":"))`).
- **Drop.** An oversize payload or a schema violation (wrong type, negative or oversized counter,
  missing `v`/`wave`/required section, `wave` < 1, bad `outcome`, unknown `damage.deathCause` or
  `damage.deathPhase`) drops that event only. It is
  logged per event (field paths and error types, never values); Sentry gets at most one report per
  reason (`invalid` / `oversize`) per hour per process, so a build still sending v1 cannot flood it.
  The rest of the batch is stored and the response is 2xx, so the client's queue drains.
- **Flag.** An inconsistent but well-formed event is kept with a top-level `_flags` list:
  `score_mismatch` (`score.total` != sum of `score.pts`) or `powerup_collected_exceeds_spawned`.
  A client-sent `_flags` is discarded. Readers that ignore unknown keys are unaffected.

## wave_timeline event (backend)

The critical-event timeline (epic #3390, design in [starswarm-diagnostics.md](starswarm-diagnostics.md))
is sent as one `wave_timeline` event per kept wave close, after the run's `wave_completed` events.
Event type seeded by migration `0046_starswarm_wave_timeline`. The module's `validate_event` routes it to
`validate_wave_timeline` (`backend/starswarm/timeline.py`). The contract fixture, read by the backend
and (from #3392) by the app, is `backend/tests/fixtures/starswarm_wave_timeline_v1.json`: the code
table, index lists, limits, the three worked examples, a worst case and one `invalid` case per check.

**Deploy order: backend before app.** `append_events` answers `400 unknown_event_type` for a type that is
not seeded, and the app's queue then holds the batch. So the release that carries
`0046_starswarm_wave_timeline` must be live before any app build that sends `wave_timeline`. Older apps
never send it and are unaffected: `wave_completed`, `game_ended` and the leaderboard are untouched, and the
migration is additive (its downgrade deletes only `wave_timeline` rows).

- **Schema.** `v` 1, `ev` 1..65535 (stored, not interpreted), `wave` 1..65535, `outcome` `cleared` or `died`,
  `dev` bool, `ovf` three ints in 0..65535, `e` 1..32 entries `[t, code, ...params]` of plain ints
  (a bool or float is refused). Known codes have a fixed arity and parameter ranges; `t` is 0..65535 and
  non-decreasing; there is exactly one terminal entry (code 8 for `cleared`, 9 for `died`), and it is last.
- **Size cap.** 1,024 bytes of compact JSON per event.
- **Drop** (that event only; the batch is 2xx and the other rows are stored): oversize, any schema
  violation, a known code with the wrong arity or range, `t` decreasing, more than 32 entries, a missing,
  repeated, non-final or mismatched terminal entry. Logged per event. Sent to Sentry **at most once an hour
  per reason** (`oversize`, `invalid`), with a field path (`outcome`, `e.2.3`) and the reason, never values.
- **Keep and flag** (a top-level `_flags` list): `unknown_code` (a code this build does not know, 2 to 6
  ints in 0..65535, so an app ahead of the backend loses nothing), `quota` (more than 8 power-up or 8
  transition entries, or 31 ordinary entries without a lethal `LIFE_LOST`), `duplicate_entry` (two
  identical consecutive entries). A client-sent `_flags` and unknown top-level keys are not stored.
- **Storage.** An ordinary replay row. The server enforces `replay_enabled` and the
  `REPLAY_RECORDING_ENABLED` kill switch; `replay_sample_rate` is applied on the client (from
  `/games/catalog`), as for every replay type. No new switch. Counted in `STARSWARM_CAP` (264 events / 149,500 B), pruned after
  `REPLAY_RETENTION_DAYS` (30). It is **not** on the retention keep-list, so `wave_completed` stays.
- **A refused timeline ends the stored replay at its index**, like any refused replay row. The app
  sends every `wave_completed` first, so only later timelines are lost.
- **Reading a run back (#3395).** `cd backend && python scripts/replay_game.py <game_id>` prints each
  wave's `wave_completed` summary, its decoded timeline and the reconciliation between them (a sampled
  diagnostic, not a frame-by-frame or projectile replay). See
  [Reader and reconciliation](starswarm-diagnostics.md#reader-and-reconciliation-3395).

## Daily Challenge (#3996)

Premium players get Star Swarm goals through the personal pick ([DAILY-CHALLENGE.md §2a](../DAILY-CHALLENGE.md#2a-personal-goals-per-game-3993)); a free install never does. The game has no win, so: **finish a run** (`completed`, the cold-start goal; the run ended, an abandon does not count), **reach wave _T_** (`wave_reached_at_least`, from `wave_reached`; floor 3) and **score _T_+** (`final_score_at_least`; floor 1,000, rounded to 250). The wave and score targets use the stretched median of the last 10 runs **on the install's usual `difficulty_tier`** (the most common one, the newest on a tie; a run with none counts as `LieutenantJG`), capped at the best of those runs, and need 3 runs there. The goal itself is not tier-bound: no existing goal kind asks for a tier, so a run on an easier tier can meet it. A run with `dev_affected` never counts, for a goal, a target or the streak. The app sends `outcome: "completed"`, so `StarSwarmResult` writes `is_complete` from the completion's outcome (`backend/games/result_flags.py`).
