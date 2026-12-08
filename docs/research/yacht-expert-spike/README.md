# Spike #4126: can a win-aware Yacht Expert fit the size budget?

Date: 2026-12-08. Base: `origin/dev` adfd051. The spike scripts are in `spike4126/`, uncommitted. Run them with `cd frontend && npx tsx ../spike4126/<script>.ts`.

## Method

- **P(win) model.** At a late decision the computer scores option `o`, giving successor key `k'` and points `δ`. Then P(win) = P(myTotal + δ + X(k') > oppTotal + Y(kOpp)), ties count half. X and Y are the future points under EV-optimal play from each scorecard. They are independent, which matches the study's rollouts.
- **Within the turn.** The micro-DP (`computeArr0` / `computeHoldLayer`) runs on P(win) values instead of points, so holds also maximise P(win). EV breaks ties at a weight of 1e-6 per point.
- **Before the late rounds.** Rounds 1–8 play Hard at T = 0. Solo has no opponent.
- **"exact" model.** Exact pmfs of X and Y, from a DP over turn outcomes under the oracle's EV-optimal policy.
- **Checking the exact pmfs.** On 475 late options from 20 Hard-vs-Hard games, 300 rollouts each, the exact P(win) differs from the rollouts by 0.011 on average. That is inside the Monte-Carlo noise (SE ≤ 0.029), so exact = rollouts.
- **Sims.** Paired 4-game blocks, the same layout as `tooling/yacht/harness.ts`, seed 4126. Results are the win rate with a block-level 95% CI.
- **Two opponents.** "EV-opt" is Hard at T = 0, which isolates the win-awareness. "Hard" is the shipped Hard, T = 0.5, which is the AC's metric.
- **Bytes.** Base64 length of a zlib'd Uint16 stream, coded as delta + zigzag + byte planes like `tableCodec.ts`. Unreachable keys are filled with the previous value. One byte of base64 is one byte of bundle JS.

Late-state counts (solver enumeration):

| Open boxes r | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| States | 781 | 6,894 | 28,102 | 69,449 | 115,476 |
| Total so far (≤ r) | 781 | 7,675 | 35,777 | 105,226 | 220,702 |

Win-aware play from round 9 needs states with r ≤ 5 (the opponent can have 5 open). Starting at round 10 needs r ≤ 4.

## Options

| Option | JS bytes added | Decision cost | P(win) accuracy vs exact | Gain vs EV-opt (win-awareness only) | Expert vs Hard |
|---|---|---|---|---|---|
| Exact distributions, all late states (upper bound) | r ≤ 2: 41 KB; r ≤ 3: 386 KB (1-pt bins, 8-bit CDF, deduped); r ≤ 4/5: several MB | n/a (size) | exact | **+1.20 pp [0.31, 2.09]** (4,000 games) | +3.83 pp [1.60, 6.05] (2,000) |
| (a) bucketed distributions, late states only | r ≤ 3 is already ~386 KB at 1-pt bins; 5-pt bins cannot bring r ≤ 4–5 under 200 KB | n/a | ≈ exact | ≤ exact | — |
| (b) normal approximation: EV table mean + sd table, r ≤ 5 | 127 KB (sd to 0.1 pt), 101 KB (0.25 pt) | ≈ Hard | mean abs error 2.9 pp, max 42 pp; same pick as exact 83% | +0.78 pp [−0.22, 1.77] (2,000) | +2.70 pp [0.48, 4.92] (2,000) |
| (c) lazy on-device exact DP | 0 | 3.6–5 ms per state here; a round-9 position needs 100–550 states, so **0.4–2.7 s here, ~2–27 s on a low-end Android (×5–10)**, a burst at round 9 | exact | +1.20 pp | — |
| (d) small on-device DP over the opponent's distribution | needs the same per-state distribution data as (a)/(b) for the opponent's key; folded into (e) | — | — | — | — |
| **(e) hybrid: exact pmfs for r ≤ 2 + sd table r ≤ 5** | **~168 KB** (pmfs 41 KB + sd 127 KB) + ~5 KB code | **≤ Hard's worst turn** (below) | mean abs error 1.9 pp, max 18 pp; same pick as exact 91.5% | **+0.89 pp [0.09, 1.68]** (4,000) | **+2.88 pp [0.68, 5.07]** (2,000) |
| (e′) hybrid, from round 10, sd r ≤ 4 | ~101 KB (41 + 60) + code | ≤ Hard | as (e) | +0.90 pp [−0.02, 1.82] (2,000) | not run |
| Reference: Hard at T = 0, no win-awareness | 0 | = Hard | — | 0 | **+2.55 pp [0.34, 4.76]** (2,000) |

Decision cost, measured here, ms per whole turn (all holds + category), mean / p95, tables warm, on a shared 4-core box:

- Hard: rounds 1–8 run 1.3–2.4 / ≤ 3.4; rounds 9–13 run 1.0–1.6 / ≤ 2.1; max 3.8.
- Expert (e): rounds 9–13 run 1.6–2.1 / ≤ 2.5; max 3.6.

So an Expert late turn costs about 1.4× a Hard late turn but no more than Hard's worst (early-game) turn. A low-end Android at ×5–10 would take about 10–25 ms per turn. That is an estimate; a real device measurement is owner QA. One-time decode of the two extra tables: ~168 KB of base64, about a quarter of the EV table's 614 KB decode.

Bundle: the store JS was 5,988,076 B (PERFORMANCE.md, 2026-11-22). Adding ~173 KB gives ~6.16 MB. That stays under the 6.0 MiB (6,291,456 B) warning and well under the 8 MiB limit.

## Findings

1. **Only the hybrid fits.** (e) is ~173 KB with code, under the 200 KB "new game JS delta" budget. No exact-distribution table covering r ≥ 3 fits. On-device exact DP (c) fails the cost rule.
2. **The AC metric (Expert vs Hard ≥ +1.5 pp) is met by T = 0 alone.** Hard at T = 0, with no win-awareness and no new bytes, already beats Hard by +2.55 pp. Every Expert variant clears +1.5 pp on the point estimate. The 2,000-game CI lower bounds (0.3–0.7 pp) sit below 1.5 pp, so a gate band of "≥ +1.5 pp" at 2,000 games would often be inconclusive.
3. **Win-awareness itself is worth less than the study suggested.** Exact P(win) play gains +1.2 pp over EV-optimal play (study's first-order estimate: +1.8 pp). The shippable hybrid keeps about three quarters of that (+0.9 pp). The ~168 KB buys roughly +0.9 pp on top of a free +2.5 pp.
4. **The backend needs a change.** `backend/yacht/models.py:19` has `AiDifficulty = Literal["easy", "medium", "hard"]`. `POST /games` metadata `{"mode": "vs", "difficulty": "expert"}` is rejected until "expert" is added there. No Alembic migration is needed: metadata is JSON, and Yacht has one shared board, not partitioned by difficulty (`backend/yacht/module.py`). The backend must deploy before an app build sends "expert". "Leaderboard partition like Easy/Medium/Hard" therefore means nothing new: there is no difficulty partition today.

## Decision

Phase A passes on size: option (e) is ~173 KB ≤ 200 KB, its cost ≤ Hard's worst turn, and Expert vs Hard is +2.9 pp. **Phase B was not started.** The brief says to stop and report before any backend change, and one is required (finding 4). The owner should also decide whether the +1.5 pp AC should measure win-awareness (Expert vs Hard at T = 0, where the hybrid gives ~+0.9 pp and fails +1.5 pp), or Expert vs shipped Hard (passes, mostly from T = 0).
