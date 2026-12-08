# Performance Testing

Performance tests measure API response times and frontend Core Web Vitals. They are **non-blocking** — they never gate PRs or deploys, but run nightly and on-demand to catch regressions.

## Tools

| Layer    | Tool                                                           | Config                       |
| -------- | -------------------------------------------------------------- | ---------------------------- |
| Backend  | [Locust](https://locust.io) 2.32.4                             | `backend/perf/locustfile.py` |
| Frontend | [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci) | `frontend/lighthouserc.json` |

---

## Running Locally

### Backend (Locust)

Requires the backend to be running first:

```bash
cd backend
python -m pip install -r requirements-dev.txt
python -m uvicorn main:app --reload   # keep this running
```

In a second terminal:

```bash
cd backend

# Game flow — one Yacht game through /games, sequential
locust -f perf/locustfile.py \
  --headless --users 1 --spawn-rate 1 --run-time 60s \
  --host http://localhost:8000 --csv perf-gameflow \
  YachtGameUser

# Leaderboard — 10 concurrent users
locust -f perf/locustfile.py \
  --headless --users 10 --spawn-rate 2 --run-time 60s \
  --host http://localhost:8000 --csv perf-leaderboard \
  LeaderboardUser

# Read-only (catalog, stats, history) — 20 users
locust -f perf/locustfile.py \
  --headless --users 20 --spawn-rate 5 --run-time 60s \
  --host http://localhost:8000 --csv perf-readonly \
  ReadOnlyUser
```

Check results against thresholds:

```bash
cd backend
python perf/check_thresholds.py --csv perf-gameflow
python perf/check_thresholds.py --csv perf-leaderboard
python perf/check_thresholds.py --csv perf-readonly
```

Locust also has a browser UI. Omit `--headless` to open it at http://localhost:8089.

### Frontend (Lighthouse CI)

```bash
cd frontend
npm install
EXPO_PUBLIC_API_URL=https://dev-games-api.buffingchi.com npx expo export --platform web
npx @lhci/cli@0.14.0 autorun --config=lighthouserc.json
```

Results are saved to `frontend/.lighthouseci/`. Open any `.html` file in a browser to view the full Lighthouse report.

---

## SLOs (Service Level Objectives)

Defined in `backend/perf/thresholds.json`. These are calibrated for the Render free-tier deployment, measured after the warm-up step.

| Scenario               | Users | p95 target | Error rate |
| ---------------------- | ----- | ---------- | ---------- |
| Game flow (sequential) | 1     | < 500 ms   | 0%         |
| Leaderboard concurrent | 10    | < 300 ms   | < 1%       |
| Read-only polling      | 20    | < 200 ms   | 0%         |
| Replay ingestion       | 20    | < 600 ms   | 0%         |

**Frontend thresholds** (in `frontend/lighthouserc.json`):

| Metric              | Warn threshold | Fail threshold                       |
| ------------------- | -------------- | ------------------------------------ |
| Performance score   | < 0.75         | — (warn only)                        |
| Accessibility score | < 0.90         | **< 0.90 (hard fail — WCAG 2.2 AA)** |
| LCP                 | > 4000 ms      | — (warn only)                        |
| CLS                 | > 0.25         | — (warn only)                        |
| TBT                 | > 600 ms       | — (warn only)                        |

To update thresholds, edit `backend/perf/thresholds.json` or `frontend/lighthouserc.json`.

---

## CI Workflow

The `perf.yml` workflow runs:

- **Nightly**, from `nightly.yml` (08:00 UTC; #4054, #4059: `perf.yml` has no schedule of its own), against the deployed dev backend
- **On demand** via GitHub Actions → "Run workflow" (configurable URL, users, duration)
- **From another workflow** via `workflow_call` (`nightly.yml` is the caller)

To trigger manually:

1. Go to Actions → "Performance Tests" → "Run workflow"
2. Set the target URL (default: the dev backend, `https://dev-games-api.buffingchi.com`), users, and duration

Artifacts (Locust CSVs and Lighthouse HTML reports) are retained for 30 days.

The replay load test (below) runs only from "Run workflow" with **run_replay** ticked. It is not on the nightly schedule: it writes games and events to the target database.

### Replay load test

Backend load test for replay ingestion (`POST /games/{id}/events`), part of the replay epic (#3273, #3400).

**What it sends.** `ReplayIngestUser` (`backend/perf/scenarios/replay_ingest.py`) plays one finished game at a time: `POST /games`, the game's events in batches of 10, `PATCH /games/{id}/complete`. The game type is drawn from a mix (Yacht, Solitaire, Blackjack, Sudoku, Star Swarm, Daily Word). The events are the backend's golden fixtures (`backend/tests/fixtures/`, built by `perf/scenarios/replay_payloads.py`), so they are shapes the per-game validators accept, and each game stays inside its cap in `games/replay_caps.py`. Each game uses a fresh `X-Session-ID`. All users share one IP, so a game is paced to a minimum cycle from the user count (`scenarios/pacing.py`) to use at most 60% of the per-IP limits (events 300/minute; create and complete 100/minute). That puts the ceiling at about 180 event requests a minute for any user count: the run checks latency and correctness, it does not try to saturate the database.

**How to run it** (local server running as in the Backend section; set `ENTITLEMENT_DEV_OVERRIDE=true` on the server so the premium games can be created):

```bash
cd backend
locust -f perf/locustfile.py \
  --headless --users 20 --spawn-rate 2 --run-time 60s \
  --host http://localhost:8000 --csv perf-replay \
  ReplayIngestUser
python perf/check_thresholds.py --csv perf-replay   # exit 1 on a breach

# The rate-limit half, alone (one round takes about 65 s):
locust -f perf/locustfile.py \
  --headless --users 1 --spawn-rate 1 --run-time 45s \
  --host http://localhost:8000 ReplayRateLimitUser
```

**What it checks.**

- p95 latency and error rate for the three replay routes against `replay_ingest` in `thresholds.json`. A request is an error if it is not a 2xx, or if an in-cap batch comes back with `accepted != len(batch)`, any `dropped` or any `rejected`: a drop or cut that appears only under load fails the run.
- Caps: about one game in ten is a Daily Word game with 4 guesses more than its cap (4 events); the server must answer 200, store the lifecycle rows and 4 guesses, and drop the other 4.
- Rate limit: `ReplayRateLimitUser` sends 70 batches on one session. The first 60 (`GAMES_EVENTS_SESSION_RATE_LIMIT`) must be 200 and the last 10 must be 429 with `Retry-After`. Those requests are named `(rate test)`, which `check_thresholds.py` skips, so the expected 429s are not counted as errors.

The same payloads, caps and the 60/minute limit are also checked by `backend/tests/test_replay_load.py` in the normal pytest suite (no server, no Locust), so CI catches a payload the server no longer accepts or a cap or limit that stopped holding.

**Thresholds.** `replay_ingest` in `backend/perf/thresholds.json`, with the values measured when they were set beside them (`measured`). Raising a threshold is an edit to that file and shows in the diff; do not loosen one to make a run pass without saying why in the PR.

---

## Known Limitations

### Game flow is the sync path, not gameplay

Yacht runs on the device; the server only records games. `YachtGameUser` replays what the app's `SyncWorker` sends for one solo game (`POST /games`, 13 `POST /games/{id}/events` batches, `PATCH /games/{id}/complete`, `GET /games/{id}/rank`), with a fresh `X-Session-ID` per game so it stays under the per-session write limits (10/minute for create and complete). A fresh session does not escape the per-IP limits (#3300), and every Locust user on a runner shares the runner's one IP, so the per-IP rate is the sum over all users. Each scenario therefore derives its pacing from the live user count (`backend/perf/scenarios/pacing.py`), aiming at no more than 60% of each per-IP limit at its ceiling. `YachtGameUser` pads each game to a minimum cycle of 4.3 s × users: any user count gives at most 13.8 games/minute, i.e. 180 events/minute against the 300/minute IP limit and 14 creates and completes against 100/minute (unpaced, one user could send 390 events/minute). `ReadOnlyUser` (50% `/stats/me`, 45% `/games/me`, 5% catalog) waits 3.3-4.4 s at 20 users, at most 360 requests/minute: 180/300 on `/stats/me`, 162/300 on `/games/me`, 18/60 on the catalog. `LeaderboardUser` waits 3.3-4.4 s at 10 users: 180/300 on the leaderboard route. The old server-side `/yacht/*` routes it used to drive were removed in #2630. Every request is session-scoped, so it can run with more than one user.

### Render free-tier cold starts

The free tier shuts down after ~15 minutes of inactivity. Cold starts add 20–45 seconds to the first request. The CI workflow includes a warm-up step (up to 5 curl retries × 15s) before timing begins. First-request latency is not representative of steady-state performance.

### Cascade physics runtime performance

Lighthouse measures initial load quality (LCP, CLS, TBT) on the static export. It does **not** measure frame rate or physics jank during gameplay. Runtime performance of the planck.js physics engine (#3697; Matter.js before) requires a Playwright trace or browser DevTools recording — not covered by this setup. On native, Cascade's frame time and React commits are read from its dev panel ([Cascade renderer (#2960)](#cascade-renderer-2960)), and its step cost from the dev panel's step bench ([Cascade physics step cost (#3697)](#cascade-physics-step-cost-3697)).

---

## Reusable Pattern

This performance testing setup is designed to be extracted to `wcmchenry3-stack/.github` as shared callable workflows:

- `called-perf-backend.yml` — parametric Locust runner
- `called-perf-frontend.yml` — parametric Lighthouse CI runner

Other projects in the stack adopt the pattern by adding a `perf.yml` that calls these shared workflows with project-specific inputs (target URL, locustfile path, dist dir). See the shared repo for details.

---

## Store Size: Current Budgets and Measurements

> **Epic #2828** (children #2829–#2834) | Measured: 2026-10-10 | Branch `feat/perf-size-epic-2828` on `dev` a19aadc5, before merge | Android JS and packaged assets only. Native libraries, Hermes bytecode, AAB and IPA sizes are **not measured yet** (see [Native and Store Artifact Sizes](#native-and-store-artifact-sizes-not-yet-measured)).

Everything in this section is current. The April 2026 sections further down are kept as history and say so. Numbers here always name a date, a config and a denominator.

### Configs and denominators

| Name          | How it is built                                                                                                             | What it contains                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **Store**     | `EXPO_PUBLIC_API_URL=https://games-api.buffingchi.com`, `EXPO_PUBLIC_TEST_HOOKS=0`, `expo export:embed --dev false`         | The 7 v1 games. Hidden premium games are stubbed out (#2830).                     |
| **All games** | `EXPO_PUBLIC_API_URL=https://dev-games-api.buffingchi.com` (pre-launch API), same command; e2e (`TEST_HOOKS=1`) is the same | All 12 games. This is what the premium store build will look like once un-hidden. |

- **JS** = bytes of `index.android.bundle` as Metro writes it: minified JavaScript, **before** Hermes compiles it to bytecode.
- **Packaged assets** = bytes of every file under `--assets-dest`. Gradle and Xcode copy these into the APK/IPA, before APK/AAB compression.
- MiB = 1,048,576 bytes. KB in bucket tables = 1,024 bytes.

### Enforced budgets

The source of truth is the `android-bundle-check` job in `.github/workflows/ci.yml` (flags to `frontend/scripts/size-report.mjs`) and `frontend/package.json`.

| Budget                         | Value                              | Measured on                                       | Enforced by                                                      | Effect                                                |
| ------------------------------ | ---------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------- |
| JS hard limit                  | 8,388,608 B (8 MiB)                | Store bundle, `dist/index.android.bundle`         | `--max-js 8388608` in step "Size budgets"                        | CI fails                                              |
| JS warn threshold              | 6,291,456 B (6.0 MiB)              | Store bundle                                      | `--warn-js 6291456`                                              | `::warning`, CI passes                                |
| Packaged assets hard limit     | 4,194,304 B (4 MiB)                | Store `dist/assets`                               | `--max-assets 4194304`                                           | CI fails                                              |
| Packaged assets warn threshold | 3,932,160 B (3.75 MiB)             | Store `dist/assets`                               | `--warn-assets 3932160`                                          | `::warning`, CI passes                                |
| Hidden-premium asset guard     | 0 files (lobby tiles too, #4011)   | Store `dist/assets`                               | `--forbid-hidden-assets`                                         | CI fails                                              |
| All-games JS ceiling           | 8,912,896 B (8.5 MiB), temporary   | All-games bundle, `dist/all/index.android.bundle` | Step "All-games JS ceiling (pre-launch config)"                  | CI fails                                              |
| `bundlesize`                   | `"8 mB"` (= 8 MiB), no compression | `dist/index.android.bundle` (store)               | `npx bundlesize`, `"bundlesize"` in `frontend/package.json`      | Informational: the step has `continue-on-error: true` |
| Hidden-locale guard            | 0 strings                          | Store bundle JS                                   | `--forbid-hidden-locales`                                        | CI fails                                              |
| PR comment baseline            | 5,818,990 B                        | Store bundle                                      | `BASELINE_BYTES` in the PR-comment step                          | Delta shown, no gate                                  |
| Release APK size report        | none                               | `android-release-smoke` universal arm64 APK       | Step "APK size report (non-blocking)"                            | Step summary only                                     |
| New game JS delta              | ≤ 200 KB                           | Reviewer check                                    | [`GAME-CONTRACT.md` — Size Budget](GAME-CONTRACT.md#size-budget) | Review                                                |

Why 8 MiB stays the JS limit (decided in #2829): the store bundle was 6.24 MiB then (5.55 MiB since #3150), but the premium release un-hides the games and becomes the 7.11 MiB all-games bundle. 8 MiB leaves about 0.89 MiB (12%) of growth over that ceiling. Lowering the limit now would only fail the premium launch. Drift on today's store bundle is caught by the 6.0 MiB warning (about 8% over 5.55 MiB; it was 6.75 MiB before #3150). The all-games ceiling is checked now, not at launch. The assets limit (4 MiB, about 23% over the 3.25 MiB store payload) will fail by design when games are un-hidden: that needs a deliberate re-budget, not a quiet increase.

The all-games ceiling is 8.5 MiB for now (#4141, 2026-12-08, owner decision). Yacht Expert's win-chance tables (#4126, about 175 KB of JS) put the all-games bundle at 8,745,729 B, 94,977 B over the previous 8.25 MiB. That limit was itself raised from 8 MiB in #3791 (2026-11-13), when the Bottle Sort sound set's 23 asset-registry entries (about 10 KB of JS) put dev's 8,379,013 B bundle 711 B over. The store-config limit is unchanged. [#3820](https://github.com/wcmchenry3-stack/BC-Arcade/issues/3820) cuts the all-games JS and lowers the ceiling back to 8 MiB.

### Packaged-asset budget rule (#3631)

> Proposed 2026-11-13 from the measurement in [asset-budget-plan.md](research/asset-budget-plan.md). The numbers below are the rule for new sound and art PRs; they take effect when the owner accepts the plan.

Store-config packaged assets were 3,699,614 B (3.53 MiB, 127 files) on 2026-11-13: 75% fonts, 24% sounds, 1% images. The 4.0 MiB hard limit leaves 0.47 MiB. Every PR that adds or changes a file under `frontend/assets/` that a **store-visible** game or shared UI reaches must follow this. Files only hidden premium games use are outside the totals until the premium launch re-budget, but still obey the per-file limits.

| Budget                         | Value                                                       |
| ------------------------------ | ----------------------------------------------------------- |
| New SFX file                   | at most 30 KB (loops and stingers at most 40 KB)            |
| New sound set for one game     | at most 100 KB total, 3 variants per cue at most            |
| New raster image               | at most 100 KB, WebP unless it needs alpha steps WebP lacks |
| New font file or icon font     | none without owner approval                                 |
| Store `dist/assets` warn line  | 3,932,160 B (3.75 MiB)                                      |
| Store `dist/assets` hard limit | 4,194,304 B (4 MiB), unchanged                              |

- The [ASSETS.md](ASSETS.md#size-budgets) budgets (SFX 50 KB, game image 500 KB, and so on) still apply; the per-file numbers above are stricter for store-visible files.
- The PR description states the packaged-assets delta in bytes (before and after, from the `android-bundle-check` comment or `node frontend/scripts/size-report.mjs`) and which of the numbers above it spends.
- A PR that takes the store total past the warn line, or that needs more than the budget for its set, stops for an owner decision recorded on the issue; it does not raise a limit by itself.
- Import fonts and icon sets by subpath (`@expo-google-fonts/manrope/400Regular`), never from the package barrel: the barrel makes Metro package every weight.
- Icons come from `src/components/icons/MaterialIcons` and `MaterialCommunityIcons` (subset fonts, #3843), never from `@expo/vector-icons/<Family>`, which would package the full font (357 KB or 1.31 MB) and inline its glyph map in the JS. A new icon is a name in `src/components/icons/iconNames.ts` plus a regenerated subset (`python tools/assets/subset_icon_fonts.py`); it adds a few hundred bytes. `src/__tests__/iconSubset.test.ts` enforces this.
- Warn line wiring: the "Size budgets" step in `ci.yml` passes `--warn-assets 3932160`, so crossing 3.75 MiB prints a non-blocking `::warning::` and sets `status=warn`; the "Bundle size report" PR comment then shows a warning line and lists "3.75 MiB warn" next to the assets row (#3844). Current store assets are 1,397,878 B (1.33 MiB, 120 files) since the icon-font subset (#3843), well under the line.

CI builds the store bundle with the env set explicitly. A gitignored `frontend/.env` on a dev machine points at the pre-launch API and would otherwise make a bundle with all 12 games, because Expo loads `.env` before Metro runs.

### Reproducing the numbers

```bash
cd frontend
mkdir -p dist
ENTRY_FILE=$(node -e "require('expo/scripts/resolveAppEntry')" . android absolute | tail -n 1)
EXPO_PUBLIC_API_URL=https://games-api.buffingchi.com EXPO_PUBLIC_TEST_HOOKS=0 \
  npx expo export:embed --platform android --dev false --entry-file "$ENTRY_FILE" \
    --bundle-output dist/index.android.bundle --assets-dest dist/assets
npm run size-report        # JS + packaged-asset buckets + checked-in source contributors
npm run test:size-report   # unit tests for the script (node:test)
```

For the all-games numbers use `EXPO_PUBLIC_API_URL=https://dev-games-api.buffingchi.com` and a different output dir. Always pass the env explicitly; `npm run size-report` only reads `dist/`.

### Measurements (2026-10-10)

| Config                                                       | JS (minified, pre-Hermes)  | Packaged assets             | Files |
| ------------------------------------------------------------ | -------------------------- | --------------------------- | ----: |
| Before the epic (`dev` a19aadc5, store)                      | 7,651,589 B (7.30 MiB)     | about 38 MB                 |   206 |
| After #2830 (hidden screens stubbed)                         | 6,736,164 B (6.42 MiB)     | about 3.5 MB                |    53 |
| After #2830 + #2832, store                                   | 6,544,825 B (6.24 MiB)     | 3,403,575 B (3.25 MiB)      |    52 |
| **After #3150, store (current): non-launch locales stubbed** | **5,818,990 B (5.55 MiB)** | **3,403,575 B (3.25 MiB)**  |    52 |
| **After #2830 + #2832, all games (premium ceiling)**         | **7,460,309 B (7.11 MiB)** | **28,744,159 B (27.4 MiB)** |   205 |
| Before #3843, store (2026-11-14, `dev` bd363d7e)             | 6,190,131 B (5.90 MiB)     | 3,054,980 B (2.91 MiB)      |   120 |
| **After #3843, store: icon fonts subset**                    | **5,960,039 B (5.68 MiB)** | **1,397,878 B (1.33 MiB)**  |   120 |
| Before #4126, store (2026-12-08, `dev` adfd0519)             | 5,992,241 B (5.71 MiB)     | 1,417,237 B (1.35 MiB)      |   126 |
| **After #4126, store: Yacht Expert win tables**              | **6,167,159 B (5.88 MiB)** | **1,417,237 B (1.35 MiB)**  |   126 |

Notes: the #3843 rows were measured 2026-11-14 with the command above plus `--reset-cache`. Subsetting MaterialIcons (356,840 B to 3,796 B, 30 glyphs) and MaterialCommunityIcons (1,307,660 B to 3,708 B, 20 glyphs) saves 1,657,102 B of packaged assets; replacing the full glyph maps (272 KB of source JSON) with the subset ones saves 230,092 B of store JS. The all-games bundle on the same tree is 8,326,778 B JS (under the 8.25 MiB ceiling) and 20,748,184 B of assets. The #3150 row was measured against 6,544,912 B for the same tree without the locale stub, so dropping the ten non-launch locales saves 725,922 B (0.69 MiB, 11.1%) of Android store JS; the iOS store bundle is 5,816,474 B, and the all-games bundle keeps all 13 locales (7,458,736 B). The first two rows are from the #2830 comparison runs; the last two were re-measured with `size-report.mjs` and re-checked for the store row on the final tree. Asset byte counts are exact; Metro's "Copying N asset files" log line says 53 and 206 because it counts a directory entry, `size-report.mjs` counts files. Adding `--sourcemap-output` appends 95 bytes to the bundle (6,544,920 B). The stale PR-comment baseline before this epic was 4,718,592 B (4.5 MB, 2026-04). The #4126 rows were measured with the command above plus `--reset-cache`: Yacht's Expert computer adds **+174,918 B (170.8 KiB)** of store JS, under the 200 KB new-game budget and still under the 6.0 MiB warning. Almost all of it is the win-chance tables (`winTable.generated.ts`, 168,272 B of source: sd 103 KB, distributions 64 KB, base64); packaged assets are unchanged.

### Android artifact inputs

What the Android build copies into the APK/AAB besides native code. Source: `size-report.mjs` on the 2026-10-10 builds above.

**Store config** (JS 6,544,825 B + assets 3,403,575 B):

| Bucket                  | Files |      KB | Notes                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ----: | ------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fonts                   |    14 | 2,710.8 | Manrope ×7, Space Grotesk ×5, MaterialIcons, MaterialCommunityIcons (measured before #3839; per-weight subpath imports now package 7 fonts, 2,128,172 B, and take total assets to 3,051,428 B in 120 files; since #3843 the two icon fonts are subsets, 7,504 B together, and the 7 fonts are 474,728 B) |
| Sounds                  |    19 |   567.0 | SFX only (see residuals below)                                                                                                                                                                                                                                                                           |
| App logo                |     1 |    37.6 | `assets/logo.png` via `AppHeader`                                                                                                                                                                                                                                                                        |
| React Navigation images |    17 |     6.2 | Library images                                                                                                                                                                                                                                                                                           |
| Other                   |     1 |     2.2 | `raw/keep.xml`                                                                                                                                                                                                                                                                                           |

**All-games config** (JS 7,460,309 B + assets 28,744,159 B):

| Bucket                              | Files |                       KB |
| ----------------------------------- | ----: | -----------------------: |
| Sounds (BGM and SFX)                |    45 |                   22,211 |
| Fonts                               |    14 |                    2,711 |
| Celestial and cosmos Cascade images |    24 |                    1,614 |
| Fruit Cascade images                |    24 |                    1,203 |
| Mahjong tile SVGs                   |    42 |                    221.5 |
| Star Swarm sprites                  |    37 |                     59.1 |
| App logo, library images, other     |    19 | about 51 (by difference) |

The largest JS payloads that are checked-in data rather than code (source bytes entering Metro): Yacht `oracleTable.generated.ts` 599.9 KB, Yacht `winTable.generated.ts` 164.3 KB (#4126), i18n locale JSON (13 locales) 631.7 KB, Sudoku `puzzleBanks.generated.ts` 155.5 KB. `size-report.mjs --sources` also lists the checked-in `assets/` buckets (sounds 22.2 MB, `cosmos-baked` 1.2 MB, `fruits-baked` 0.95 MB, `icon.png` 0.49 MB, `celestial-icons` 0.41 MB, `fruit-icons` 0.25 MB, mahjong 0.22 MB). Those are repo sizes from before the #2833 re-encode and are not what ships; see the Image section.

**iOS.** The JS is the same Metro output (the same 6,544,825 B store bundle). iOS packaging was not run here, so IPA contents, App Thinning sizes and per-device download sizes are pending the owner checklist below.

### Native and Store Artifact Sizes (not yet measured)

This environment has no Android SDK, bundletool, Xcode or signing keys, so **no AAB, APK, IPA, `.so`, dex or Hermes bytecode was built or measured for #2828**. Nothing in this section is an estimate: the April table of "approximate" native library sizes taken from published benchmarks was removed. The owner fills the table below from a real build.

| Metric (date, commit, config recorded with each)                               | Android store | Android all games | iOS store | iOS all games |
| ------------------------------------------------------------------------------ | ------------- | ----------------- | --------- | ------------- |
| AAB / IPA bytes                                                                | TBD           | TBD               | TBD       | TBD           |
| Play download size / App Store thinned download size                           | TBD           | TBD               | TBD       | TBD           |
| Install size (reference device and max)                                        | TBD           | TBD               | TBD       | TBD           |
| `lib/<abi>/*.so` total (arm64-v8a)                                             | TBD           | TBD               | n/a       | n/a           |
| Hermes bytecode (`assets/index.android.bundle` in APK, `main.jsbundle` in app) | TBD           | TBD               | TBD       | TBD           |
| `classes*.dex`                                                                 | TBD           | TBD               | n/a       | n/a           |
| `react-native-audio-api` delta (with vs without)                               | TBD           | TBD               | TBD       | TBD           |

**Android checklist** (Android SDK, bundletool, Play upload key):

1. `cd frontend/android && ./gradlew bundleRelease` with the config's env set, then record the bytes of `app/build/outputs/bundle/release/app-release.aab`.
2. `java -jar bundletool.jar build-apks --bundle=app-release.aab --output=app.apks --mode=universal`, then `bundletool get-size total --apks=app.apks`, and again with `--device-spec=pixel.json` (from `bundletool get-device-spec` on a real device) for min and max download size.
3. `apkanalyzer apk file-size` and `apkanalyzer apk download-size` on the universal APK, and `apkanalyzer files list --files-only app-universal.apk | sort`. Record the split of `lib/` (`.so`), `classes*.dex`, `assets/index.android.bundle` (Hermes bytecode) and `res/raw`.
4. Upload to the internal testing track and read Play Console → App bundle explorer → Download size and Install size per device config.
5. Repeat with `EXPO_PUBLIC_API_URL=https://dev-games-api.buffingchi.com` for the premium forecast.

**iOS checklist** (Xcode on macOS):

1. `xcodebuild archive` the Release scheme with the store env.
2. `xcodebuild -exportArchive` with an `ExportOptions.plist` (`method: app-store-connect` or ad-hoc, `thinning: <thin-for-all-variants>`) and read `App Thinning Size Report.txt` (per-variant compressed and uncompressed sizes).
3. After TestFlight processing, read the App Store file sizes (download size per device) in App Store Connect.
4. From the `.xcarchive`, record the `main.jsbundle` (Hermes) size and `du -sh` of the `.app` and its Frameworks.

Record date, commit, env config, artifact bytes, per-device sizes and the JS, asset and native split in this section.

**CI hook.** `android-release-smoke` is the only CI job that produces a release APK (`assembleRelease`, arm64-v8a, universal, debug-signed). Its non-blocking "APK size report" step writes the APK bytes and compressed and uncompressed KB by group (`lib/`, `classes*.dex`, JS or Hermes bundle, `res/raw`, `res/`) to the step summary. Use it for trends, not as the Play download size.

### Store build: hidden premium exclusion (#2830)

Before the epic, a store bundle shipped the five hidden premium games' code and assets (206 asset files, about 38 MB) even though no route reached them. Two facts shaped the fix:

- **`assetBundlePatterns: ["assets/**"]`in`app.json`does not package assets in this project.** The native projects are committed (bare workflow) and`expo-updates`is not installed, so the APK/IPA contains exactly the assets that Metro's dependency graph`require()`s, copied by `expo export:embed --assets-dest`. Changing `app.json`did not change the count (verified: 206 files before, 53 after,`app.json` unchanged).
- **`React.lazy()` / `import()` on native does not split the Hermes bundle.** A lazily imported screen, its whole module subtree and the assets it requires are all in the single bundle. Lazy loading only defers evaluation.

**Mechanism.** `frontend/metro/storeBundle.js` wraps `resolver.resolveRequest` (chained after Sentry's resolver; wired in `frontend/metro.config.js`). In a store bundle it resolves the hidden games' screen modules to `src/screens/StoreBuildExcludedScreen.tsx`, which renders nothing:

| Hidden game | Stubbed modules                                                                    |
| ----------- | ---------------------------------------------------------------------------------- |
| Blackjack   | `BlackjackBetting`, `BlackjackTable`, `BlackjackVictory`, `BlackjackStats` screens |
| Cascade     | `CascadeScreen`                                                                    |
| Hearts      | `HeartsScreen`                                                                     |
| Mahjong     | `MahjongScreen`, `MahjongLayoutInspector`, `MahjongLayoutDetail` screens           |
| Star Swarm  | `StarSwarmScreen`                                                                  |

A build counts as a store build when `!context.dev && EXPO_PUBLIC_TEST_HOOKS !== "1"` and `EXPO_PUBLIC_API_URL` is not the pre-launch API. This mirrors `SHOW_HIDDEN_GAMES` in `src/entitlements/gameVisibility.ts` minus `__DEV__`. The stubs are unreachable: `visiblePremiumRoutes()` registers no route for hidden games, and the Mahjong inspector screens are only opened from `MahjongScreen`. Dev, e2e (`TEST_HOOKS=1`) and pre-launch-API builds keep all 12 games.

**Guards.** `src/entitlements/__tests__/storeBundle.test.ts` pins parity between the Metro predicate and `envFlags` (including lookalike hosts), the stub list against `HIDDEN_GAMES`, coverage of every `PREMIUM_ROUTES` lazy import, and resolver passthrough. In CI, `--forbid-hidden-assets` fails the job if any hidden-only asset (BGM, Mahjong tile art, Star Swarm sprites, or a hidden game's lobby tile image) is packaged. Cascade's pieces have no image files since #3698 (`assetBudget.test.ts` keeps images out of `assets/`); its lobby tile is an image since #4013, caught by the hidden lobby tile pattern like the others, and HomeScreen imports no Cascade component, so no piece art or Skia reaches a store bundle.

**Lobby tile images (#4011).** Metro packages every image a module imports statically, whether the code that shows it runs or not, so an image HomeScreen imported would ship in every build. `starswarm-tile.webp` was imported that way and was packaged in store builds (`drawable-mdpi/assets_home_starswarmtile.webp`, 2,698 B) although Star Swarm is hidden there, and no hidden pattern matched it. A hidden game's tile image now lives in `src/components/home/hiddenGameTileArt.ts`, which a store bundle resolves to the image-free `hiddenGameTileArt.store.ts` (`STUBBED_MODULES` in `metro/storeBundle.js`); free games' tiles stay in `HomeScreen.tsx`. Measured on the store config (Android `export:embed`, 2026-11-21): packaged assets 1,397,922 B (120 files) before, 1,407,177 B (123 files) after #4011, +9,255 B for the four free-game tiles in (11,858 B) and the Star Swarm tile out (2,698 B); JS +1,227 B (asset-registry entries). #4012 adds the Solitaire, FreeCell and Daily Word tiles (measured the same way, 2026-11-21): packaged assets 1,407,177 B (123 files) to 1,416,829 B (126 files), +9,652 B (the three tiles, 9,544 B with the owner's second-round art, and +108 B in `raw/keep.xml`); JS +939 B (asset-registry entries). The letter outlines the Daily Word tile is drawn from (`tools/assets/lobby_glyphs.json`) are a build-time input only and ship nothing. #4013 gives the five hidden games scene tiles (Blackjack 2,738 B, Hearts 2,582 B (redrawn in #4076, was 3,096 B), Mahjong 2,930 B, Star Swarm 3,202 B redrawn from the 2,698 B badge, Cascade 2,954 B: 14,406 B), all through `hiddenGameTileArt.ts`; Cascade's Skia-drawn `CascadeTileIcon` and its emoji-only store variant are gone, so `STUBBED_MODULES` holds only the tile art. Measured on the store config (Android `export:embed` and `size-report --forbid-hidden-assets --forbid-hidden-locales`, 2026-11-22, `dev` against the branch): packaged assets unchanged, 1,416,829 B in 126 files before and after (the same files, byte for byte; 0 hidden-premium assets); JS 5,988,639 B to 5,988,076 B (-563 B: the icon's store variant and the emoji path). A pre-launch (all-games) export packages all twelve tiles. `lobbyTileBudget.test.ts` caps the store tiles (21,810 B, cap 25,000 B) and the hidden ones (14,406 B, cap 17,000 B) apart, membership read from `gameVisibility.ts`. Two guards keep it that way:

- `--forbid-hidden-assets` matches `assets_home_<slug>tile.*` for every slug in `HIDDEN_GAMES` or `DISABLED_GAMES` (`hiddenLobbyTilePattern()` in `scripts/size-report.mjs`, built from `gameVisibility.ts` by `hiddenGameSlugs()`, which the hidden-only sounds share), so a hidden or disabled game's tile fails a store build and a game's tile is allowed once it is in neither set. `readStringSet()` accepts `new Set([])`, `new Set<string>([...])`, comments and multi-line lists, so an empty set means no slugs rather than an error, and the pattern is built when the guard runs, not at import (#4017). A game moving from hidden to disabled keeps its tile in `hiddenGameTileArt.ts`; do not move it back into `HomeScreen.tsx`.
- `storeBundle.test.ts` checks that HomeScreen imports no hidden or disabled game's tile, that `hiddenGameTileArt.ts` holds every hidden or disabled game's tile on disk and nothing else (including a slug only in `DISABLED_GAMES`), and that the stand-in imports no image.

**What remains in the store bundle (known limitation).**

- Small shared modules that free surfaces import: hidden games' i18n namespaces (all locales), the `GameDetail` Hearts and Star Swarm sections, Hearts and Blackjack scorecards and models, the Blackjack and Hearts contexts and storage, and the Star Swarm engine (reached through `scoreLedger`, `GameDetail` and `LeaderboardScreen`). All pure JS, no large assets.
- No sound that looks premium by name is required by a free game any more: `cascade-fruit-merge.ogg` stopped being Bottle Sort's with #3661, `hearts-moon-shot.mp3` stopped being Sudoku's with #3775 (it is not bundled at all, and the file was deleted in #3885), and Cascade's sounds (since #3702 its own 44 synthesized `cascade-fruits-*` / `cascade-cosmos-*` files, which replaced the three Kenney files) are used by Cascade only, so the store bundle leaves them all out with the hidden-premium exclusion (`blackjack-win.ogg` was deleted with #3581). `freecell-game-win.mp3` was bundled by no game either and was deleted in #3871. The guard deliberately does not flag SFX.
- The Blackjack and Hearts providers stay mounted at startup (about 26 KB of source).
- No premium-only native dependency exists (`planck`, Cascade's physics since #3697, is pure JS like `matter-js` before it), so native size is unchanged by #2830.

### Cascade size baseline and budget (#3692)

Measured 2026-11-11 on `dev`, before the dead files were deleted. Part of epic #3033; feeds #2828.

**Store builds already exclude Cascade (#2830).** `metro/storeBundle.js` stubs `CascadeScreen`, so a store bundle contains no Cascade code, no matter-js and none of the art below (store export: 99 assets, 3.77 MB; Hermes bundle 7,959,422 B). The numbers below are what a build with Cascade included carries: a dev build, an e2e build (`EXPO_PUBLIC_TEST_HOOKS=1`), a pre-launch-API build, or a store build once Cascade is unhidden. Cascade is not a separate line in a store AAB today.

| Item                                                                                                                     |                                                  Bytes | State                                                                      |
| ------------------------------------------------------------------------------------------------------------------------ | -----------------------------------------------------: | -------------------------------------------------------------------------- |
| `assets/fruit-icons/` (11 imported WebP; 12 on disk, 255,498 B)                                                          |                                                250,642 | Deleted in #3698 (pieces are drawn in code)                                |
| `assets/celestial-icons/` (11 imported WebP; 12 on disk, 418,804 B)                                                      |                                                371,746 | Deleted in #3698                                                           |
| `assets/fruits-baked/` (11 imported PNG; 12 on disk, 375,878 B)                                                          |                                                359,716 | Deleted in #3698                                                           |
| `assets/cosmos-baked/` (11 imported PNG; 12 on disk, 348,439 B)                                                          |                                                310,679 | Deleted in #3698                                                           |
| `assets/sounds/cascade-*.ogg` (3 files)                                                                                  |                                                 29,360 | Deleted in #3702 (44 synthesized files, 365,174 B, replace them)           |
| **Cascade assets that shipped before #3698 (44 images + 3 sounds = 47 files)**                                           |                                          **1,322,143** | Now: 0 image bytes (#3698); sounds 365,174 B, budget raised (#3702, #3966) |
| Cascade JS, minified (`CascadeScreen` 14,945, `engine2` 5,650, `constants` 2,131, other modules and locale JSON ~11,464) |                                                 34,190 | Stays                                                                      |
| `matter-js` (`matter.js`, minified in the bundle)                                                                        |                                                 83,492 | Removed in #3697 (replaced by `planck`)                                    |
| `assets/fruit-vertices.json` + `cosmos-vertices.json`                                                                    |                                                 99,365 | Dead, deleted in #3692                                                     |
| `assets/svg-sprites/` (22 SVG)                                                                                           |                                                 57,652 | Dead, deleted in #3692                                                     |
| `poly-decomp`                                                                                                            | n/a in bundle (never registered with Matter.js, #2971) | Dead, removed in #3692                                                     |
| Repo-root `fruit_images/` + `celestial_images/` (24 PNG, not in the app)                                                 |                                                ~163 MB | Deleted in #3692; history not rewritten, so clone size is unchanged        |

Whole-bundle context (Android, `npx expo export --platform android`): store Hermes bundle 7,959,422 B and 99 assets (3,769,852 B); with all hidden games (`EXPO_PUBLIC_TEST_HOOKS=1`) the Hermes bundle is 10,063,185 B and 287 assets (27,681,308 B). The Hermes delta (2,103,763 B) covers every hidden game, not Cascade alone; the Cascade-only figure is the minified-JS attribution above (from the source map of a `--no-bytecode --dump-sourcemap` export, summing generated bytes per source file). A Hermes-bytecode figure per module is not separable.

**#3697: planck.js replaced matter-js.** `npx expo export:embed --platform android --dev false` (ci.yml's steps), 2026-11-13: the store-config bundle is unchanged at 6,172,682 B (Cascade is stubbed out of store bundles, so neither engine is in it); the all-games bundle (pre-launch API URL) went from 8,396,787 B to 8,534,470 B, **+137,683 B** (planck in, matter-js out). That leaves 116,282 B under the 8.25 MiB all-games ceiling (#3791). planck is excluded from the Cascade art/sound budget like matter-js was (it is the physics engine).

**AAB measurement: owner/CI follow-up.** No CI job publishes an AAB or APK as an artifact (`mobile-smoke-android.yml` builds a debug APK only for the smoke run), and this environment has no Android SDK, so `./gradlew bundleRelease` was not run. Because store builds exclude Cascade, the AAB figure for Cascade is currently zero; measure a Cascade-included AAB (`bundleRelease` with `EXPO_PUBLIC_TEST_HOOKS=1`) only if Cascade is unhidden. Recorded on #2828 by the orchestrator.

**Cascade budget (epic #3033)**

| Part                                                              |                                             Budget |
| ----------------------------------------------------------------- | -------------------------------------------------: |
| Piece art                                                         |        <= 20 KB, drawing code only, no image files |
| Sounds                                                            |                <= 360 KiB total (120 KB pre-#3702) |
| Cascade total (assets + Cascade JS, excluding the physics engine) | about 380 KB (200 KB before #3702; owner decision) |

Before #3698: 1,322,143 B of assets plus 34,190 B of JS, about 1.36 MB against the 200 KB budget. After #3698 the art is code (17.4 KB minified; about 23.8 KB after #3964, over the 20 KB target, see [Cascade code-drawn art](#cascade-code-drawn-art-3698)) and the image bytes are zero; the sounds are what remains over budget until the sound story lands.

**#3702: the owner raised the sound budget.** Cascade plays one full set of 22 sound files per piece set (Fruits and Cosmos), at the house encoding (44.1 kHz mono Vorbis q5): 193,033 B + 172,141 B = **365,174 B** for 44 files (#3966 added the two `merge-t11` files, 10,660 B and 9,256 B: 345,258 B before), against a 120 KB budget that one set at a lower encoding would have fitted. The owner chose two full sets at the house setting and raised the sound budget to about 345 KB (#3702, 2026-11-16), so the Cascade total was about 380 KB with its JS (the row above, raised from 200 KB by that decision). **#3966: the owner raised the ceiling again, to 360 KiB (368,640 B), for the two capstone merge files** (decision recorded on #3966, 2026-11-21): 365,174 B leaves 3,466 B of room. Every Ogg carries about 3.7 KB of fixed Vorbis header, so the 44 files cost about 163 KB before any audio. `src/game/cascade/__tests__/sounds.test.ts` fails if the Cascade sounds pass 360 KiB. Bundle: each `require` adds about 400 B of JS to a build that includes Cascade (the asset registry entry, two for the two sets: about 0.8 KB) plus the 19,916 B of audio in its assets; store builds stub Cascade and carry neither. The all-games JS ceiling (8.25 MiB, [#3820](https://github.com/wcmchenry3-stack/BC-Arcade/issues/3820)) is tight, and the `android-bundle-check` job is what checks it. Only the active set's players exist, so a game holds at most 22 players. **8 are created at mount** (drop, the two landings, merges t0-t3 and the first chain step: the sounds of every turn); the other 14 on their first play, or pre-warmed when they become likely (danger and game over when the lid count first runs). **#4082:** the 12 a chain can play (merges t4-t11, chain steps ×3 to ×5+, the win) are created in idle time 1.5 s after the screen mounts (and after a piece-set switch), one per idle slice (`requestIdleCallback`, `setTimeout(0)` where there is none), and not while the game sound is muted (an unmute starts it). A big chain after that creates no player as it runs: it used to create up to ~7 synchronously, mid-chain. A chain in the first seconds after the mount, before the warm-up has run, can still create one. The win and `merge-t11` are still pre-warmed when a tier-10 piece first appears, for a game that gets there sooner. So a game now holds 20 players from about 1.5 s in, instead of 8 growing to at most 22 as sounds were first played; the cost is native player objects (no extra audio session: the eager players already hold it), no network or storage.

**Guard.** `frontend/src/game/cascade/__tests__/assetBudget.test.ts` fails if `frontend/assets/` gains any Cascade image file or folder (the pinned list is empty since #3698), or if any of the files deleted in #3692 reappear. The one exception is the lobby tile `home/cascade-tile.webp` (#4013), pinned by exact path, capped at 3,400 B, and imported by no Cascade source. `scripts/check_large_files.py` (#2967) no longer grandfathers the two deleted source-art folders.

### Cascade code-drawn art (#3698)

The pieces (24 then, 22 since #3920) are drawn in code (`frontend/src/game/cascade/art/`); the sprite folders, `cascade_icon_masters/`, `images.ts` and the bake scripts are deleted. How the art works: [Cascade, Art (#3698)](games/cascade-decisions.md#art-3698).

| Measure                                                                |             Value |
| ---------------------------------------------------------------------- | ----------------: |
| Art code, minified, both sets (budget 20 KB)                           |           17.4 KB |
| Art code, gzipped                                                      |            7.2 KB |
| Bitmap memory per set at game scale (the old sprites were about 23 MB) |        5.3-6.9 MB |
| Building a set's bitmaps (JS thread, screen open and set switch)       |          75-91 ms |
| Recording a frame of 60 pieces, headless CanvasKit (JIT / jitless)     | 0.54 ms / 0.75 ms |

Bundle impact, 2026-11-14, `npx expo export:embed --platform android --dev false` as in ci.yml's `android-bundle-check`, on `bd363d7e` (dev) against the same commit plus #3698:

| Config                             | Dev JS bundle (B) | #3698 JS bundle (B) | JS delta (B) | Dev assets              | #3698 assets            |
| ---------------------------------- | ----------------: | ------------------: | -----------: | ----------------------- | ----------------------- |
| Store (`games-api` URL, hooks off) |         6,190,131 |           6,190,616 |         +485 | 120 files, 3,054,980 B  | 120 files, 3,054,980 B  |
| All games (pre-launch API URL)     |         8,556,870 |           8,557,636 |         +766 | 320 files, 22,405,286 B | 276 files, 21,110,885 B |

The all-games bundle gains the art code but loses nothing else in JS; its assets drop by 44 files and 1,294,401 B (the sprites). The store bundle's +485 B is the home tile's emoji-only stub and the `HomeScreen` change. A grep of the store bundle finds none of `CASCADE_ART`, `FRUIT_ART`, `COSMOS_ART`, `drawLayer`, `piecePicture`, `pieceSprites`, `FruitGlyph` or `CascadeTileIcon`, and no `react-native-skia` (the all-games bundle has them); `storeBundle.test.ts` pins the stub mapping. Recording and frame times are from a headless run, not a phone: device frame time is Manual QA.

### Sentry JS cost (#2832)

The April finding "Sentry ~24.5%" (below, historical) was a share of **raw `sourcesContent`** in the source map: unminified source text, summed over mapped modules, from a different SDK version. It is not installed size and not shipped JS. The numbers that matter for the bundle are the minified bytes.

| Measure (2026-10-10, `@sentry/react-native` 8.27.0, `@sentry/core` and `browser` 10.75.0) | @sentry/\* bytes | Denominator                          |  Share |
| ----------------------------------------------------------------------------------------- | ---------------: | ------------------------------------ | -----: |
| Minified, original config (`dev` a19aadc5)                                                |        1,386,809 | 7,651,684 B bundle                   | 18.12% |
| Minified, current store config (#2832 options)                                            |        1,196,103 | 6,544,901 B bundle                   | 18.28% |
| `sourcesContent`, original config                                                         |        2,268,892 | 13,559,977 B summed `sourcesContent` | 16.73% |
| `sourcesContent`, current store config                                                    |        1,896,091 | 11,141,467 B summed `sourcesContent` | 17.02% |

The share barely moves because #2830 shrank the denominator in the same period. The absolute change is the point: **−190,706 B of Sentry JS** (−191,244 B of bundle, −2.84%), and −372,801 B of `sourcesContent`.

**Change.** `frontend/metro.config.js` passes `getSentryExpoConfig(__dirname, { includeWebReplay: false, includeWebFeedback: false })`. These supported options make Sentry's own Metro resolver return an empty module for `@sentry/replay`, `@sentry-internal/replay`, the web feedback widget and the browser feedback wrappers. Removed (minified, baseline build): replay 126,551 B, replay-canvas 14,475 B, feedback 49,227 B. They apply on all platforms; web never initialises Sentry (`shouldInitSentry`).

**Why it is safe.** The app never calls `replayIntegration()` or `mobileReplayIntegration()` and sets no replay sample rates; native mobile replay is a separate RN module and is unaffected. In-app feedback uses core `Sentry.captureFeedback(...)` with attachments (`useFeedbackSubmit.ts`), not the web `feedbackIntegration` widget. Crash capture, app-hang tracking, breadcrumbs, `Sentry.metrics`, console-error forwarding and source-map upload are untouched. See [FEEDBACK-OBSERVABILITY.md](FEEDBACK-OBSERVABILITY.md).

**What remains** (minified, baseline build; no supported flag removes it): `@sentry/conventions` 348,607 B (a single `attributes` module), `@sentry/core` 347,725 B, `@sentry/react-native` 302,749 B, `@sentry/browser` 104,291 B, `@sentry/browser-utils` 51,001 B, `@sentry/react` 42,183 B. Patching or deep-importing past this was out of scope (see _Options not taken_).

**Init cost** is static analysis only; nothing was profiled on a device. `Sentry.init` runs synchronously at `App.tsx` module scope (about 25 default integrations, no tracing, replay or profiling because no sample rates are set) and bridges to the native SDK. No init-level change was made. Native SDK versions are Sentry Cocoa 9.30.2 and sentry-android 8.61.0 (as shipped with `@sentry/react-native` 8.31) (podspec and Gradle); native sizes are not measured.

### Images (#2833)

**Superseded by #3698.** Cascade's pieces are now drawn in code and its image files (the 256 px WebP thumbnails and 512 px palette PNG sprites below) are deleted; see [Cascade code-drawn art](#cascade-code-drawn-art-3698). The table is what #2833 measured at the time.

Bytes of bundled files, 2026-10-10 (all-games config; Cascade is a hidden game, so none of this is in the store bundle):

| Family                           | Bundled files | Before (B, all files) | After (B, bundled) | Change                   |
| -------------------------------- | ------------: | --------------------: | -----------------: | ------------------------ |
| `fruit-icons`, `celestial-icons` |            22 |            10,541,694 |            622,388 | 1024–2816 px → 256 px    |
| `fruits-baked`, `cosmos-baked`   |            22 |             2,210,015 |            670,395 | 512 px kept, palette PNG |
| **Cascade total**                |        **44** |        **12,751,709** |      **1,292,783** | **−89.9% (−11.46 MB)**   |

(After = sum of the two theme directories: icons 250,642 + 371,746; baked 359,716 + 310,679. Before counts all 48 files, including the unbundled `pumpkin` and `milkyway` files.) `pumpkin` and `milkyway` were also dropped from `src/game/cascade/images.ts`: before that they cost 1,657,949 B in the bundle. The iOS `App-Icon-1024x1024@1x.png` went from 1,575,612 to 1,537,275 B (lossless only). The store bundle ships only `logo.png` (37.6 KB) as an in-app image.

### Audio

**SFX players (#3604).** Every `useSound` key needs an `expo-audio` player, and each player is a native object that also holds the audio session (`retainAudioSession`). Rules for the hooks in `frontend/src/game/_shared/`:

- **One player per distinct asset.** `useSound` takes a hold on a shared pool (`soundPool.ts`) keyed by the registry's asset, so keys that resolve to the same file (Solitaire's `autoCompleteSettle` played by both the riffle and the recycle) share one player. The last hold removes it and releases the session.
- **Eager by default, lazy for rare sounds.** `useSound(key, registry, volume, { lazy: true })` (shorthand `LAZY_SOUND`) creates the player on the first `play()`. Use it for sounds heard about once a game or less (win/lose, the Draw-3 fan, a multi-card move, the moon shot, the riffle). Keep frequent or latency-critical sounds (card place, flips, trick sweep, lasers) eager so their first play has no creation cost. A lazy sound that is never played costs nothing and never touches the audio session. `useSoundVariants` and `useLoopSound` take the same option; `useRunSound` (riffle) is always lazy.
- **A lazy first play** skips the redundant `seekTo(0)` (the new player is at the start), and the first play may start a few ms after an eager one; measure on a low-end Android device before marking a sound lazy if it is close to a user action.
- **On iOS, eager pooled players are created off the JS thread (#4069).** `createAudioPlayer` is a synchronous native constructor on the JS thread, and the first `AVPlayer` of a process sets up the media stack. On loaded CI simulators that took 5–21 s and froze game entry (the save-game load could not resolve). `acquireSound` therefore calls expo-audio's async `preload()`, which builds the `AVPlayer` on Expo's shared module queue (a background queue) and caches it, and creates the player once it resolves; the constructor takes the cached `AVPlayer` and removes it from the cache. A `play()` before that does not create the player: the latest request is queued and played when the player is created, or dropped if it is older than `PENDING_PLAY_TIMEOUT_MS` (1 s) by then, so a sound never plays seconds late; `stop()` and release clear it, and it plays at the volume current at creation. A mute toggled in that window does not cancel it (at most 1 s; mute blocks every later play). If the preload fails, the first `play()` creates the player synchronously, like a lazy first play. Releasing an entry whose iOS preload was started and that has no player creates nothing and calls `clearPreloadedSource`; lazy sounds and Android/web entries never call it. That queue (`expo.modules.AsyncFunctionQueue`) is serial and shared by every Expo module's `AsyncFunction`s, so a slow first `AVPlayer` can delay other Expo async calls made meanwhile (e.g. `setIsAudioActiveAsync`), but not AsyncStorage saves and loads, which run on React Native's own `AsyncLocalStorageQueue`. Memory is unchanged: at most one cached `AVPlayer` per asset while its preload is pending, then the pooled player released as before. Android and web keep synchronous creation: there `preload()` only caches the file's bytes (Android keeps them after the player is created), so it would hold a second copy of the audio without taking player construction off the JS thread. Pooled sounds only: `useLoopSound` and `useBackgroundMusic` still call `createAudioPlayer` directly.
- `useSoundVariants` works out its usable variations once per `keys`/`registry`, and sizes its slots from `MAX_SOUND_VARIANTS`.

Players created at mount, before and after #3604: Solitaire 16 to 7, FreeCell 9 to 3, Hearts 11 to 6 (unit-counted, see `soundLazy.test.tsx`). Device mount time and memory on a low-end Android phone are not yet measured.

Audio is not sized or planned here. In the store config (2026-11-13) the 93 packaged sounds are 851.2 KB of SFX (all `.ogg`); the 45 sounds (22,211 KB) of the all-games config are mostly BGM behind the hidden games. BGM format, bitrate, per-track budgets and the engine choice are owned by epic #1779 and #1787; the current budgets and track list are in [ASSETS.md](ASSETS.md#size-budgets). `react-native-audio-api` stays installed for that decision (next section).

### Native dependency audit (#2831)

Method (2026-10-10): for every `dependencies` entry, checked `node_modules` for `android/`, `ios/`, podspec and `expo-module.config.json`, grepped `frontend/src`, `App.tsx` and `index.ts` for production importers, and ran `npx knip --production` (clean). **No dependency was removed**: none was clearly unused by shipped functionality with low removal risk.

| Group                                 | Packages                                                                                                                                                                                                                         | Verdict                                                                                                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework                             | `expo`, `expo-modules-core`, `react-native`, `react`                                                                                                                                                                             | Keep                                                                                                                                                                         |
| Web only (no native cost)             | `react-dom`, `react-native-web`                                                                                                                                                                                                  | Keep (Expo Web is a supported secondary platform)                                                                                                                            |
| Native, used everywhere               | `async-storage`, `netinfo`, `@sentry/react-native`, `react-native-reanimated`, `gesture-handler`, `safe-area-context`, `react-native-svg`, `expo-haptics`, `expo-blur`, `expo-linear-gradient`, `expo-localization`, `expo-font` | Keep, each has production importers                                                                                                                                          |
| Required peers, no direct import      | `react-native-worklets` (reanimated 4), `react-native-screens` (native-stack)                                                                                                                                                    | Keep                                                                                                                                                                         |
| Largest native cost, premium-only use | `@shopify/react-native-skia` (Star Swarm and Mahjong canvases; Skia is C++, 24M of source)                                                                                                                                       | Keep; per-game owners starswarm and mahjong. Standalone-app rule applies to anything new                                                                                     |
| Audio                                 | `expo-audio` (SFX and current BGM), `react-native-audio-api` 0.13.5                                                                                                                                                              | Keep both for now, see below                                                                                                                                                 |
| Dev tooling                           | `expo-dev-client`                                                                                                                                                                                                                | Keep. Its native modules `expo-dev-launcher` and `expo-dev-menu` are `debugOnly` in autolinking, so they are not linked in Release (not verified with a release binary here) |
| JS only                               | navigation (3), `i18next` stack, `@formatjs/intl-pluralrules`, `fflate`, `@expo/vector-icons`, `planck`                                                                                                                          | Keep. `planck` is Cascade physics since #3697 (hidden game, in the all-games bundle only)                                                                                    |

**`react-native-audio-api` is kept, justified by #1779.** Its only importer is the dev spike screen `src/screens/__dev__/AudioLibrarySpikeScreen.tsx`, which nothing imports, so neither the library's JS nor the screen is in the production JS bundle; only the native library ships (autolinked). It is the candidate gapless BGM engine (spike #1782, preliminary recommendation 2026-05-22: `AudioBufferSourceNode.loop` for BGM) while `expo-audio` keeps SFX. If #1779 settles on `expo-audio` for BGM, remove it: `package.json`, the `app.json` plugin entry, the Podfile `DISABLE_AUDIOAPI_FFMPEG` line, `disableAudioapiFFmpeg` in `android/gradle.properties`, the `RNAudioAPI` lock entry, the audio-api bullets in [ANDROID-CI.md](ANDROID-CI.md), and the spike screen.

Already trimmed: FFmpeg is disabled for audio-api on every path (`app.json` `disableFFmpeg: true`, Podfile `DISABLE_AUDIOAPI_FFMPEG`, Gradle `disableAudioapiFFmpeg=true`), and its microphone, background-mode and foreground-service options are off. Not set: `DISABLE_AUDIOAPI_STATIC_EXTERNAL_LIBS` (opus and vorbis static libraries). Setting it would shrink the library further if BGM is mp3/wav/aac only, but it needs a real build and depends on the #1782 asset-format decision.

Package size on disk (2026-10-10, `node_modules`, v0.13.5): 14M total (common C++ 7.9M, compiled JS 3.9M, `src/` 820K, `android/` 460K, `ios/` 260K). No prebuilt `.so` or xcframework is checked in, so this is **not** the binary size. The binary delta (with vs without the dependency) is in the TBD table above.

### Startup, navigation, and runtime (#2834)

> Measured: 2026-10-10 | Static analysis of a real Android release bundle (`--dev false`, 3,169 modules, 7,651,684 B, built from the working tree's `.env.production` before the store exclusion) and Node/V8 timings. **No device measurements exist yet.** There was no device, simulator, Android SDK, Xcode or Hermes VM in the environment. V8 has a JIT and runs on a desktop CPU; Hermes on a phone is an interpreter and typically several times slower. Use V8 figures to rank work, never as device numbers.

#### Startup path

1. Native: process, Hermes VM, bytecode load, splash. Not visible to JS.
2. `index.ts`: `pluralRulesPolyfill` first (#2754), then `expo`, then `App`.
3. `App.tsx` module load evaluates 1,671 of 3,169 modules (3,951,364 B of 7.58 MB source, 52%): `appTiming` first (`APP_START_MS`), i18n init, static imports of Home, Yacht (`GameScreen`), Profile and Locked screens, all providers, `@sentry/react-native`, navigation, reanimated, gesture-handler; `SessionLogger.init()`; synchronous `Sentry.init(...)`. This build has `inlineRequires: false`, so imports run when the importing module runs. App code is about 8% of the eager bytes (173 modules, 322,537 B); dependencies are 92%.
4. First render waits on `useFonts` (5 TTFs, 466 KB) behind a spinner, then on i18n namespaces through a Suspense boundary.
5. `EntitlementProvider` reads the cached token from AsyncStorage and calls `GET /entitlements`.
6. `HomeScreen` mount: the `cold_start_ms` Sentry metric; then `prefetchLobbyGameScreens` on `setTimeout(0)`; `flushQueuedGames()` and `GET /stats/me`; `warmTodayMeta()`.

Heavy data is already off the startup path: the Yacht oracle table (613,392 B source) is `require()`d inside `getOracleTable()`, and Expert's win tables (168,272 B, #4126) inside `getWinTables()`, preloaded only when an Expert game starts (about 55 ms to decode in Node); the i18n locale JSON (840 KB) loads through `import()` for the active language plus `en`; the Sudoku banks (159,077 B) load when the Sudoku screen module is first evaluated, which the lobby prefetch does right after Home mounts. The two icon glyph maps are eager but small since #3843 (50 names, about 1 KB; the full maps were 231 KB).

Largest eager packages (source bytes): reanimated 773 KB, `@sentry/*` about 1.1 MB (before #2832; now about 190 KB less), `@expo/vector-icons` 239 KB (before #3843; the full glyph maps were most of it), react-native 230 KB, gesture-handler 212 KB.

#### Code evaluated when each v1 screen first opens

The 7 v1 store games are yacht, twenty48, solitaire, freecell, sudoku, sort and daily_word (the 12-game grid minus `HIDDEN_GAMES`: blackjack, cascade, hearts, starswarm, mahjong). New modules beyond the startup set, minified source bytes (a measure of evaluation work, not time):

| Screen               | New modules | New bytes | Biggest items                                                   |
| -------------------- | ----------: | --------: | --------------------------------------------------------------- |
| Yacht (`GameScreen`) |           0 |         0 | Already eager. Oracle table loads on first AI query or VS start |
| 2048                 |          16 |     29 KB | `Twenty48Screen` 8.3 KB, engine 4.8 KB                          |
| Solitaire            |          37 |     70 KB | `SolitaireScreen` 14 KB, engine 9 KB                            |
| FreeCell             |          36 |     68 KB | engine 8.5 KB, `FreeCellScreen` 7.9 KB                          |
| Sort                 |         130 |    161 KB | `SortBoard` 14 KB, `react-native-svg` extract and transform     |
| Sudoku               |          20 |    190 KB | `puzzleBanks.generated.ts` 159 KB (84% of the chunk)            |
| Daily Word           |          13 |     27 KB | `DailyWordScreen` 7.5 KB, `useDailyWordSubmit` 4 KB             |

`prefetchLobbyGameScreens` evaluates the last six rows (545 KB) on the JS thread in the first tick after Home paints. In a release bundle `import()` resolves from the same bundle, so the three-at-a-time throttle does not make it concurrent. This is the largest identifiable avoidable cost on the startup path, and still a hypothesis until a device trace shows jank or a delayed first touch.

#### Existing instrumentation

- `cold_start_ms` (Sentry distribution): `performance.now() - APP_START_MS` at the Home first effect. JS start to Home only; excludes native start and bytecode load; includes fonts and the i18n Suspense.
- `screen_mount_ms{screen}` (Sentry distribution, emitted by `SuspenseMountTimer` in `App.tsx`): tap to lazy-screen commit, including module evaluation if not prefetched. Not "first playable frame". Yacht is eager and emits none.
- Neither is emitted in test-hooks builds (CI and Maestro), on web, or without `EXPO_PUBLIC_SENTRY_DSN`, so Maestro flows cannot read them. There is no first-playable metric and no tracing; do not enable `tracesSampleRate` without reviewing [STORE-PRIVACY-ANSWERS.md](STORE-PRIVACY-ANSWERS.md) and [DATA-INVENTORY.md](DATA-INVENTORY.md).
- The old `[cold-start] HomeScreen ready: <N> ms` log line **no longer exists** (`grep -rn "cold-start" frontend/src frontend/App.tsx` finds only a comment in `appTiming.ts`). Any `adb logcat | grep cold-start` instruction is stale; use the Sentry metric or the procedure below.

#### Device profiling procedure

Not yet run on a device. Definitions, so numbers compare across builds:

- **Cold start:** process not running, device idle; `force-stop` on Android, swipe away and wait 10 s on iOS. Report "cold after reboot" separately.
- **T0** launch request. **T1** first Home frame with the game grid (`game-tile-yacht` visible). **T2** tap on a tile. **T3** destination screen committed. **T4** first playable frame (board drawn, accepts input, no spinner).
- **Devices:** one low-end Android, one older iPhone, one current mid-range device; the same devices for every comparison.
- **Build:** release-equivalent only. Android: `cd frontend/android && ./gradlew assembleRelease -PALLOW_DEBUG_SIGNED_RELEASE=true` (local only, debug-signed, never distribute; [ANDROID-CI.md](ANDROID-CI.md)). iOS: the Release scheme from Xcode, or the Xcode Cloud TestFlight build. Never `eas build`. Measure both a store build (7 games) and a pre-launch-API build (12 games). Dev builds run React in dev mode and are not representative.
- **Protocol:** install, open once, settle 30 s, then 10 cold launches; discard the first; report median and p90. Run airplane mode on and off as separate series. Battery above 50%, not charging, normal thermal state, fixed brightness.

Android cold start (T0 to splash, then T1):

```bash
APP=com.buffingchi.games
adb shell am force-stop $APP
adb shell am start -S -W -n $APP/.MainActivity   # TotalTime ends at the splash window, NOT at Home
# T1: screen recording, count frames (16.7 ms at 60 fps)
adb shell screenrecord --time-limit 15 --bit-rate 8000000 /sdcard/cold.mp4 &
sleep 1; adb shell am start -W -n $APP/.MainActivity; wait; adb pull /sdcard/cold.mp4
adb shell cmd package compile -m speed-profile -f $APP   # once, so ART state is identical across builds
```

Android memory, jank and traces:

```bash
adb shell am force-stop $APP; adb shell am start -W -n $APP/.MainActivity; sleep 30
adb shell dumpsys meminfo $APP | grep -E "TOTAL PSS|TOTAL RSS|Java Heap|Native Heap|Graphics|Code|Private Other"
adb shell dumpsys gfxinfo $APP reset       # then tap a tile, make a move, go back
adb shell dumpsys gfxinfo $APP framestats
adb shell perfetto -o /data/misc/perfetto-traces/nav.pftrace -t 20s -b 64mb \
  sched freq idle am wm gfx view input binder_driver dalvik res -a $APP
adb pull /data/misc/perfetto-traces/nav.pftrace   # open at https://ui.perfetto.dev, inspect the mqt_js thread
```

Record TOTAL PSS and Native Heap (the Hermes heap shows up in native / Private Other) after settle and after 5 round trips into each game; a steady climb is a leak signal. In the Perfetto trace measure JS-thread busy time from Home's first commit to the end of the lobby prefetch; over about 100 ms of unbroken JS time delays the first touch response.

Hermes JS sampling profile (release builds do not expose the profiler; use a dev-client build with production-mode JS, which cannot capture cold start):

```bash
cd frontend
npx expo start --no-dev --minify
# On device: dev menu -> Enable Sampling Profiler, do the action, disable it
npx @react-native-community/cli profile-hermes ./hermes-profiles
```

`@react-native-community/cli` is not in `frontend/node_modules`, so `npx react-native profile-hermes` does not work as is; the `npx @react-native-community/cli ...` form downloads it. Open the `.cpuprofile` in Chrome DevTools → Performance.

iOS (Release build on a physical device):

```bash
xcrun xctrace list devices
xcrun xctrace record --template 'App Launch' --device <UDID> --time-limit 20s \
  --output launch.trace --launch -- com.buffingchi.games
# Also: --template 'Time Profiler' | 'Allocations'.  Or Xcode: Product > Profile (Cmd+I)
```

Read time to first frame and the `com.facebook.react.JavaScript` call tree; take T1 by frame-counting a screen recording; use Instruments "Animation Hitches" for tile tap to game screen. After release, Xcode Organizer (Launch Time, Hang Rate) and Play Console vitals (App startup time, Slow rendering) are the authoritative field numbers; lab runs explain regressions.

**A/B protocol for size PRs** (acceptance is "no measurable regression"): build base and head release builds with the same env and signing; alternate 10 cold launches each, 10 navigations to each of the 7 games, then memory. Starting thresholds, to tune after the first baseline: median `TotalTime` or T1 worse by 5% or 100 ms, `mqt_js` busy time in the prefetch window worse by 10%, PSS after settle up 5 MB, any new jank in `gfxinfo`. Device-free pre-check: rebuild the bundle and compare the eval-at-load module count and bytes (1,671 modules, 3.95 MB source on 2026-10-10) and the table above; a change that moves bytes from lazy to eager shows immediately. This cannot prove "no runtime regression" without device runs.

#### Baseline table (7 v1 store games)

Per device, release build, 10 launches, median / p90. **All measured cells are TBD: no device has been used.** Static payloads come from the table above.

| Game       | Prefetched? | New code at first open | Tap to commit (`screen_mount_ms`, prefetched) | Tap to commit if not prefetched | First playable frame                        | PSS after 5 round trips |
| ---------- | ----------- | ---------------------- | --------------------------------------------- | ------------------------------- | ------------------------------------------- | ----------------------- |
| Yacht      | n/a (eager) | 0 (VS: + oracle)       | TBD                                           | n/a                             | TBD solo, TBD VS first AI turn              | TBD                     |
| 2048       | yes         | 29 KB                  | TBD                                           | TBD                             | TBD                                         | TBD                     |
| Solitaire  | yes         | 70 KB                  | TBD                                           | TBD                             | TBD                                         | TBD                     |
| FreeCell   | yes         | 68 KB                  | TBD                                           | TBD                             | TBD                                         | TBD                     |
| Sort       | yes         | 161 KB (130 modules)   | TBD                                           | TBD                             | TBD                                         | TBD                     |
| Sudoku     | yes         | 190 KB (159 KB bank)   | TBD                                           | TBD                             | TBD (includes bank decode)                  | TBD                     |
| Daily Word | yes         | 27 KB                  | TBD                                           | TBD                             | TBD (includes today fetch or offline cache) | TBD                     |

Global rows, also TBD: cold start T0 to T1 (online, offline), JS-thread busy time from T1 to T1 + 2 s, PSS 30 s after Home, and `cold_start_ms` from Sentry for the same build.

#### Game-loop cost (V8, ranking only)

Per-operation cost is small for every v1 engine: 2048 `move` 0.017 ms median, Solitaire and FreeCell `dealGame` under 0.015 ms, FreeCell `getHintMoves` 0.065 ms, Sudoku `loadPuzzle` 0.08–0.25 ms (first call per difficulty 17.8–20.0 ms for classic easy and medium, which includes the bank decode), Sort `solve()` 10 ms (37 ms first), Yacht `holdStrategy` 0.009 ms warm. There is no move-level hotspot; per-frame cost for these games is a rendering question (React, Skia, reanimated) that Node cannot answer.

The one heavy one-shot is the **Yacht oracle**: `getOracleTable()` 197 ms cold (module eval about 81 ms plus `fflate` decode 22–100 ms) and `buildHoldOptions()` 256–365 ms steady (452 ms cold), run synchronously on the JS thread in `preloadOracleTable()`'s `setTimeout(0)` at VS game start (`useYachtCpuOpponent.ts`) or at the first AI move. That is roughly 0.5–0.65 s of JS-thread blocking in V8 at the start of a fresh-session VS game, with about a million transition objects of allocation churn (`multisetIndex.ts`). Hermes is likely a multiple of this.

#### Recommendations (prioritized; all hypotheses until P0 is done)

| Priority | Item                                                                                                                                                                                                                                                                                                                                                     |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Run the procedure above on one low-end Android and one older iPhone, on a store build, and fill the baseline table. Fix the A/B thresholds from it.                                                                                                                                                                                                      |
| P1       | Lobby prefetch contention (545 KB evaluated right after Home paints). Only if the P0 trace shows JS-thread contention in the first 2 s: stagger the prefetch (for example start about 1.5 s after Home, one task per tick), and/or `require()` the Sudoku bank lazily inside `poolFor` as the Yacht oracle does (same decode work, identical behaviour). |
| P1       | Yacht VS-start freeze. If the device measurement is above about 250 ms: compute `targetIndex` with index arithmetic instead of sort/join, chunk `buildHoldOptions` across ticks during the VS intro, or ship the hold options as packed data. Output must stay bit-identical (oracle and AI golden tests, `yacht-sim-gate.yml`).                         |
| P2       | Sentry and reanimated are about 40% of eager source. Check whether Sentry init and module evaluation is a measurable share of T0 to T1 before touching them; any removal must pass the A/B protocol.                                                                                                                                                     |
| P2       | Five TTFs (466 KB) gate the first React frame. Measure `useFonts` resolve time on the low-end device; if material, render the shell with system fonts. Unused weights are already cut (#3839: only the 5 used weights are imported, by subpath).                                                                                                         |
| P3       | `fflate` (34 KB), the plural-rules polyfill and locale data (39 KB) are small eager costs (the glyph maps, 231 KB, were cut to about 1 KB in #3843). Leave them unless the P0 trace shows them.                                                                                                                                                          |
| P3       | `LeaderboardScreen`'s lazy chunk (118 KB) pulls in the hidden Star Swarm engine (about 38 KB). Not a startup issue; worth a look in dead-code work.                                                                                                                                                                                                      |
| P3       | Add a one-line `console.info` of `cold_start_ms` in non-store builds so the number is readable with `adb logcat -s ReactNativeJS` where Sentry is disabled.                                                                                                                                                                                              |

Nothing was changed for startup in #2828: no measurement showed a safe, clearly beneficial deferral. The size work already merged (oracle and Sudoku banks lazy, #2869) is consistent with this map.

### Safeguards already in place

Verified in `frontend/android/gradle.properties` and `frontend/android/app/build.gradle` on 2026-10-10. These were recommendations in April and are done.

| Safeguard                | State                                                                        | Source                                                                      |
| ------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Hermes                   | On                                                                           | `hermesEnabled=true`                                                        |
| R8 minification          | **On** (#554)                                                                | `android.enableMinifyInReleaseBuilds=true`; read in `build.gradle`          |
| Resource shrinking       | **On** (#554)                                                                | `android.enableShrinkResourcesInReleaseBuilds=true`; read in `build.gradle` |
| PNG crunching            | On in release                                                                | `android.enablePngCrunchInReleaseBuilds=true`                               |
| WebP (static)            | On; animated WebP off                                                        | `expo.webp.enabled=true`, `expo.webp.animated=false`                        |
| WebP icon enforcement    | CI test                                                                      | `assetTransparency.test.ts` (see below)                                     |
| Native libs uncompressed | `useLegacyPackaging=false`                                                   | `expo.useLegacyPackaging=false`                                             |
| ABIs built               | armeabi-v7a, arm64-v8a, x86, x86_64; Play serves per-ABI slices from the AAB | `reactNativeArchitectures=...`                                              |
| New Architecture         | On                                                                           | `newArchEnabled=true`                                                       |
| Store payload guard      | CI                                                                           | `--forbid-hidden-assets`, `storeBundle.test.ts`                             |

---

## Replay fail-safes

> **#3399** (part 2 of #3294, epic #3273). The replay pipeline records per-move game events and uploads them. Every safeguard that keeps that inside the cost and performance budget (CLAUDE.md: Cost, then Performance, then Data) has a test that fails if the safeguard is removed. They are in two files, and each opens with a table of safeguard, test and mutation check:

- `frontend/src/game/_shared/__tests__/failsafes.test.ts` runs the real `EventStore`, `GameEventClient`, `SyncWorker`, `SyncApi` and `GameRecorder` over fake timers and a scripted `fetch`.
- `backend/tests/test_replay_failsafes.py` runs the real API over the test database.

| Safeguard                                                  | Where                                                                                                                                                                                               |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend down for an hour: queue caps                       | frontend: rows and bytes stay within `logConfig` (`MAX_ROWS`, `MAX_SIZE_BYTES`), chunks within `CHUNK_MAX_ROWS` / `CHUNK_MAX_BYTES`                                                                 |
| Retries back off                                           | frontend: about a dozen requests in the hour; 1 s doubling to the 30 min ceiling; refused rows parked per row                                                                                       |
| No request storm on recovery                               | frontend: nothing before the backoff deadline; then at most one create, event batch and completion per game, none sent twice                                                                        |
| Sentry calls bounded                                       | frontend: an outage sends no error; the throttle allows 10 events per hour per level, one per key; recorder drops report once                                                                       |
| 429 with `Retry-After`                                     | frontend: no request before the deadline, on `POST /games` and on an event batch                                                                                                                    |
| Kill switch (`replay_enabled`, `REPLAY_RECORDING_ENABLED`) | frontend: zero recorder work, no replay row queued or sent, lifecycle rows still go. backend: replay rows dropped with a 2xx, lifecycle kept; the env flag reads as `enabled: false` in the catalog |
| Sample rate                                                | frontend: 0 % uploads lifecycle and keep-list rows only, 100 % the full replay, no catalog entry means 10 %. backend: the catalog serves the rate as set                                            |
| Server-side caps                                           | backend: the event and byte caps cut a clean prefix by index, answer 2xx so the device drains, report to Sentry once per game type per hour, and every game's cap is bounded                        |
| 90 % storage budget                                        | backend: every game's sample rate goes to 0 at 90 % of the replay budget or of the database plan, and not before                                                                                    |
| Oversized event                                            | frontend: a chunkable event is split whole and in order; one that cannot be split is dropped and reported, never stubbed or truncated                                                               |

Both files run in the existing CI jobs (`npx jest`, `pytest tests/`). The mutation check of a test is the change to production code that must make it fail; it is listed in the table at the top of each file. Where a safeguard already has a strong test (for example `replayDial.integration.test.ts`, `test_replay_dial.py`, `test_replay_caps.py`), the suite re-checks it through the public API and names that test, so the suite is the one place to look.

---

## JS Bundle Size Guardrail

> **Epic 2b — Issues #556 / #581** | Implemented: 2026-04-18 | Updated 2026-10-10 (#2829). Current limits are in [Enforced budgets](#enforced-budgets).

### Hard limit

The current enforced numbers (JS limit, warn threshold, packaged-assets limit, all-games ceiling) are in the [Enforced budgets](#enforced-budgets) table above. The JS limit is **8 MiB (`--max-js 8388608`)** on the store-config bundle `dist/index.android.bundle`; `bundlesize2` also runs against the `"bundlesize"` config in `frontend/package.json` (`"8 mB"`, which it reads as 8 MiB) but that step is non-blocking. "MB" in this doc means 1,048,576 bytes unless it says otherwise.

**What is measured.** CI builds the file with `npx expo export:embed --platform android --dev false` and no `--bytecode` flag, so it is **minified JavaScript, before Hermes compiles it to bytecode**. It is not a Hermes bytecode budget. Gradle compiles the JS to bytecode later in the release build, and the bytecode is larger: the number tracks what ships closely but not exactly. For example, the minifier escapes every non-ASCII character in the translations as `\uXXXX`, which adds about 240 KB to the measured file but nothing to the bytecode.

**Real bytecode, for context (historical).** On 2026-09-30 the bytecode for the 7.27 MB bundle below was 9,351,141 bytes (8.92 MiB), measured with `hermesc -O -emit-binary` from `node_modules/hermes-compiler`; on 2026-10-10 the 7.65 MB bundle gave 9.4 MB the same way. Gradle passes different flags, so do not quote either as the shipped size; read it from a built APK/IPA. If the limit is ever re-based on bytecode, start from a measured Gradle build.

**History.**

- 4.5 MB: baseline when the guardrail was added (#556 / #581). The first limit was 5.0 MB.
- 5.5 MB: limit raised for `react-native-svg` and the Classic card deck (#688).
- 6.0 MB: limit raised for Expo SDK 56 and new games (#1977).
- 8.0 MB: limit raised for `@sentry/react-native` 7 → 8 (#1965).
- **5.90 MiB → 5.68 MiB store JS (2026-11-14, #3843).** Icon fonts subset; the full glyph maps (230,092 B of JS) left the bundle. Limits unchanged.
- **All-games ceiling 8.5 MiB (2026-12-08, #4141).** Raised for the Yacht Expert win-chance tables (#4126); temporary, store limit unchanged; #3820 brings it back to 8 MiB.
- **All-games ceiling 8.25 MiB (2026-11-13, #3791).** Temporary, store limit unchanged; #3820 brings it back to 8 MiB.
- **8.0 MiB kept, meaning changed (2026-10-10, #2829).** The store bundle is 6.24 MiB after #2830 and #2832; 8 MiB now guards the 7.11 MiB all-games ceiling that the premium release will reach, with a 6.75 MiB warning on the store bundle and a 4 MiB packaged-assets limit. See [Enforced budgets](#enforced-budgets).
- **7.74 MB → 7.27 MB (2026-09-30, #2869).** The bundle had reached 7.74 MB (8,114,007 bytes), 280 KB under the limit, before the premium client work (`expo-iap`, the five premium games made visible). Two behaviour-preserving changes cut 483 KB and left **752 KB of headroom** (769,634 bytes):

| Change                                                                                                                                                                                | Bundle after              | Saved  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------ |
| Baseline (`dev` at e5bb82b2)                                                                                                                                                          | 8,114,007 B (7.74 MB)     | –      |
| Yacht oracle table: delta + zigzag + byte planes before zlib (`frontend/src/game/yacht/oracle/tableCodec.ts`). Values bit-identical, pinned by `pinnedEV.test.ts`.                    | 7,828,231 B (7.47 MB)     | 279 KB |
| Sudoku puzzle banks shipped packed (`puzzleBanks.generated.ts`, from `tools/generators/pack-sudoku-puzzles.ts`). JSON stays the source of truth; `puzzleBanks.test.ts` pins equality. | **7,618,974 B (7.27 MB)** | 204 KB |

The final row is CI's exact command with `--reset-cache`. The earlier rows were built with `--sourcemap-output` as well, which adds about 100 bytes (see below).

### Measuring and analysing the bundle

Build the bundle as CI does, with a source map added, then run the analysis script (from `frontend/`):

```bash
mkdir -p dist
EXPO_PUBLIC_API_URL=https://games-api.buffingchi.com EXPO_PUBLIC_TEST_HOOKS=0 \
  npx expo export:embed --platform android --dev false \
  --entry-file "$(node -e "require('expo/scripts/resolveAppEntry')" . android absolute | tail -n 1)" \
  --bundle-output dist/index.android.bundle \
  --assets-dest /tmp/assets \
  --sourcemap-output dist/index.android.bundle.map
stat --printf="%s\n" dist/index.android.bundle   # CI's number, plus ~100 B (below)
node scripts/analyze-bundle.mjs 25               # top 25 contributors
```

`--sourcemap-output` appends a `//# sourceMappingURL=index.android.bundle.map` line, which adds about 100 bytes (95 on the 7.27 MB bundle). Leave it off, and add `--reset-cache`, to reproduce CI's figure to the byte. `scripts/analyze-bundle.mjs` runs `source-map-explorer` and groups mapped code by npm package, or by directory for app code. Metro emits JSON modules (translations, puzzle data, icon glyph maps) without source mappings, so `source-map-explorer` lumps them into "[unmapped]". The script finds those modules in the bundle text and labels them instead. `dist/` is gitignored; delete it when you're done, since the map is about 20 MB.

**Top contributors after #2869 (historical: 2026-09-30, all 12 games, 7.27 MB, before #2830 and #2832):**

| #   | Contributor                                                                      | KB    | Share |
| --- | -------------------------------------------------------------------------------- | ----- | ----- |
| 1   | JSON: translations (13 locales × 19 namespaces)                                  | 840.5 | 11.3% |
| 2   | npm: react-native-reanimated                                                     | 739.0 | 9.9%  |
| 3   | src/game/yacht/ (oracle table 599 KB)                                            | 618.5 | 8.3%  |
| 4   | npm: react-native                                                                | 566.0 | 7.6%  |
| 5   | npm: @sentry/conventions                                                         | 340.4 | 4.6%  |
| 6   | npm: @sentry/core                                                                | 339.6 | 4.6%  |
| 7   | npm: @sentry/react-native                                                        | 295.7 | 4.0%  |
| 8   | npm: @shopify/react-native-skia                                                  | 264.6 | 3.6%  |
| 9   | JSON: icon glyph maps (@expo/vector-icons MaterialCommunityIcons, MaterialIcons) | 225.4 | 3.0%  |
| 10  | Bundle glue, license comments, whitespace                                        | 203.4 | 2.7%  |
| 11  | npm: react-native-gesture-handler                                                | 187.8 | 2.5%  |
| 12  | src/game/sudoku/ (packed banks 155 KB)                                           | 165.4 | 2.2%  |
| 13  | npm: @sentry/replay                                                              | 123.6 | 1.7%  |
| 14  | npm: react-reconciler                                                            | 111.3 | 1.5%  |
| 15  | [no source] (Metro prelude and polyfills)                                        | 110.1 | 1.5%  |
| 16  | npm: @sentry/browser                                                             | 101.8 | 1.4%  |
| 17  | npm: react-native-svg                                                            | 101.8 | 1.4%  |
| 18  | npm: expo                                                                        | 92.8  | 1.2%  |
| 19  | JSON: other data (Mahjong layouts and other game data)                           | 91.1  | 1.2%  |
| 20  | npm: react-native-worklets                                                       | 90.5  | 1.2%  |

Sentry packages together (`conventions`, `core`, `react-native`, `replay`, `browser`, `browser-utils`, `feedback`, `react`) came to about 1.3 MB then. #2832 has since removed about 190 KB of that (replay and feedback); see [Sentry JS cost (#2832)](#sentry-js-cost-2832).

### Options not taken (yet)

These were looked at for #2869 and left alone, either because they wouldn't reduce the shipped size or because they need an owner decision:

- **Inlining Sentry's attribute-name constants at build time** (341 KB). Sentry imports about 25 string constants from `@sentry/conventions/attributes`, a 340 KB module that Metro can't tree-shake. A Babel plugin that replaced them with their values was built and measured for #2869, then dropped: it couples the build to a transitive Sentry package, and the owner declined it.
- **Lazy-loading game screens and engines.** Native Metro doesn't split bundles: a lazy `require` or `React.lazy` still puts the module in `index.android.bundle`. It only defers evaluation. The screens are already lazy for startup (see _Lazy Loading Decision_ above).
- **Keeping non-active translations out of the bundle.** Every offered locale is reachable through `import()` in `src/i18n/localeLoaders.ts`, and native Metro bundles every `import()` target. (The locales a store build does not offer at all are a different case and are stubbed out at bundle time, #3150: see `frontend/metro/storeBundle.js`.) Moving translations out would mean downloading them (breaks offline play) or shipping them as native assets read at runtime (new native-asset code path). Not worth it while there's headroom.
- **Minifier `ascii_only: false`.** Would cut ~240 KB from the measured file by writing translations as UTF-8 instead of `\uXXXX` escapes. It doesn't change the Hermes bytecode, so it would only move the metric. If we do it, it should come with measuring real bytecode instead (below).
- **Measure Hermes bytecode in CI** (`expo export:embed --bytecode`, or the `.hbc` from the Gradle build) so the guardrail tracks what ships. The limit would need re-basing (see "Real bytecode" above), which is an owner decision.
- **Icon glyph-map subset** (225 KB). Done in #3843: `createIconSet` over subset fonts and glyph maps (`src/components/icons/`); every icon name is now a typed literal, so `tsc` rejects one that is not in the subset.
- **Expo experimental tree shaking** (`EXPO_UNSTABLE_TREE_SHAKING`). Could trim Sentry's tracing code, which we don't use (replay and the web feedback widget are already stubbed by the supported #2832 options), but it changes how every module is bundled and has to be set in the Gradle and Xcode Cloud builds too. Not measured.
- **Deleting hidden-game code from store builds beyond their screens.** #2830 stubs the hidden screens and drops their assets; small shared modules (i18n namespaces, scorecards, the Star Swarm engine reached through shared screens) remain. See _Store build: hidden premium exclusion_ above.
- **Raising the limit.** Not needed now. If it is later, record the owner's approval and the reason here, following _Updating the limit_ below.

### Updating the limit

When a deliberate size increase is approved (e.g. a new game or major feature, or un-hiding premium games), update everything that carries the number, in the same PR as the size-increasing change so reviewers see them together:

1. The `android-bundle-check` flags in `.github/workflows/ci.yml`: `--max-js`, `--warn-js`, `--max-assets`, `--warn-assets` (store step) and `--max-js` (all-games step), plus the budget comment block above them.
2. `frontend/package.json`: the `"bundlesize"` `maxSize` field.
3. `BASELINE_BYTES` and the "Delta vs ... baseline" label in the PR-comment step, and the numbers in this doc.

Record the owner's approval and the reason in the history list above. Un-hiding the premium games removes `metro/storeBundle.js` exclusions for the store build and will fail the 4 MiB assets limit by design (27.4 MiB all-games assets): re-budget deliberately.

### PR comment

Every pull request receives an automated comment from `android-bundle-check` with the store-config JS bundle size, packaged-asset size and file count, each with its limit, and the JS delta vs the 5.55 MiB store baseline (`BASELINE_BYTES=6544825`, 2026-10-10; it was a stale 4.5 MB before #2829). No action is needed unless the delta is large or a hard limit is breached.

For new game additions specifically, the reviewer checklist in [`docs/GAME-CONTRACT.md` — Size Budget](GAME-CONTRACT.md#size-budget) requires the delta to stay ≤ 200 KB.

### WebP icon enforcement

A separate CI gate in `test-frontend` (`assetTransparency.test.ts`) asserts that no raw PNGs exist in the icon subdirectories under `frontend/assets/`. Convert a new PNG to WebP (for example with `sharp` or `cwebp`) before staging it. No directory is exempt since #3698 removed the Cascade `*-baked/` sprites and the local `source-icons/` inputs.

---

## Historical Measurements (2026-04)

The sections from _JS Bundle Baseline_ to _Lazy Loading Decision_ are snapshots from April 2026 (Epic 2a, Expo SDK 55, all games visible, before the WebP conversion, R8 and the store-build exclusion). They are kept for the record. **Do not quote their numbers as current;** use [Store Size: Current Budgets and Measurements](#store-size-current-budgets-and-measurements). Where a finding has since been acted on, the section says so.

---

## JS Bundle Baseline

> **Historical (2026-04-15)** | Epic 2a — Story #527 | Expo SDK 55 / Hermes / Android, all games, pre-WebP | No code changes in this section. Superseded by the current section above.

### Methodology

```bash
cd frontend
npx expo export --platform android --source-maps --output-dir dist-android-sourcemap
# source-map-explorer cannot parse .hbc directly; source map parsed manually for module breakdown
```

The Android export produces a single Hermes bytecode file. Module sizes below are estimated from `sourcesContent` in the accompanying `.hbc.map` source map (13 MB). Sizes reflect unminified source. The April run reported **4.5 MB HBC** shipped on device. That figure is not comparable with later numbers: a 2026-10-10 `hermesc -O -emit-binary` compile of a 7.65 MB minified bundle gave 9.4 MB, and the Gradle build passes different flags. Take Hermes bytecode size from a built APK/IPA (see the native checklist), not from this table.

### Bundle totals

| Component (2026-04-15)                        | Size        |
| --------------------------------------------- | ----------- |
| JS bundle (Hermes bytecode, shipped)          | **4.5 MB**  |
| JS bundle (source content in map, unminified) | 8.3 MB      |
| Bundled assets (images, fonts, JSON)          | **74.8 MB** |
| **Total on-device (JS + assets)**             | **~79 MB**  |

### JS module breakdown (top packages by source size)

| Package                           | Source size | % of JS | Notes                                                          |
| --------------------------------- | ----------- | ------- | -------------------------------------------------------------- |
| `react-native`                    | 2,364 KB    | 27.8%   | Framework — unavoidable                                        |
| `react-native-reanimated`         | 837 KB      | 9.8%    | Animation worklets                                             |
| `@sentry/core`                    | 765 KB      | 9.0%    | ⚠️ See Sentry note below                                       |
| `@sentry/react-native`            | 413 KB      | 4.8%    | ⚠️                                                             |
| `react-reconciler`                | 377 KB      | 4.4%    | React runtime                                                  |
| `matter-js`                       | 366 KB      | 4.3%    | Cascade native physics (Android/iOS) — expected, not removable |
| `@shopify/react-native-skia`      | 307 KB      | 3.6%    | GPU canvas for Cascade                                         |
| `@sentry-internal/replay`         | 299 KB      | 3.5%    | ⚠️ Session replay SDK                                          |
| `react-native-gesture-handler`    | 263 KB      | 3.1%    | Input handling                                                 |
| `@sentry/browser`                 | 213 KB      | 2.5%    | ⚠️                                                             |
| `@react-navigation/core`          | 158 KB      | 1.9%    | Navigation                                                     |
| `@react-native/virtualized-lists` | 152 KB      | 1.8%    | RN list components                                             |
| `@sentry-internal/browser-utils`  | 135 KB      | 1.6%    | ⚠️                                                             |
| `expo`                            | 123 KB      | 1.4%    |                                                                |
| `@sentry/react`                   | 103 KB      | 1.2%    | ⚠️                                                             |
| `react-native-screens`            | 97 KB       | 1.1%    |                                                                |
| `react-native-worklets`           | 97 KB       | 1.1%    | Reanimated worklets                                            |
| `i18next`                         | 81 KB       | 0.9%    | Internationalization                                           |
| `@sentry-internal/feedback`       | 76 KB       | 0.9%    | ⚠️ Feedback widget SDK                                         |
| `@sentry-internal/replay-canvas`  | 32 KB       | 0.4%    | ⚠️                                                             |
| `[app code]`                      | ~260 KB     | ~3.1%   | All game screens, engines, shared infrastructure               |
| **Total mapped**                  | **8.3 MB**  | 100%    |                                                                |

### Findings

**⚠️ Sentry accounted for ~2.0 MB (24.5%) of summed `sourcesContent`** (2026-04-15 build, 8.3 MB of unminified source text taken from the source map) across eight packages: `@sentry/core`, `@sentry/react-native`, `@sentry-internal/replay`, `@sentry/browser`, `@sentry-internal/browser-utils`, `@sentry/react`, `@sentry-internal/feedback`, `@sentry-internal/replay-canvas`. That 24.5% is a share of raw source-map `sourcesContent`, with that build's SDK version. It is not installed size and not shipped bytes. Current numbers with their denominators are in [Sentry JS cost (#2832)](#sentry-js-cost-2832): on 2026-10-10 Sentry was 18.12% of the minified bundle (16.73% of `sourcesContent`) before, and Replay and the web Feedback widget have since been stubbed out of the bundle. BC Arcade does **not** initialize `Sentry.replayIntegration()`; Session Replay is not an active runtime data flow. In-app feedback uses `Sentry.captureFeedback`, not the web feedback widget. See [FEEDBACK-OBSERVABILITY.md](FEEDBACK-OBSERVABILITY.md).

**`matter-js` (366 KB) is active and expected.** Cascade's native engine (`engine.native.ts`) uses matter-js for polygon body physics on Android and iOS. `@dimforge/rapier2d-compat` (Rapier2D) is the web-only engine — it does **not** appear in the Android bundle. Metro's `.native.ts` platform resolution routes correctly.

**`@dimforge/rapier2d-compat` is absent from the Android bundle.** The `.native.ts` extension on `frontend/src/game/cascade/engine.native.ts` causes Metro to select the native engine (matter-js) on Android. Rapier2D is web-only and adds zero weight to the Android build.

**Pachisi has been removed from the codebase (#550).** All `src/game/pachisi/`, `src/components/pachisi/`, `src/screens/PachisiScreen.tsx`, and backend routes were deleted. The Android bundle is unaffected.

**App code is ~260 KB (~3.1%) of JS.** All five game engines, screens, shared infrastructure, and i18n strings together are a small fraction of the total. JS bundle size is not where the size problem lives — assets are.

**The 74.8 MB of bundled assets dominate.** See [Asset Inventory](#asset-inventory) for breakdown. Converting `fruit-icons/` + `celestial-icons/` (62.9 MB PNG) to WebP was the highest-ROI action available. **Done:** 256 px thumbnails and palette sprites in #2833 (see [Images (#2833)](#images-2833)); the hidden-game assets are also excluded from store builds (#2830).

---

## Build Configuration Baseline

> **Historical (2026-04-15)** | Epic 2a — Story #528 | Sources: `gradle.properties`, `android/app/build.gradle`. **R8 and resource shrinking were OFF in this snapshot and have been ON since #554;** the verified current state is in _Safeguards already in place_ above.

### Configuration as of 2026-04-15

| Setting                | Current state                       | Source                                                                                                |
| ---------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Store format**       | **AAB**                             | Confirmed by user — manually uploaded to Google Play Console internal track                           |
| **ABI split**          | Active via AAB                      | Play delivers per-ABI slices automatically from AAB                                                   |
| **ABIs built**         | armeabi-v7a, arm64-v8a, x86, x86_64 | `gradle.properties:31` — all four ABIs compiled                                                       |
| **R8 / minify**        | **OFF**                             | `build.gradle:69` — `enableMinifyInReleaseBuilds` defaults to `false`; not set in `gradle.properties` |
| **Resource shrinking** | **OFF**                             | `build.gradle:124-125` — `enableShrinkResourcesInReleaseBuilds` defaults to `'false'`; not set        |
| **Legacy packaging**   | `false`                             | `gradle.properties:62` — native libs not compressed in APK/AAB (correct)                              |
| **Hermes**             | Enabled                             | `gradle.properties:42` — `hermesEnabled=true`                                                         |
| **New Architecture**   | Enabled                             | `gradle.properties:38` — `newArchEnabled=true`                                                        |
| **PNG crunching**      | Enabled in release                  | `gradle.properties:26` — `android.enablePngCrunchInReleaseBuilds=true`                                |
| **WebP support**       | Enabled (static)                    | `gradle.properties:53-54` — `expo.webp.enabled=true`; animated WebP disabled                          |
| **GIF support**        | Enabled                             | `gradle.properties:50` — `expo.gif.enabled=true`                                                      |

### Status of the April recommendations

Resolved or superseded; verified on 2026-10-10.

| April item                                    | Status                                                                                                                                                                           |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enable R8 and resource shrinking              | Done (#554): `android.enableMinifyInReleaseBuilds=true`, `android.enableShrinkResourcesInReleaseBuilds=true`                                                                     |
| PNG crunching / WebP conversion               | Crunching still on; WebP and palette re-encode done in #2833; CI test enforces WebP icons                                                                                        |
| ABIs: all four built, Play strips per install | Unchanged and still correct                                                                                                                                                      |
| Table of approximate native library sizes     | Removed: they were estimates from published benchmarks. Real numbers are an owner task, see [Native and Store Artifact Sizes](#native-and-store-artifact-sizes-not-yet-measured) |

---

## Asset Inventory

> **Historical (2026-04-15)** | Epic 2a — Story #529. Sizes, file counts and the "Bundled?" column are as of April, before #2830 and #2833. The current directory map and rules are in [ASSETS.md](ASSETS.md). New games still add their directories here (see [`GAME-CONTRACT.md`](GAME-CONTRACT.md)).

### Directory map

| Directory                                       | Size         | Files    | Bundled?      | Owner / Purpose                                                                                                                                   |
| ----------------------------------------------- | ------------ | -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assets/source-icons/cosmos/`                   | 85.6 MB      | 12 PNG   | No            | Pipeline input for `npm run process-assets`. Deleted in #3692 / #3698 (the script is gone).                                                       |
| `assets/source-icons/fruits/`                   | 76.8 MB      | 12 PNG   | No            | Pipeline input, same as above. Deleted.                                                                                                           |
| `assets/celestial-icons/`                       | 36.8 MB      | 12 PNG   | **Yes**       | Cosmos theme UI icons. Deleted in #3698 (was imported in `src/theme/fruitSets.ts`).                                                               |
| `assets/fruit-icons/`                           | 26.1 MB      | 12 PNG   | **Yes**       | Fruits theme UI icons. Deleted in #3698 (was imported in `src/theme/fruitSets.ts`).                                                               |
| `assets/logo.png`                               | 7.1 MB       | 1 PNG    | **Yes**       | App logo. Imported in `src/components/shared/AppHeader.tsx`.                                                                                      |
| `assets/adaptive-icon.png`                      | 7.1 MB       | 1 PNG    | Platform only | Android adaptive icon (`app.json`). Identical file to `logo.png`.                                                                                 |
| `assets/icon.png`                               | 7.1 MB       | 1 PNG    | Platform only | App icon (`app.json`). Identical file to `logo.png`.                                                                                              |
| `assets/cosmos-baked/`                          | 1.2 MB       | 12 PNG   | **Yes**       | Cosmos game pieces. Deleted in #3698 (was imported in `src/theme/useFruitImages.ts`, also deleted).                                               |
| `assets/fruits-baked/`                          | 1.0 MB       | 12 PNG   | **Yes**       | Fruits game pieces. Deleted in #3698 (was imported in `src/theme/useFruitImages.ts`, also deleted).                                               |
| `assets/*.png` (Android icons, splash, favicon) | ~0.2 MB      | 4 PNG    | Platform only | App store / launcher assets.                                                                                                                      |
| Hearts                                          | —            | —        | No            | No dedicated asset directory — lobby card uses Unicode ♥ emoji; all card rendering is programmatic.                                               |
| `src/game/sudoku/puzzles.json`                  | ~261 KB      | 1 JSON   | **Yes**       | Sudoku puzzle bank — 3 000 unique-solution puzzles (1 000 per difficulty). ~60 KB gzipped over the wire. Imported by `src/game/sudoku/engine.ts`. |
| Sudoku (lobby card)                             | 2.6 KB       | 1 WebP   | **Yes**       | Lobby card art `assets/home/sudoku-tile.webp` since #4011 (was the 🧩 emoji); the board and cells are programmatic.                               |
| **Repo total**                                  | **249.1 MB** | 83 files |               |                                                                                                                                                   |
| **Bundled game assets**                         | **~72 MB**   |          |               | `celestial-icons` + `fruit-icons` + `logo` + `*-baked` + JSON                                                                                     |
| **Not bundled (pipeline inputs)**               | **162.4 MB** |          |               | `source-icons/` — needed locally, not shipped                                                                                                     |

### Asset pipeline and two-tier images (removed in #3698)

This section described the Cascade sprite pipeline (`source-icons/` to `npm run process-assets` to `*-baked/`) and its two image tiers (UI icons and baked game pieces). Both tiers, the pipeline and its scripts are gone: the pieces (22 since #3920) are drawn in code (`frontend/src/game/cascade/art/`, [Cascade code-drawn art](#cascade-code-drawn-art-3698)). The directory table above is the April state, kept for the record; `source-icons/`, `celestial-icons/`, `fruit-icons/`, `cosmos-baked/` and `fruits-baked/` no longer exist.

### Findings and flags for Epic 2b (status as of 2026-10-10)

| #   | April finding                                                                                 | Status                                                                                                                                                       |
| --- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `celestial-icons/` + `fruit-icons/` = 62.9 MB of large PNGs bundled                           | Done. WebP (earlier) and 256 px thumbnails (#2833); the 24 bundled-icon files are now about 0.62 MB. The masters were later deleted with the sprites (#3698) |
| 2   | `source-icons/` lives under `frontend/assets/`                                                | Not bundled (Metro ignores unreferenced files). Pipeline inputs and their location are described in [ASSETS.md](ASSETS.md#directory-map)                     |
| 3   | `adaptive-icon.png`, `icon.png`, `logo.png` are identical 7.1 MB files; `logo.png` is bundled | The store bundle now packages `logo.png` at 37.6 KB (2026-10-10). `icon.png` (491 KB) and `adaptive-icon.png` are platform-only                              |
| 4   | `pumpkin` and `milkyway` are imported but unused (~6.7 MB)                                    | Done in #2833; the files went in #3698                                                                                                                       |
| 5   | `cosmos-baked/milkyway.png` referenced?                                                       | Moot; same change as 4                                                                                                                                       |

### Not orphaned (corrects Epic 2a assumption)

The epic listed `/celestial_images/` as "suspected dead weight." Investigation found:

- The actual paths were `celestial-icons/` and `cosmos-baked/` (not `celestial_images/`).
- Both were actively imported and in use at the time; both were deleted in #3698.
- A third set (`source-icons/cosmos/`) was the pipeline input; it was deleted with the pipeline.

---

## Per-Game Size Budget, Standalone Criteria, and Pachisi Decision

> **Epic 2a — Story #530** | Authored: 2026-04-15 | The per-game budget and standalone criteria are **current policy**. The "Baseline recap" and Cascade numbers are April snapshots.

### Baseline recap (2026-04-15, historical)

| Metric (2026-04-15)                  | Measured value                                 |
| ------------------------------------ | ---------------------------------------------- |
| Total on-device (JS + assets)        | ~79 MB                                         |
| JS bundle (Hermes, shipped)          | 4.5 MB                                         |
| Bundled assets                       | 74.8 MB                                        |
| Cascade game assets (images + JSON)  | ~65 MB PNG (~15 MB target after WebP, Epic 2b) |
| Yacht / Blackjack / 2048 game assets | **0 MB** — fully code-rendered                 |
| Cascade JS contribution              | ~60 KB (source)                                |
| Other games JS contribution (each)   | ~20–40 KB (source)                             |

### Per-game size budget

Three of the four shipped games (Yacht, Blackjack, 2048) contribute **zero game-specific assets** — their game state is rendered in code. Cascade is the sole asset-heavy game, and its footprint is driven by a two-theme image set that will be addressed separately in Epic 2b.

Based on this baseline the standard budget for new games is:

| Component                | Budget          | Notes                                                                       |
| ------------------------ | --------------- | --------------------------------------------------------------------------- |
| **Game-specific JS**     | < 100 KB source | Current games: 20–65 KB each — budget is generous                           |
| **Game-specific assets** | **≤ 5 MB**      | Per game, after optimisation (WebP, appropriate resolution)                 |
| **Combined per-game**    | **≤ 5.1 MB**    | Shared assets (logo, fonts, navigation icons) are excluded from this budget |

**What "game-specific assets" means:** Images, sounds, fonts, and data files that are only required by a single game and would not exist if that game were removed. Shared infrastructure (app logo, navigation icons, i18n strings) is excluded.

**Why 5 MB:** A single-theme casual game with 12–15 game piece images at appropriate display resolution (WebP, ~200×200 px, ~20–40 KB each) lands at ~0.5–0.6 MB per theme. Even a two-theme game is well under 5 MB. This leaves room for additional assets (backgrounds, overlays, sound effects) while keeping growth bounded.

**What 5 MB enables comfortably:**

- Card games, dice games, puzzle games (code-rendered): trivially under budget
- A single-theme image game (12 pieces, WebP): ~0.5–1 MB
- A two-theme image game (24 pieces, WebP): ~1–2 MB
- A game with short ambient audio clip (~30s, compressed OGG/AAC): 1–3 MB

### Cascade grandfathering

Cascade is grandfathered above the 5 MB budget. It predates this policy and carries significant asset weight for legitimate design reasons (two full image themes). Its current footprint and Epic 2b reduction target:

| State                       | Asset size | Notes                                                                                                         |
| --------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------- |
| Current (PNG)               | ~65 MB     | fruit-icons/ + celestial-icons/ + baked sets                                                                  |
| Target after Epic 2b (WebP) | ~10–15 MB  | Estimated 70–80% PNG-to-WebP reduction                                                                        |
| Optimisation opportunities  |            | Remove pumpkin + milkyway reserved imports (~6.7 MB); convert logo.png to purpose-sized WebP (~0.5 MB target) |

Cascade's larger footprint is tracked separately in Epic 2b and does not set a precedent for future games.

**Update (2026-10-10, #2833).** Cascade's bundled images are now 1,292,783 B across 44 files (the April "~65 MB" and "~10–15 MB target" are superseded), and Cascade is a hidden game, so none of it ships in a store build today (#2830). JS and audio were not re-assessed against this budget.

### Audio strategy

The April placeholder here assumed no game had offline audio. That is no longer true: the all-games build packages 45 sounds (22,211 KB on 2026-10-10), of which the store build keeps 19 SFX files (567.0 KB). BGM format, bitrate, per-track budgets and engine choice are owned by epic #1779 and #1787 and the budgets live in [ASSETS.md](ASSETS.md#size-budgets). The standalone-app audio threshold below (> 3 MB game-specific audio) still applies to new games.

### Standalone game criteria

A game must be built as a standalone app if it meets **any** of the following thresholds. A game that approaches but does not meet these thresholds should still be reviewed before development begins.

| Criterion                                                   | Threshold                                                    | Reason                                                                                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Game-specific assets after optimisation                     | **> 20 MB**                                                  | Directly drives download size and install growth beyond reasonable suite overhead                                                   |
| Game requires a unique native library                       | **Any**                                                      | Each native `.so` adds 5–15 MB per ABI to the binary; libraries not shared with other suite games are unjustifiable in a shared app |
| Game-specific audio                                         | **> 3 MB**                                                   | Indicates a soundtrack-level audio investment that belongs in a dedicated product                                                   |
| Requires a native rendering engine not already in the suite | **Any** (e.g., 3D via React Native Three Fiber, GPU shaders) | New GPU/rendering native libs dominate binary size                                                                                  |

**Evaluation process for a proposed new game before development begins:**

1. Estimate asset requirements (themes × pieces × resolution × format)
2. Estimate audio requirements (track count, length, format)
3. Identify any required native libraries not already in `frontend/package.json`
4. If any standalone threshold is met → build as a separate app
5. If assets are 10–20 MB (approaching threshold) → bring to team for review before starting
6. Document the evaluation result in the game's design document and `GAME-CONTRACT.md` checklist

### Arcade shooter evaluation (worked example)

A vertical arcade shooter is listed as a potential future paid game. Evaluated against the criteria above:

| Requirement                                           | Estimate                 | Budget impact                |
| ----------------------------------------------------- | ------------------------ | ---------------------------- |
| Sprite sheet (player, enemies, bullets, explosions)   | 5–15 MB                  | ~5–15 MB                     |
| Background parallax layers                            | 2–5 MB                   | ~2–5 MB                      |
| Audio (theme music + sound effects)                   | 3–8 MB                   | ~3–8 MB                      |
| Particle systems                                      | Code-rendered, no assets | ~0 MB                        |
| Potential native library (GPU particles, 3D elements) | 8–15 MB per ABI          | Standalone trigger           |
| **Estimated total**                                   | **10–38 MB**             | **Likely exceeds threshold** |

**Provisional verdict:** An arcade shooter almost certainly exceeds the 20 MB asset threshold and may require a unique native rendering library. **Build as a standalone app if pursued.** Confirm this evaluation against the actual design spec before development begins.

### Pachisi decision

**Status: Resolved — removed in #550.**

Pachisi was removed from the codebase (Path A). All frontend directories (`src/game/pachisi/`, `src/components/pachisi/`, `src/screens/PachisiScreen.tsx`), the backend router, and DB seed row were deleted. The Android bundle is unaffected.

---

## Lazy Loading Decision

> **Epic 2a — Story #557** | Implemented: 2026-04-18 | Expo SDK 55 / Hermes / Android + iOS. The decision stands. The measurement instructions in the original write-up referred to a `[cold-start] HomeScreen ready` log line that **no longer exists**; they were replaced on 2026-10-10 by [Startup, navigation, and runtime (#2834)](#startup-navigation-and-runtime-2834).

### Methodology

The JS-side start time is captured in `src/utils/appTiming.ts` at module load (the earliest reachable JS timestamp). `HomeScreen` reports the delta to its first `useEffect` as the Sentry distribution `cold_start_ms`; it no longer writes a log line, so `adb logcat | grep cold-start` and the Xcode Console filter find nothing. The commands to measure cold start, navigation and memory on release builds (Android and iOS), and the A/B protocol, are in [Startup, navigation, and runtime (#2834)](#device-profiling-procedure). Local release builds need `-PALLOW_DEBUG_SIGNED_RELEASE=true` and are debug-signed: never upload or distribute them ([ANDROID-CI.md](ANDROID-CI.md)).

### Measurements

Cold-start timing via `performance.now()` instrumentation (`src/utils/appTiming.ts` + `HomeScreen` `useEffect`) was not capturable in the Expo Go dev-server environment (April 2026): Metro's own `lazy=true` bundle splitting loads `appTiming.ts` as a deferred chunk, so the timestamp is not set before `HomeScreen` mounts. The instrumentation is correct for a production build. No device numbers have been captured since either (still TBD, see the baseline table in the Startup section).

| Metric                                             | Platform      | Static imports (baseline) | Lazy imports        | Notes                                          |
| -------------------------------------------------- | ------------- | ------------------------- | ------------------- | ---------------------------------------------- |
| Cold-start: JS start → HomeScreen ready            | Android       | not captured              | not captured        | Expo Go dev server — see above                 |
| Cold-start: JS start → HomeScreen ready            | iOS           | not captured              | not captured        | Expo Go dev server — see above                 |
| Navigation → lazy screen (tab): first visit        | iOS simulator | no spinner                | brief spinner       | Correct — module loads once, cached thereafter |
| Navigation → lazy screen (tab): repeat visit       | iOS simulator | no spinner                | no spinner          | Correct — cached module renders synchronously  |
| Navigation → `Twenty48Screen` (stack): every visit | iOS simulator | no spinner                | **visible spinner** | ⚠️ See stack-screen finding below              |

### Stack-screen spinner finding

**Observed:** `Twenty48Screen` shows a visible loading spinner on every navigation, not just the first. This is because React Navigation unmounts stack screens when the user presses back — so on each return visit, React mounts a fresh component tree with a new `Suspense` boundary. Even though `React.lazy()` caches the resolved module, the new Suspense boundary evaluates it synchronously and should not flash in theory; in practice a brief spinner is visible in the dev build, likely exaggerated by Metro's dev-mode overhead.

**Risk in production:** In a production Hermes build (no Metro dev server), the cached lazy module resolves synchronously and the Suspense fallback should not render at all on repeat visits. This needs verification against a release build before ship.

**If the spinner persists in release:** convert `CascadeScreen`, `BlackjackBettingScreen`, `BlackjackTableScreen`, and `Twenty48Screen` back to static imports. Tab screens (`LeaderboardScreen`, `SettingsScreen`, `GameDetailScreen`) do not have this problem and can remain lazy regardless.

### Decision

**Lazy loading adopted** — `React.lazy()` applied to 7 non-initial screens: `CascadeScreen`, `BlackjackBettingScreen`, `BlackjackTableScreen`, `Twenty48Screen`, `LeaderboardScreen`, `GameDetailScreen`, `SettingsScreen`. `HomeScreen`, `GameScreen`, and `ProfileScreen` remain eager.

**Rationale:** Even if the Hermes cold-start delta is small (expected, per issue #557 notes: "Hermes bytecode already strips most parse-time cost"), lazy loading provides a structural benefit: module-level side-effects in game screens (Matter.js world setup, Skia canvas initialization, context providers) are deferred until the user navigates to those screens. This reduces work before `HomeScreen` is interactive regardless of parse-time savings.

**Implementation notes:**

- A `withSuspense` HOC wraps each lazy component at the `Screen` registration site, so the spinner is scoped to the navigating screen rather than replacing the entire app.
- `HomeScreen` and `GameScreen` (Yacht) are kept eager — they are the two most common landing destinations and must never show a spinner.
- `ProfileScreen` is kept eager as it is the initial screen of `ProfileStack` and is always pre-mounted when the tab bar renders.
- The `appTiming.ts` module (`src/utils/appTiming.ts`) remains in the codebase as timing infrastructure for future cold-start regression checks against release builds.
- **Follow-up (still open, now measurable):** verify the stack-screen spinner finding on a release build. `screen_mount_ms{screen}` and the tap-to-commit steps in the profiling procedure cover it; no device run has been done.

---

## Star Swarm native renderer (#2567)

Epic #2562 moved Star Swarm's native canvas off per-frame React state (#2198). The scene is one
Skia Picture recorded on the UI thread, and the HUD re-renders only when a value in it changes.
This section records what that bought on real hardware.

### How to measure

1. Use a release build against the pre-launch API: a Play test build via Gradle on a budget
   Android phone, and a TestFlight build via Xcode Cloud on an older iPhone. Dev builds run React
   in development mode and are not representative.
2. Open the Star Swarm dev panel (`DEV` button) and turn on _Frame readout_. How to read it is in
   [`TESTING.md`](TESTING.md#star-swarm-reading-the-frame-readout-2567).
3. Record the readout after about ten seconds in each scenario. Close the panel before reading.
   The legacy column comes from the dev panel's _Legacy renderer_ switch, which exists only in
   builds from before #2567 removed it (#2594 is the last). To re-measure it, build one of those.
   - **Wave 1 idle:** set wave 1, New Game, don't fire.
   - **Wave 5 boss:** set wave 5, New Game, hold fire.
   - **Wave 9 lightning:** set wave 9, New Game, trigger _lightning_, hold fire.
   - **Paused:** any wave, press pause.
4. Memory: with the Picture renderer, play for ten minutes and compare the app's memory at the
   start and end (Xcode's memory gauge, or Android Studio's profiler on a profileable build). It
   should stay flat. A steady climb means Pictures are not being released.

### Results

Numbers are `avg / p95 ms · commits/s`. Filled in from the owner's device runs. The last column
is the Picture renderer after the #2963 allocation cuts (below); measure it with a build from the
#2963 merge or later, the same way.

| Device               | Scenario         | Legacy renderer | Picture renderer | After #2963 |
| -------------------- | ---------------- | --------------- | ---------------- | ----------- |
| Budget Android (TBD) | Wave 1 idle      | —               | —                | TODO        |
| Budget Android (TBD) | Wave 5 boss      | —               | —                | TODO        |
| Budget Android (TBD) | Wave 9 lightning | —               | —                | TODO        |
| Budget Android (TBD) | Paused           | —               | —                | TODO        |
| Older iPhone (TBD)   | Wave 1 idle      | —               | —                | TODO        |
| Older iPhone (TBD)   | Wave 5 boss      | —               | —                | TODO        |
| Older iPhone (TBD)   | Wave 9 lightning | —               | —                | TODO        |
| Older iPhone (TBD)   | Paused           | —               | —                | TODO        |

Memory over ten minutes with the Picture renderer: — (Android), — (iPhone). After #2963: TODO
(Android), TODO (iPhone).

### Per-frame allocation (#2963)

After the Picture renderer landed, each frame still made a lot of short-lived garbage on the JS
thread (and the copy of the display list sent to the UI thread). #2963 removed most of it without
changing what is drawn or how the game plays:

- **Starfield.** The 95 stars never change after they are placed: three depth layers, each
  scrolling at its own speed, with a fixed opacity and no twinkle. `tickStarfield` used to copy
  all 95 star objects every frame, and `buildFrame` turned them into 95 circle ops (plus a
  background fill op), each with a template-literal key and an `rgba()` string. Now the stars and
  background are recorded once per canvas size into their own Pictures (one per depth layer, so
  the parallax is kept). The game loop advances one shared scroll clock, and each layer slides by
  its own offset on the UI thread, drawn twice (a canvas-height apart) so stars wrap at the bottom
  as before. `tickStarfield` now only advances the clock. A frame where only the stars move (the
  pre-wave countdown) publishes nothing. A wave-1 display list is 96 ops shorter (135 → 39).
- **Display list.** Colours are packed `0xAARRGGBB` numbers (`render/color.ts`). Alpha is stored
  as a byte (1/255 steps, where the old strings used 0.001 steps), which looks the same. Op `key`s
  are built only when `setDebugOpKeys(true)` is on (tests). Ops no longer copy a `rect` object
  into themselves with a spread, and the shared helpers (`carrierOps`, `buddyOps`,
  `upgradePickupOps`) append to the frame's list instead of returning their own.
- **UI-thread replay.** `drawFrame` no longer parses a colour string for every op of every frame.
  Its two paints and a colour cache are made once per runtime and kept on that runtime's
  `globalThis` (module state is not shared with the UI runtime, and what a worklet captures is a
  copy). Each polygon's `SkPath` is disposed after it is drawn. `sameHud` compares fields directly
  instead of calling `Object.keys`.
- **Engine tick.** A sub-tick with nothing to do hands back the same state and lists it was
  given. Map-then-filter passes are fused into one loop that keeps the input array when nothing
  changed (for example an empty bullet list). One pass in `tick()` works out the tick's alive
  roster, difficulty scale, boss-wave flag and Carrier armor (`TickCtx`). It is shared only with
  the sub-ticks that run before anything can change the roster, so every value is exactly what the
  old code computed at the same point. Tier stats are copied on first write instead of spread for
  every bullet. The reinforcement slot check compares coordinates directly instead of building a
  `Set` of strings. Nothing is pooled or mutated: the engine stays immutable, and the frame gate
  still compares by identity. The golden replay fixture is unchanged, and a raw (unrounded)
  per-tick state hash over seven seeded scenarios matched byte for byte before and after.

Jest micro-benchmarks (Node 22 under jest, this container, not a device — use them to compare
before and after, not as absolute numbers):

| Benchmark                                             | Before #2963               | After #2963                |
| ----------------------------------------------------- | -------------------------- | -------------------------- |
| `tick` × 10,000, seeded wave 9 (`tick.bench.test.ts`) | 6.97–7.26 s (≈700 µs/tick) | 6.25–6.96 s (≈630 µs/tick) |
| GC passes during those 10,000 ticks                   | 204                        | 178                        |
| `buildFrame` × 20,000, wave-9 state after 900 ticks   | 302 ms (15 µs/frame)       | 27 ms (1.4 µs/frame)       |
| `buildFrame` ops, seeded wave 1, all sprites loaded   | 135                        | 39                         |

The `buildFrame` "before" column leaves out the per-frame `tickStarfield` copy of 95 stars, which
#2963 also removed. To run the tick benchmark:
`cd frontend && STARSWARM_BENCH=1 node --expose-gc node_modules/.bin/jest src/game/starswarm/__tests__/tick.bench.test.ts`
(without `STARSWARM_BENCH=1`, CI runs a 500-tick smoke of it). The heap delta it prints is noisy
because the collector runs during the loop, so the GC pass count is the better signal.

Profiling the tick benchmark after #2963 shows that most of the remaining time goes into copying
whole `Enemy` objects (`{ ...enemy, … }`) in `tickFormation` and the `tickEnemies` per-ship map
(both in `engine/enemies.ts` since the #2988 split): about half of the self time under V8. That
is the next thing to look at.

The #2988 split itself is performance-neutral: the `Tuning` parameter is one object threaded
through the sub-ticks (no per-tick allocation), and the identity-preserving passes above are
unchanged (`mapKeep` / `mapFilterKeep` live in `engine/roster.ts`). An interleaved A/B of the
same benchmark (three rounds, `dev`'s `engine.ts` swapped in and out on the same loaded
container) measured 929–1022 µs/tick before the split and 824–892 µs/tick after it, with the GC
pass count unchanged (179 vs 179–180); on the idle container `dev` measured 632–721 µs/tick.

## Cascade renderer (#2960)

Before #2960 Cascade's RAF loop called `setScore`, `setPieces`, `setDangerRatio` and `setCanDrop` every frame, and the engine built a new pieces array per `getState()`, so the whole screen committed 60 times a second even with every piece asleep. Now the loop reads the engine into a reused state, publishes a packed frame to a shared value only when something drawn changed, and the board's Skia Picture records on the UI thread (see [games/cascade.md](games/cascade-decisions.md#rendering-2960)). A headless CanvasKit comparison of the old and new renderers on real engine states was pixel-identical; it ran on one thread, so device rendering is still unverified (owner follow-up, with the device numbers below).

React commits of the Cascade screen, counted with React's `Profiler` in `src/screens/__tests__/CascadeScreen.frames.test.tsx` (engine stand-in, one `act()` per frame, so each frame commits as it would on a device):

| Scenario (60 frames, 1 s at 60 Hz)                       | Before #2960 | After #2960 |
| -------------------------------------------------------- | -----------: | ----------: |
| Every piece asleep (settled board)                       |           60 |           0 |
| Pieces moving, danger and `canDrop` changing every frame |           60 |           0 |
| Score changes once, then holds (30 frames)               |           30 |           1 |

Per-frame cost after #2960: the engine read allocates nothing (`getState(into)`); a frame that changes allocates one `Float64Array` of 4 + 7 x pieces numbers (about 2.3 KB for a 40-piece board; 7 since #3697 added the grow-in scale) for the copy handed to the UI thread; a settled frame allocates nothing and publishes nothing. The post-physics pass skips bodies that stay asleep.

**Device numbers: owner follow-up.** Open the dev panel (`DEV`) during play; its _Frame_ line shows `avg / p95 ms · frames · commits/s` over the last second, counting every commit of the screen, `ScoreDisplay`'s alone included (dev builds only, like the panel: React runs in development mode there, so read the frame times as an upper bound and the commit counts as exact). Record a settled board and a 4-chain on a mid-range Android and an older iPhone:

| Device                  | Scenario      | avg / p95 frame ms | commits/s         |
| ----------------------- | ------------- | ------------------ | ----------------- |
| Mid-range Android (TBD) | Settled board | TODO               | TODO (expect < 2) |
| Mid-range Android (TBD) | 4-chain       | TODO               | TODO              |
| Older iPhone (TBD)      | Settled board | TODO               | TODO (expect < 2) |
| Older iPhone (TBD)      | 4-chain       | TODO               | TODO              |
| Mid-range Android (TBD) | 12-chain      | TODO (#4082)       | TODO              |
| Older iPhone (TBD)      | 12-chain      | TODO (#4082)       | TODO              |

**Big chains (#4082).** On a phone a 12-merge chain stalled the app for about a second. The likely cause was React, not physics: each merge called `setBursts` (`useMergeBursts`) and mounted a Reanimated `MergeBurst` view, so the whole screen (several children not memoized) re-rendered on every step that merged, 12 views mounted at once, and each burst's end committed again, about 12 more commits spread over the next 1.1 s. The burst is now drawn on the board's Picture from the merge's motion slot (`drawMotion.ts`), so a merge commits nothing; with a screen reader on it gets one announcement per step at most (the highest piece made; none and no string lookups with it off), and the chain's sound players are normally created before the chain (see "SFX players" above). `CascadeScreen.frames.test.tsx` checks it with an engine stand-in:

| Chain (engine stand-in)                | Before #4082 (commits) | After #4082 (commits, asserted) | Announcements (screen reader on / off) |
| -------------------------------------- | ---------------------: | ------------------------------: | -------------------------------------- |
| 12 merges in one frame, then 90 frames |          1 (+12 views) |                               0 | 1 / 0                                  |
| 1 merge a frame for 12 frames, then 90 |         12 (+12 views) |                               0 | 1 a frame / 0                          |

(Jest's Reanimated stub never finishes the fades, so the 12 end-of-burst commits a device made are not in the before column.) The device rows above are the check for the acceptance target: no frame over 33 ms and p95 at most 20 ms through a 12-chain. The test controls' `cascade-test-storm` set-up (the merge storm's pile below, played live: 15 merges) and the Maestro flow `demo-storm.yaml` make one ([MAESTRO.md](MAESTRO.md#cascade-demo-flows-3705)).

## Cascade on web (CanvasKit, #2960)

On web Cascade draws with Skia's web runtime, CanvasKit (how and why: [games/cascade.md](games/cascade-decisions.md#rendering-2960)). Measured on the web export (`EXPO_PUBLIC_TEST_HOOKS=1 npx expo export --platform web`, 2026-11-12, `canvaskit-wasm` 0.41.0 for `@shopify/react-native-skia` 2.14.0):

| What                                                                                           |         Raw |     gzip -9 | When it downloads                                                                                          |
| ---------------------------------------------------------------------------------------------- | ----------: | ----------: | ---------------------------------------------------------------------------------------------------------- |
| `canvaskit.<hash>.wasm` (`dist/assets/node_modules/canvaskit-wasm/...`)                        | 8,076,553 B | 3,246,406 B | The first time Cascade opens. Same origin, content-hashed name, so the browser caches it                   |
| `CascadeRoute-<hash>.js` (route, loader, CanvasKit's JS glue)                                  |   124,717 B |    37,713 B | When Cascade opens, or in the lobby's background prefetch for a player who can play Cascade                |
| `CascadeScreen-<hash>.js` (screen, Matter.js when measured (planck.js since #3697), Skia's JS) |   681,063 B |   166,321 B | After CanvasKit has loaded. No longer prefetched from the lobby: the prefetch now stops at the route chunk |

- **Nothing else pays it.** The lobby, start-up and every other web game never request the `.wasm` and never evaluate Skia (checked by `e2e/tests/cascade-smoke.spec.ts`; in the export, Skia's JS appears only in the `CascadeScreen` chunk and CanvasKit's glue only in the `CascadeRoute` chunk).
- **Compression is the host's.** The gzip column is what a compressing host sends; whether Render's static sites compress `.wasm` has not been checked. Uncompressed it is 8.1 MB on the first open.
- **Owner check after the first dev deploy.** Confirm the host serves `/assets/**/canvaskit.<hash>.wasm` with `Content-Type: application/wasm` (a wrong type stops streaming compilation, and some browsers refuse it) and a long `Cache-Control` (the name is content-hashed), e.g. `curl -sI <dev-site>/assets/node_modules/canvaskit-wasm/bin/full/canvaskit.<hash>.wasm`. Fix it in the static site's headers (`render.yaml`) if not.
- **Load time.** Local, uncached: the board is up about 0.7 s after tapping Play (Chromium, loopback). On a slow 3G link the ~3.2 MB takes about a minute, which is why the load timeout is 60 s (`CANVASKIT_LOAD_TIMEOUT_MS`); past it the player gets an error with Try again, and the download keeps going.
- **Cost.** Static files from the web host only: no API, database or Sentry volume, except one Sentry event (`subsystem: cascade.canvaskit`) for the first failed load in a page session; later failed attempts only add a breadcrumb, so Retry cannot multiply events. Web is not a store platform; the store web build leaves Cascade out while it is in `HIDDEN_GAMES` with the other premium games (`metro/storeBundle.js`), so production web does not serve the `.wasm` to players yet.
- **Native: unchanged.** iOS and Android do not get the loader or the `.wasm`: `CascadeRoute.tsx` is the screen itself there. An Android export with every game (`EXPO_PUBLIC_TEST_HOOKS=1 npx expo export --platform android --no-bytecode`) has no `.wasm` asset and none of CanvasKit's loader code (`CanvasKitInit`, `locateFile`, `canvaskit.wasm` all absent; the `CanvasKit` identifiers it does contain are Skia's own `JsiSk*` JS classes, not from this change). The three new strings (loading, error, Try again) ship in the `cascade` translations on every platform, a few hundred bytes per locale.

## Cascade physics step cost (#3697)

Cascade's physics moved from Matter.js to planck.js 1.4.2 (#3697; 1.5.1 since the dependency bump in #3981, the owner's "3 lively" tuning; [games/cascade.md](games/cascade-decisions.md#physics)). Box2D's solver costs more per piece than Matter's, and the smaller ladder lets a board hold more pieces (lively's random and spam games reach 70-90 against 45-50 before), so the step is the number to watch on a phone. Nothing new runs on the frame path for measurement: the sim measures from outside the engine, and the bench below runs only when pressed.

**Bench protocol** (`frontend/src/game/cascade/stepBench.ts`, the #3696 spike's): merges and the lid off, tier-0 and tier-1 pieces dropped every 250 ms across the bin, one `step(1000 / 60)` per frame, timed from the (n - 4)th piece to 3 s after the last; best of 5 runs here. `node --jitless` (V8's interpreter) is a rough stand-in for Hermes; a shared 4-core container, so compare ratios, not absolutes.

Measured 2026-11-13 (the production engines, best of 5):

| Step cost, ms per 60 Hz frame                | Matter.js (before, `dev`) | planck lively (after) | Proposal's lively (sim candidate) |
| -------------------------------------------- | ------------------------: | --------------------: | --------------------------------: |
| 64 pieces, `--jitless`: mean / p95           |               1.89 / 7.44 |           3.64 / 6.60 |                       7.25 / 9.41 |
| 90 pieces, `--jitless`: mean / p95           |              2.92 / 13.71 |           5.14 / 9.75 |                     10.90 / 14.04 |
| 64 pieces, with JIT: mean / p95              |               0.11 / 0.50 |           0.15 / 0.28 |                       0.41 / 0.56 |
| 90 pieces, with JIT: mean / p95              |               0.17 / 0.75 |           0.23 / 0.43 |                                 - |
| Real games, 20+ pieces, JIT (sim, random@60) |                      0.06 |                  0.14 |                              0.24 |

The mean is about 1.8x Matter's (Box2D's solver does more per contact), while the p95 is lower than Matter's here. The production engine is about half the cost of the proposal's candidate at 90 pieces: the merge-gap scan only compares same-tier pieces, and the per-step pass reads planck's vectors in place instead of allocating a state object per piece. The before column runs `dev`'s `CascadeEngine` with merges and the lid stubbed out (a one-off script, same protocol; not committed).

**Device check: owner TODO.** Open the dev panel (`DEV`) on a dev build and press **Step bench (90 pieces)** under _Physics_: it prints `90 pieces · mean · p95 · max ms` for the step alone (the JS thread blocks for the run, a few seconds). A 60 Hz frame has 16.7 ms; the step should stay well under half of it at p95. Record it here:

| Device                  | Scenario             | mean / p95 step ms | Notes |
| ----------------------- | -------------------- | ------------------ | ----- |
| Mid-range Android (TBD) | Step bench 90 pieces | TODO               |       |
| Older iPhone (TBD)      | Step bench 90 pieces | TODO               |       |

**Merge storm (#4082).** The bench above runs with merges off, so it never sees a big chain. `runMergeStormBench` (the dev panel's **Merge storm** button, under _Physics_) restores a fixed pile (`mergeStormPile`: a tower of distinct tiers against each wall and a block of 16 cherries packed in contact between them) with merges on and the lid off, then times 240 frames of `step(1000 / 60)`. The cherries merge 8 at once, then 4, 2 and 1: 15 merges in 36 frames, each with its grow-in, the pop impulse and the pile woken around it. Deterministic (no RNG, no drops); its test checks the merge count and that two runs agree.

Measured 2026-11-23, Node under jest in this container (with JIT, `process.hrtime` clock; 5 runs after a warm-up run):

| Scenario                           | mean ms   | p95 ms    | max ms    |
| ---------------------------------- | --------- | --------- | --------- |
| Merge storm (15 merges, 22 pieces) | 0.04-0.09 | 0.12-0.31 | 0.77-1.37 |
| Step bench, 90 pieces (merges off) | 0.55      | 1.03      | 1.56      |

The storm's worst frame is about the cost of a 90-piece frame: a dozen merges in a few frames do not make the step expensive on this machine. A phone runs Hermes, which is several times slower (compare the `--jitless` rows above), so the device rows below are what decides it. No physics or engine behaviour changed in #4082 (the replay fixtures pass unchanged).

| Device                  | Scenario    | mean / p95 / max step ms | Notes |
| ----------------------- | ----------- | ------------------------ | ----- |
| Mid-range Android (TBD) | Merge storm | TODO (#4082)             |       |
| Older iPhone (TBD)      | Merge storm | TODO (#4082)             |       |

If p95 is over 8 ms on the mid-range Android, the levers are the solver iterations (`VELOCITY_ITERATIONS` / `POSITION_ITERATIONS` in `constants.ts`, 10 / 8) and the ladder (a larger r0 holds fewer pieces); both change the feel, so re-run the sim gate.

## Star Swarm timeline diagnostics (#3396)

Epic #3390 adds the wave timeline ([design](games/starswarm-diagnostics.md)): a short list of each
wave's major transitions, captured in the engine's tick beside the counter it already bumps, and
sent once at the run's end. This section records what it costs: the JS tick on and off (measured
here), and the release-mode device benchmark the owner runs before the rollout (below).

### JS tick benchmark, timeline off and on

`tick.bench.test.ts` plays the same seeded game with the run option `timelineOn` false and true,
interleaved (off, on, off, on, off, on) in one process, and prints the median of three rounds. It
asserts what is deterministic: a timeline-off run never allocates a timeline (no live buffer on
any tick, nothing closed or counted), and the on and off runs play identically (the same gameplay
hash and the same closed waves). Timing is printed, never asserted. Run it with:

```bash
cd frontend && STARSWARM_BENCH=1 node --expose-gc node_modules/.bin/jest \
  src/game/starswarm/__tests__/tick.bench.test.ts
```

Measured 2026-10-21, Node 22.22 under jest, this container (shared, not a device; two runs of the
whole file, medians of three interleaved rounds each):

| 10,000 ticks                  | Timeline off: µs/tick | Timeline on: µs/tick | GC passes off / on (ms) | Heap delta off / on      |
| ----------------------------- | --------------------- | -------------------- | ----------------------- | ------------------------ |
| Wave 9, Commander             | 655 / 679             | 653 / 740            | 181 / 181 (145-147 ms)  | 12.3-12.8 / 12.7-12.9 MB |
| Wave 7, FleetAdmiral (stress) | 630 / 700             | 657 / 641            | 182 / 182 (142-150 ms)  | 5.9-7.1 / 5.4 MB         |

Each run closes three waves and keeps three timelines. The on/off difference flips sign between
runs and stays inside the run-to-run noise of this container (about ±10%: the #2963 baseline
in the same file measured 608 and 622 µs/tick in the two runs). The GC pass count, the
allocation signal that is stable here, is the same on and off. That is what the design predicts:
a tick with no transition hands back the same `waveTimeline` object, and an append copies at most
31 references, at most 32 times a wave. This is a ranking on V8, not a device number: the device
benchmark below is the one that decides the rollout.

### Star Swarm timeline diagnostics: release-mode benchmark

**Owner action, required before the timeline is relied on in production** (#3396 scope split: the
container cannot run release builds). Thresholds are **proposed; the owner confirms** them, or
sets others, when filing the results.

**Builds.** Release builds only, against the pre-launch API
([ANDROID-CI.md](ANDROID-CI.md#api-url-store-vs-pre-launch-builds)). Never Expo Go or EAS.

- **iOS:** a TestFlight build from Xcode Cloud, or a local Release build from Xcode
  (Product → Scheme → Edit Scheme → Run → Build Configuration: Release, on the device).
  See [IOS.md](IOS.md).
- **Android:** a release build through Gradle (`cd frontend/android && ./gradlew assembleRelease`,
  or the Play internal-testing build). For the GPU profiler, a profileable build. See
  [ANDROID-CI.md](ANDROID-CI.md).
- One build from `dev` with the whole epic (#3392-#3396). The timeline is switched **on and off by
  the replay dial**, not by a second build, so the two cases differ only in the flag.

**Phones.** The two from [Device check](#device-check-to-be-run-by-the-owner): a mid-range Android
(for example a Pixel 6a or Galaxy A54) and an iPhone 12 or older. Same brightness, Low Power /
Battery Saver off, other apps closed, the phone at room temperature.

**Switching the timeline on and off (the replay dial).** The flag is read when a run is created
(`timelineEnabled` → `isRecordingEnabled("starswarm")`), from the catalog the app fetches at
launch:

```sql
-- timeline OFF (the kill switch): no capture on the device, nothing recorded for Star Swarm
UPDATE game_types SET replay_enabled = false WHERE name = 'starswarm';
-- timeline ON (today's setting)
UPDATE game_types SET replay_enabled = true WHERE name = 'starswarm';
```

Run it against the pre-launch database, wait 5 minutes (the catalog's `max-age` is 300 s and the
server's cache 60 s), then force-quit and relaunch the app so it refetches the catalog. Confirm the
state before measuring: with the timeline on, a finished run's `wave_timeline` rows appear for its
game (`python scripts/replay_game.py <game_id>` prints a `TIMELINE` block); with it off, none.

**Scenarios.** Each one on each phone, timeline off and on, three times each, alternating
(off, on, off, on, off, on). Use the dev panel (`DEV`) to set the wave, then New Game:

| Scenario                     | How                                                                                                                               | Duration                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| S1 Startup                   | cold launch to the Star Swarm difficulty picker, then Start: time to the first combat frame                                       | from tap to first frame  |
| S2 Representative, wave 3    | set wave 3, New Game, play normally (move and fire)                                                                               | 30 s of combat           |
| S3 Sustained stress, wave 7+ | set wave 7 at the highest tier you have, New Game, trigger _lightning_, hold fire, keep moving; take hits (dev infinite lives on) | at least 60 s of combat  |
| S4 Boss wave                 | set wave 5 (the Carrier boss), New Game, hold fire through the final stand and the extraction                                     | the whole wave           |
| S5 Run end                   | finish a run (lose the last life) after at least 3 waves                                                                          | the game-over transition |

S5 is the only moment the timeline does any I/O work (one recorder save with the waves); it
checks that the game-over card's appearance does not hitch.

**What to measure.**

- **Frame time p50 / p95 / p99** and **dropped frames**: the dev panel's _Frame readout_
  ([Star Swarm native renderer → How to measure](#how-to-measure), read as in
  [TESTING.md](TESTING.md#star-swarm-reading-the-frame-readout-2567)); close the panel before
  reading. Where the readout gives only avg / p95, take p50 and p99 from the platform profiler:
  - Android: Android Studio → Profiler → CPU → System Trace (a profileable release build), or
    `adb shell dumpsys gfxinfo com.buffingchi.games framestats` before and after the scenario
    (`adb shell dumpsys gfxinfo com.buffingchi.games reset` first). Report the 50th, 95th and
    99th percentiles and "Janky frames".
  - iOS: Xcode → Product → Profile → Instruments **Animation Hitches** (hitch time ratio, frame
    durations) on the device.
- **Allocations and GC:** Android: Profiler → Memory → record allocations over the scenario (GC
  events are on the timeline); iOS: Instruments **Allocations** (persistent and transient bytes)
  with **Hermes** sampling profiler if available. Report the count and total duration of GC
  pauses and the allocation rate.
- **Startup (S1):** the time from tap to the first combat frame, from a screen recording at 60 fps
  (count frames) or the Android `Displayed` logcat line plus the Start tap to first frame.
- Memory: the app's memory at the start and the end of S3 (it should be flat).

**Proposed regression thresholds (timeline on vs off, same build, same phone).** The median of
the three runs per case:

| Metric                                | Proposed threshold (on minus off)                     |
| ------------------------------------- | ----------------------------------------------------- |
| Frame time p50                        | +0.3 ms or less                                       |
| Frame time p95                        | +0.5 ms or less                                       |
| Frame time p99                        | +1.0 ms or less                                       |
| Dropped / janky frames over 60 s (S3) | no more than off (+0 beyond the off runs' own spread) |
| GC pause count and total GC time (S3) | +5% or less                                           |
| Allocation rate (S3)                  | +5% or less                                           |
| Startup to first combat frame (S1)    | +20 ms or less                                        |
| Game-over transition (S5)             | no dropped frame that the off runs do not also have   |
| Memory over S3                        | flat (no steady climb), and within +1 MB of off       |

**If a threshold is exceeded.** Turn the timeline off for every new Star Swarm run, with no app
release, by setting `replay_enabled = false` for `starswarm` (the SQL above, on the production
database). Runs created after the app's next catalog fetch then start with `timelineOn` false:
the engine allocates no buffer and each capture site costs one null check. Note what else it turns
off: with the game's flag off the recorder records nothing for Star Swarm, so `wave_completed` stops
uploading too while it is off (lifecycle rows and scores are unaffected). The storage-only dial,
`replay_sample_rate = 0`, does **not** stop the on-device capture (it stops uploads; the device
still records and deletes), so it is not the fix for a frame-time regression. Then open an issue
with the numbers, and leave the flag off until a fix ships and this benchmark passes. The global
switch `REPLAY_RECORDING_ENABLED=false` (Render env, a redeploy) stops every game's replay rows on
the server but not the on-device capture of builds that already read the catalog.

**Results** (filled in by the owner; median of three runs, `p50 / p95 / p99 ms`):

| Phone   | Scenario         | Timeline off | Timeline on | Δ p50 / p95 / p99 | Dropped frames off / on | GC pauses off / on (count, ms) | Pass? |
| ------- | ---------------- | ------------ | ----------- | ----------------- | ----------------------- | ------------------------------ | ----- |
| Android | S1 Startup (ms)  | TODO         | TODO        | TODO              | n/a                     | n/a                            |       |
| Android | S2 Wave 3        | TODO         | TODO        | TODO              | TODO                    | TODO                           |       |
| Android | S3 Wave 7+, 60 s | TODO         | TODO        | TODO              | TODO                    | TODO                           |       |
| Android | S4 Boss wave     | TODO         | TODO        | TODO              | TODO                    | TODO                           |       |
| Android | S5 Run end       | TODO         | TODO        | TODO              | TODO                    | n/a                            |       |
| iPhone  | S1 Startup (ms)  | TODO         | TODO        | TODO              | n/a                     | n/a                            |       |
| iPhone  | S2 Wave 3        | TODO         | TODO        | TODO              | TODO                    | TODO                           |       |
| iPhone  | S3 Wave 7+, 60 s | TODO         | TODO        | TODO              | TODO                    | TODO                           |       |
| iPhone  | S4 Boss wave     | TODO         | TODO        | TODO              | TODO                    | TODO                           |       |
| iPhone  | S5 Run end       | TODO         | TODO        | TODO              | TODO                    | n/a                            |       |

## Replay recording (#3275)

Epic #3273 records far more of each game (the gameplay recorder, [GAME-CONTRACT §2.10](GAME-CONTRACT.md#210-recording-gameplay)). This section covers the guardrails that keep the app as smooth and as light on battery as before.

### Guardrails

- **No gameplay uploads mid-game.** `SyncWorker` uploads only the lifecycle events (`game_started`, `hand_resolved`, `game_ended`) of a session that is open in the foreground. Its gameplay events wait until the session completes, the app goes to the background, or the oldest of them is `GAMEPLAY_HOLD_MAX_MS` (5 min, `eventQueueConfig.ts`) old. Each upload wakes the radio, and the radio then stays in a high-power state for several seconds, so a few large batches cost much less battery than one batch every 30 s. Details are in [ARCHITECTURE.md](ARCHITECTURE.md) ("SyncWorker"). Tests: `syncWorker.hold.test.ts`, `syncWorker.appState.test.ts`.
- **Saves off the interaction path.** The recorder's `record()` only appends to an array. Measuring and saving run in `requestIdleCallback` (2 s deadline), never in a gesture handler, an animation callback or Star Swarm's tick. Star Swarm (`on_session_end`) saves once, when the run ends. Test: `gameRecorder.interactionPath.test.ts`.
- **Daily Word** (#3287, #3368) has its own bench, `game/daily_word/__tests__/replay.bench.test.ts`: a game is one event, one save and two storage writes (the event and the counter), 109 B recorded for a typical game and 195 B at the worst case, saved only when the game ends (nothing is written while it is played); with the kill switch off the recorder makes no store call and no storage write.
- **CI budgets.** `replay.bench.test.ts` runs in the normal jest job (`test-frontend` in `ci.yml`), so a game that goes over a budget fails CI.

### Benchmarks and CI budgets

`replay.bench.test.ts` plays four games through the real pipeline (recorder → `gameEventClient` → `eventStore` → `SyncWorker`, using the in-memory AsyncStorage mock and a mocked API). Each game runs against a queue of 4,900 rows (98% of `MAX_ROWS`), so its rows push the queue over the cap and saves evict the oldest rows. The bench checks that no row of the session being held is evicted: every `event_index` it reserved reaches the server. After every unit the bench runs the idle save and a foreground sync pass, which is the worst case: a 30 s tick after every unit. The fixtures are:

- **Hearts:** a full game of 7 hands, with one unit for the pass and one per trick (98 units, 490 events). This is a stand-in shape (per-card events) from before #3283; the events Hearts really records, and their measured cost, are in [games/hearts.md](games/hearts.md#replay-recording).
- **Solitaire:** 300 moves, one unit per move.
- **Cascade** (#3858; #3967): a 10-minute game on the real engine (the skilled bot dropping every 2.4 s, seed 6 on the 12-tier ladder; 249 drops, 210 merges), one unit per 30 drops as the screen records them: 9 units, 18 events, 6,660 B recorded, 201,502 B written to storage, ≤ 6.3 KB a plain save and ≤ 46.0 KB an evicting one, 2 event POSTs, none while open (on the 11-tier ladder with 20-drop units: 13 units, 26 events, 7,003 B, 375,884 B, ≤ 13.4 / 46.9 KB). It has only 18 rows, so its queue is seeded at 4,990 rows for its saves to evict.
- **Yacht:** 13 rounds against the CPU, one unit per round (13 units, 104 events). This is a stress fixture for the pipeline, not Yacht's real recording: since #3282 the app sends 26 units of one `turn_completed` event each (both players), measured in [games/yacht.md](games/yacht.md#replay-recording).

The count budgets are hard, because the fixture is deterministic. Time has only a generous ceiling, a mean of 40 ms per save, because CI runners are shared and run jest with coverage.

Measured on 2026-10-14 (Node under jest, this container, not a device), with the chunked queue format (#3333):

| Game      | Saves (evicting) | Queue writes / save: no eviction (budget) / evicting (budget) | Session rows evicted | Reads | Recorded bytes (budget) | Bytes written to storage (budget) | Queue bytes / save: no eviction, max (budget) / evicting, max (budget) | Save time, mean / max (ceiling) | `POST …/events` per game (budget) | Gameplay POSTs while open |
| --------- | ---------------- | ------------------------------------------------------------- | -------------------- | ----- | ----------------------- | --------------------------------- | ---------------------------------------------------------------------- | ------------------------------- | --------------------------------- | ------------------------- |
| Hearts    | 98 (78)          | ≤ 2 (2) / ≤ 5 (6)                                             | 0                    | 0     | 43,025 (50,000)         | 3.30 MB (3.8 MB)                  | 20.8 KB (36 KB) / 71.7 KB (82.5 KB)                                    | 0.7 / 3 ms (40 ms mean)         | 11 (11)                           | 0                         |
| Solitaire | 300 (200)        | 1 (1) / ≤ 2 (5)                                               | 0                    | 0     | 17,215 (20,000)         | 4.88 MB (5.6 MB)                  | 19.1 KB (22.3 KB) / 35.7 KB (41 KB)                                    | 0.4 / 2 ms (40 ms mean)         | 3 (3)                             | 0                         |
| Yacht     | 13 (1)           | ≤ 2 (2) / ≤ 5 (6)                                             | 0                    | 0     | 11,162 (13,000)         | 0.29 MB (0.337 MB)                | 30.5 KB (44.6 KB) / 73.8 KB (85 KB)                                    | 0.4 / 3 ms (40 ms mean)         | 2 (2)                             | 0                         |

Each save also makes one `pending_games_v1` write, for the `event_index` counter (budget: 1). A save that evicts nothing never writes more queue keys than the tiers its events touch: one chunk each, the tier's last chunk or a new one. A save that evicts also rewrites the oldest chunk of each tier it evicted from (removing it if it emptied), so at most its own chunks plus four. The POST counts are structural: one for `game_started`, one for each lifecycle row recorded while the game is open (Hearts' 7 `hand_resolved`), and `ceil(rows / 200)` at the end.

**Bytes per save (#3333).** Before #3333 the queue stored each priority tier under one AsyncStorage key (#2959), so every save rewrote its whole tier and an evicting save rewrote every tier it evicted from: the bytes written grew with the queue's size times the saves. Each tier is now a run of chunks of at most 64 rows / 32 KB (`eventStoreChunks.ts`), so a save rewrites at most one chunk per tier it touches, plus its own rows, whatever the queue's size. Against the same 4,900-row queue:

| Game      | Bytes written, before → after | Mean bytes per save, before → after |
| --------- | ----------------------------- | ----------------------------------- |
| Hearts    | 96.3 MB → 3.30 MB (29× less)  | 983 KB → 33.7 KB                    |
| Solitaire | 164.0 MB → 4.88 MB (34× less) | 547 KB → 16.3 KB                    |
| Yacht     | 9.8 MB → 0.29 MB (33× less)   | 754 KB → 22.6 KB                    |

What is left is mostly eviction: at the cap, every save drops a few of the oldest rows, and that rewrites the oldest chunk of each tier they came from (up to ~16 KB each). Bytes scale linearly with the chunk size: 100-row chunks measured ~1.7× these numbers.

A second bench test holds this in CI: it plays each game against a near-empty queue (148 rows) and a 90%-full one (4,500 rows, the same count per tier modulo a chunk, so each save lands at the same point in a chunk), and fails if the most queue bytes one save writes differ by more than 15% or exceed the game's per-save budget:

| Game      | Max queue bytes / save, 148 rows → 4,500 rows: before #3333 | After #3333    |
| --------- | ----------------------------------------------------------- | -------------- |
| Hearts    | 185 KB → 813 KB                                             | 31.1 → 31.3 KB |
| Solitaire | 101 KB → 415 KB                                             | 19.4 → 19.4 KB |
| Yacht     | 58 KB → 685 KB                                              | 38.6 → 38.8 KB |

Run the bench with `cd frontend && npx jest src/game/_shared/__tests__/replay.bench.test.ts`. It prints one `[bench #3275]` line per game, and one `[bench #3333]` line per game for the per-save comparison.

### Device check (to be run by the owner)

**Owner action, required before epic #3273 closes.** The jest numbers above come from a container, not a phone. This check measures frame timing and battery on real hardware, with a build from before the epic and a build from after it.

**Builds.** Use release builds against the pre-launch API ([ANDROID-CI.md](ANDROID-CI.md#api-url-store-vs-pre-launch-builds)): a Play test build through Gradle and a TestFlight build through Xcode Cloud. Dev builds are not representative.

- _Before:_ the last build from `dev` before the first game adopted the recorder (#3280).
- _After:_ a build that includes every #3273 story that has landed.

Install them on the same two phones: a **mid-range Android** (for example a Pixel 6a or Galaxy A54) and an **iPhone** (an iPhone 12 or older).

**1. Star Swarm frame timing.** Follow [Star Swarm native renderer → How to measure](#how-to-measure) steps 2–3 (the dev panel's _Frame readout_, about 10 s per scenario) for Wave 1 idle, Wave 5 boss and Wave 9 lightning. Do this on both builds and both phones.

**2. 30-minute mixed-games battery run.** Run each build on each phone:

1. Charge to 100%, unplug, and wait until the phone shows 95%.
2. Set brightness to 50% with auto-brightness off, turn Low Power / Battery Saver off, and stay on Wi-Fi only (cellular off) in the same room for every run.
3. Close all other apps. On Android, reset the stats over USB with `adb shell dumpsys batterystats --reset`, then unplug.
4. Play for 30 minutes without stopping:
   - 10 min of Hearts against the CPU;
   - 5 min of Solitaire;
   - 5 min of Yacht against the CPU;
   - 10 min of Star Swarm.

   Send the app to the background once during the run, at the 15-minute mark, for 30 s.

5. Record the battery % at the end.
   - Android: reconnect and run `adb shell dumpsys batterystats --charged com.buffingchi.games`. Note the app's estimated power use and its "Wifi" / "Mobile radio active" time.
   - iPhone: open Settings → Battery and note the app's share for the last hour and its on-screen / background time.
6. Count `POST /games/{id}/events` in the pre-launch API's Render logs for the run window. Use a quiet time, when only this device uses the API.
7. Let the phone cool to room temperature before the next run.

**Results** (to be filled in by the owner):

| Phone              | Build  | Star Swarm W1 / W5 / W9 (avg / p95 ms) | Battery used in 30 min (%) | App power / radio-active time | `POST …/events` in 30 min | Notes |
| ------------------ | ------ | -------------------------------------- | -------------------------- | ----------------------------- | ------------------------- | ----- |
| Mid-range Android: | Before | TODO                                   | TODO                       | TODO                          | TODO                      |       |
| Mid-range Android: | After  | TODO                                   | TODO                       | TODO                          | TODO                      |       |
| iPhone:            | Before | TODO                                   | TODO                       | TODO                          | TODO                      |       |
| iPhone:            | After  | TODO                                   | TODO                       | TODO                          | TODO                      |       |

**Pass criteria.** The "after" build passes when:

- Star Swarm's p95 frame time is within 1 ms of the "before" build in every scenario;
- battery use is within 1 percentage point of "before" over the 30 minutes;
- there are fewer `POST …/events` than "before" (the uploads are fewer and larger).

Anything worse blocks closing the epic. If that happens, open an issue with these numbers.

## Replay budget (#3398)

Epic #3273 records far more of each game, so the cost of a heavy player's day is a number CI holds. The benches in [Replay recording](#replay-recording-3275) measure one game at a time; this test measures a whole day and fails the build when it costs more than the budget file allows.

### What is measured

`frontend/src/game/_shared/__tests__/replay.budget.test.ts` plays one virtual day on fake timers: a Daily Word, 10 games of 2048, 3 of Hearts, 5 of Yacht against the computer, 5 of Solitaire, 3 Star Swarm runs, a Sudoku, a Mahjong and, at the end of the day, 3 of Cascade (#3858: two of about 4 minutes and one of 10, backgrounded after its 120th drop; 32 games, about 6.7 hours). Each game's events come from its own replay path: the real engine and the game's replay module, recorded through a real `GameRecorder`. They are saved into the real `GameEventClient` → `eventStore` → in-memory AsyncStorage, and the real `SyncWorker` (its 30 s interval and its AppState handling) drains them to a mock API. The day includes a trip to the background in three games (Hearts, Yacht, Solitaire: `inactive`, then `background` for 5 min, then `active`), and one hour with the API down, which starts at the Sudoku game. The worker backs off during that hour, then recovers. At the end, the test also checks that the queue is empty and that every row and completion reached the server.

| Metric (per day unless noted)                | How it is measured                                                                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `httpRequests`, `uploadedBytes`              | Every request the mock API receives (failed ones too) and the JSON bytes of its body.                                                                                   |
| `requestsDuringOfflineHour`                  | Requests sent while the API is down. The worker's backoff (1 s doubling to 30 min) bounds them.                                                                         |
| `storedBytesPerGameType.<game>`              | What the server stores for the day's accepted events of that game type, counted the way the server counts: `jsonb::text` of `data` plus 200 B a row (`replay_caps.py`). |
| `storageWritesPerGame.<game>`                | The most AsyncStorage writes any one game of that type cost while it was played.                                                                                        |
| `storageWrites`                              | All AsyncStorage writes of the day, the upload deletes included.                                                                                                        |
| `sentryEventsHealthy`, `sentryEventsOffline` | `captureException`, `captureMessage` and `captureFeedback` calls, outside and inside the offline hour (plus the 30 min backoff tail after it). Both are 0 today.        |
| `sentryEventsRecording`                      | The same calls while the day's games are recorded (their replay paths and recorders, before the day is played). Must be 0.                                              |
| `gameplayRequestsWhileOpenInForeground`      | `POST /games/:id/events` with gameplay rows while the session is open in the foreground and its oldest held row is younger than `GAMEPLAY_HOLD_MAX_MS`. Must be 0.      |
| `holdFallbackRequests`                       | The same upload once the oldest held row is 5 min old (the fallback in [Guardrails](#guardrails)). A game longer than 5 min sends its gameplay rows then.               |

How each game is driven:

| Game         | Path                                                                                                                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hearts       | `playRecordedGame`: real engine and AI, `HeartsReplay`, `GameRecorder` (seeds 1, 18, 5); the app is backgrounded in a trick                                     |
| Yacht vs CPU | `playGame`: scripted human and the hard CPU, `emitTurn` through a `GameRecorder` (seeds 11 to 15)                                                               |
| Solitaire    | `playGame` actions (seeds 17, 21, 33, 40, 44), `createMoveLog` and `recordChunk` through a `GameRecorder`                                                       |
| Star Swarm   | The real engine (`clearWave`, `killShip`) with `timelineOn`; each closed wave as `wave_completed`, then its kept `wave_timeline` rows (#3441), `on_session_end` |
| 2048         | The real engine on seeded swipes; `createMoveLog` and `moveTuple` through a `GameRecorder`                                                                      |
| Daily Word   | `createGuessReplay` with the real engine and scoring, `on_session_end`                                                                                          |
| Sudoku       | The heavy hard game of the Sudoku bench: `applyRecorded` and `createEntryLog` through a `GameRecorder`                                                          |
| Mahjong      | `playScripted`: the Turtle layout with matches, hints, undos and shuffles, through `MahjongReplay`                                                              |
| Cascade      | `playRecordedGame`: the real engine and queue on seeded games, the skilled sim bot, the replay log through a `GameRecorder`; the 10-minute game is backgrounded |

No game's screen is mounted: they are too heavy to drive in jest, so each game's replay module is fed realistic inputs, as its own bench does. The recorder's own `flush()` on backgrounding is exercised for Hearts and Solitaire only; the Yacht trip only exercises `SyncWorker`'s release.

### Where the budget is

`frontend/perf/replay-budget.json`. Each metric has a `max`, which CI enforces, and a `_measured`, the value the test measured when the budget was set (documentation only). The test reads only `max`: no budget is computed in code. A metric the test measures with no entry in the file fails, and so does an entry the test no longer measures. The test runs in the normal jest job (`test-frontend` in `ci.yml`) and takes about 15 s.

### Current numbers

Each `max` is the measured value plus 15% (a count that is 0 stays 0). The numbers are deterministic: seeded games, a fixed clock for `t_ms`, fake timers.

| Metric                                            |  Measured | Budget (`max`) |
| ------------------------------------------------- | --------: | -------------: |
| HTTP requests                                     |       154 |            160 |
| Bytes uploaded                                    |   161,731 |        182,508 |
| Requests during the offline hour                  |        12 |             14 |
| Storage writes (day)                              |     1,113 |          1,184 |
| Sentry events, healthy / offline hour / recording | 0 / 0 / 0 |      0 / 0 / 0 |
| Gameplay requests, open in foreground             |         0 |              0 |
| Hold-fallback requests                            |        14 |             17 |

| Game type      | Stored bytes (day): measured | Budget | Storage writes (one game): measured | Budget |
| -------------- | ---------------------------: | -----: | ----------------------------------: | -----: |
| Hearts (3)     |                       35,980 | 41,377 |                                  98 |    113 |
| 2048 (10)      |                       68,820 | 79,143 |                                  34 |     40 |
| Yacht (5)      |                       58,805 | 67,626 |                                  60 |     69 |
| Solitaire (5)  |                       26,222 | 30,156 |                                  32 |     37 |
| Star Swarm (3) |                       16,745 | 19,257 |                                  10 |     12 |
| Sudoku (1)     |                        6,649 |  7,647 |                                  27 |     32 |
| Mahjong (1)    |                        4,957 |  5,701 |                                  15 |     18 |
| Daily Word (1) |                          834 |    960 |                                  11 |     13 |
| Cascade (3)    |                       36,879 | 39,492 |                                  26 |     39 |

#3858 added the three Cascade games and re-measured the day totals with them (HTTP requests 139 → 152, bytes uploaded 137,405 → 158,703, storage writes 1,029 → 1,121); only the bytes uploaded needed a higher `max`. The other games' rows are unchanged: Cascade plays last, so nothing before it moves. #3962 / #3967 (the 12-tier ladder, a unit per 30 drops) re-measured the Cascade rows and the day totals (HTTP requests 154, bytes uploaded 161,731, storage writes 1,113; Cascade 36,879 B stored and 26 writes a game); no `max` changed.

### Raising a budget

A budget goes up only by an owner decision, tied to revenue: [CLAUDE.md](../CLAUDE.md) puts cost first, then performance, then data, and a heavier day costs Supabase storage (500 MB on the Free plan), request volume and battery. Make the decision by editing `max` (and `_measured`) in `frontend/perf/replay-budget.json` in a reviewed PR that says what the extra volume buys. Editing the test to loosen a check, or computing a budget in code, is not a way to raise one. If a failure is real, fix the code (send less, save less) instead.

Run it with `cd frontend && npx jest src/game/_shared/__tests__/replay.budget.test.ts`. It prints one `[budget #3398]` line with every measured value, which is the input for a new budget.
