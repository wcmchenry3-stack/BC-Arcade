# BC Arcade — Game Architecture

This document is policy. It applies to every game shipped in this repo. New games
must be designed to fit; existing games that don't fit are tracked in linked
issues for migration.

Use this file for **system ownership and data-flow boundaries**. Use
[GAME-CONTRACT.md](GAME-CONTRACT.md) for the normative game/session integration
contract, [GAMEPLAY_STANDARDS.md](GAMEPLAY_STANDARDS.md) for shared gameplay/UI
engineering rules, and the per-game files under [docs/games/](games/) for actual
gameplay rules. Dedicated subsystem documents should own their detailed product
rules rather than duplicating them here.

## 1. Core principle

**Offline-first single-player. Server-authoritative multi-player.**

BC Arcade is a play-anywhere arcade. Players should be able to enjoy single-player
games without a network connection. Cheating is not a meaningful threat to a
casual single-player game; offline availability is. Multi-player justifies a
different trust model and is treated separately.

## 2. Single-player contract

### 2.1 The client owns

- The rule engine (`frontend/src/game/<name>/engine.ts`).
- Session state during play, persisted to AsyncStorage so it survives app kill.
- Event log generation with priority tags.
- The local write queue: every game records its sessions through `useGameSync`
  and the shared `SyncWorker` (see §4).

### 2.2 The server owns

- Persistence: game records, final scores, event logs.
- Pseudonymous install identity (`X-Session-ID`) and the optional, server-generated leaderboard name (#2778); account authentication remains future work.
- **Boundary security:** input validation, payload size caps, rate limits,
  content sanitization, ORM-only DB access. The OWASP layer stays even though
  rule enforcement leaves. See §6.
- Vocabulary: `GameType` and `GameOutcome` enums (see [GAME-CONTRACT.md](GAME-CONTRACT.md)).
- Aggregates: leaderboards, ranks.

### 2.3 The server explicitly does NOT

- Validate game rules.
- Recompute scores from event logs.
- Hold in-memory session state for single-player games.

## 2.4 Backend map

The backend is a **shared reporting/persistence service**, not twelve separate
game servers.

`backend/main.py` holds `create_app()`, which builds the FastAPI application and
mounts a small set of shared product routers plus the few game-specific services
that genuinely need server behavior; `app = create_app()` is the `main:app`
entrypoint Render runs. It also owns the lifespan (background jobs), the
app-level exception handlers, CORS and the middleware order. Process-wide setup
lives beside it (#2993): `backend/observability/` (Sentry options, scrub lists,
`init_sentry()`; logging setup), `backend/middleware/` (`headers_and_log.py`,
one pure-ASGI layer for the security headers and the JSON request log, outermost;
`body_size.py`, the per-path body caps, enforced for all framings, plus one 10 s
total arrival limit for every request body (408 when exceeded, #3319); and
`json_strict.py`, innermost: a JSON body with invalid UTF-8 or a lone UTF-16
surrogate escape such as `"\ud800"` (a valid pair like `"😀"` is fine)
gets a terminal `400 {"detail": "<string>"}` before routing, because Postgres
cannot store such text and a handler would answer a retried 500 (#3435). It is a
400, not a 422, so the normal 422 body, whose `detail` is a list of pydantic
errors, keeps its shape, and the app's sync worker dead-letters a 400. The check
is linear in the body, which `body_size.py` has already capped, and applies to
POST/PUT/PATCH/DELETE with a JSON or absent `Content-Type`. The per-endpoint
surrogate guards (#3352) stay as defence in depth)
and `backend/routes/` (`/health`, `/health/db`, the test-only `/debug/error`).

**Errors and database sessions in routes (#2993).** Routers raise the domain
errors untranslated: `GameServiceError` (`games/sessions.py`) and
`PurchaseError` (`purchases/verifiers.py`) both carry `status_code` and
`detail`, and one app-level handler in `main.py` answers them with exactly the
response `HTTPException(status_code, detail)` gives (`{"detail": ...}`),
beside the `EntitlementError` handler (`{"detail": "not_entitled", "game": ...}`).
The one exception is the Google RTDN `401`, which the route still raises as
an `HTTPException` because it carries `WWW-Authenticate: Bearer`. Routes take
their session as `db: DbSession`, an `Annotated` alias for
`Depends(db.base.get_db, scope="function")`: one session per request, shared
with `require_entitlement`, and closed when the route returns, before the
response is sent. A session costs no I/O until its first query. Two routes
open their own session on purpose: `POST /daily-word/guess`, whose
degrade-open `try` must also catch a failure to build one, and
`GET /entitlements`, whose dev override answers without a database. The
webhook routes and background jobs pass a session factory, since they run
several transactions. Tests replace the session with
`app.dependency_overrides[get_db]`.

**Background jobs (#2994).** The four in-process jobs (Daily Word retention,
replay storage — replay-event retention and the storage-budget check, #3292 —
the App Store notification replay, the Google Play jobs) are `PeriodicJob`s
(`backend/jobs/periodic.py`): `run`, `interval_s`, `timeout_s`, and the Sentry
`subsystem_tag` and `fingerprint` for a failed run. `loop()` runs the job now
and then every interval; a failure or timeout is logged, reported through
`observability.report.report_exception` and retried next cycle, never raised.
`backend/jobs/lifespan.py` lists them in `configured_jobs()` (a job whose
config is missing returns `None` and is left out). `main.lifespan` starts them
in that order as tasks in `app.state.job_tasks`, before the DB health check,
and stops them in reverse on every exit. `PeriodicJob.stop` cancels the task
and waits at most `STOP_TIMEOUT_S` (5 s), logging when the task will not stop.
A task that crashed is re-raised when the job sets `reraise_on_crash` (retention
only) and swallowed otherwise (the purchase jobs); either way every other job is
still stopped. Adding a job is one `PeriodicJob(...)` builder plus one line in
`configured_jobs()`.

| Area                      | Location                   | Responsibility                                                                                                        |
| ------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Shared game sessions      | `backend/games/`           | Create/complete games, append events, ranking, board definitions, progression helpers, shared schemas (modules below) |
| Game vocabulary           | `backend/vocab.py`         | Canonical `GameType` and `GameOutcome` vocabulary                                                                     |
| Database                  | `backend/db/`              | SQLAlchemy engine/session setup and persisted models                                                                  |
| Schema migrations         | `backend/alembic/`         | The only production schema-evolution path                                                                             |
| Stats / Profile data      | `backend/stats/`           | Cross-game and per-game aggregates over shared session rows                                                           |
| Player display name       | `backend/players/`         | Opt-in leaderboard membership and the server-generated public name for the pseudonymous player id (#2778)             |
| Entitlements              | `backend/entitlements/`    | Which premium games the current session may open                                                                      |
| Daily Challenge           | `backend/daily_challenge/` | Frozen daily goal schedules, evaluation and streak derivation                                                         |
| Daily Word                | `backend/daily_word/`      | Daily puzzle/guess service, one of the deliberate server-side gameplay exceptions                                     |
| Internal bug logs         | `backend/logs/`            | Session-linked diagnostic log ingestion                                                                               |
| Delete-my-data            | `backend/me/`              | Player/session data deletion                                                                                          |
| Bottle Sort level service | `backend/sort/`            | Catalog version and size (levels ship in the app); legacy random level sets for older builds                          |
| Per-game descriptors      | `backend/<game>/module.py` | `GameModule` metadata/result models, winner semantics, board definition and Stats shaping—not a second rule engine    |

The `backend/games/` service layer is split by job (#2991; the former
`games/service.py` is gone, nothing re-exports it):

| Module                   | Responsibility                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| `games/sessions.py`      | Session writes: `create_game`, `append_events`, `complete_game` and result validation; `GameServiceError` |
| `games/sweep.py`         | Stale-session sweep (`sweep_stale_games`, `sweep_stale_games_safely`, `STALE_GAME_AFTER`)                 |
| `games/stats.py`         | `/stats/me` aggregation: `get_stats_for_session`, `GameTypeStats`, `StatsSummary`, `win_streaks`          |
| `games/stats_columns.py` | SQL column helpers for the comparable per-game stats (best-value candidate, time played, W/L/T)           |
| `games/history.py`       | Read side of `GET /games/me` and `GET /games/{id}`: `list_games_for_session`, `get_game_detail`           |
| `games/catalog.py`       | `GET /games/catalog` (tier and category change only by migration, #3304; the per-game replay dial, #3279) |

Leaderboards live in the `backend/games/boards/` package (#2992; the former
`games/leaderboard.py` is gone, nothing re-exports it). Its package docstring
holds the rules every board follows.

| Module                       | Responsibility                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| `games/boards/types.py`      | Result types: `BoardEntry`, `Standing`, `GameRank`, `LimitViolation`, and `LeaderboardError`              |
| `games/boards/partitions.py` | Board lookup (`enabled_board`), partition resolution (`resolve_partition`, `row_partition`), `metric_cap` |
| `games/boards/sql.py`        | SQL building blocks: `metadata_count`, `metric_expr`, `board_filters`, `best_rows`, `board_order`         |
| `games/boards/queries.py`    | Board and rank queries: `top_entries`, `viewer_entry`, `player_standing`, `game_rank`, `load_game(_type)` |
| `games/boards/limits.py`     | Submission limits for `PATCH /games/{id}/complete`: `check_completion_limits`, `merge_result_metadata`    |

`RankReason` (why `GET /games/{id}/rank` has no rank) is declared in the
declarative `games/board.py`, and `games/schemas.py` imports the registry only
inside its metadata validator, so importing the request schemas loads no
`<game>/module.py` and no query code (`tests/test_import_graph.py`).

Most per-game backend directories are **descriptors**, not gameplay services.
A normal single-player game's rules stay in the TypeScript engine on the
client. Adding a Python module for a game does not mean the server replays or
validates that game's moves.

### One game module contract

Every registered game exposes a `GameModule` that tells the shared backend:

- its canonical game type;
- whether the game has a winner concept;
- how creation metadata/result data are validated;
- how its public board / Stats "Best" value are defined;
- any game-specific Stats shaping.

Each module is a declarative subclass of `GameModuleBase`
(`backend/games/module_base.py`, #2995). The base supplies the optional hooks
with defaults that change nothing (`stats_shape`, `derive_final_score`,
`reconcile_result`, `validate_event`), so a game overrides only what it needs
and the shared code calls every hook on every module, with no `getattr`
lookups. `validate_event(name, data)` runs in `append_events` for each event of
a known type: it returns the `data` to store (default: as sent) or `None` to
drop that event. A dropped event is logged and reported by the module, the rest
of the batch is stored and the request still returns 2xx, so the client's queue
row drains (`SyncWorker` deletes a row after any 2xx and never reads
`rejected`). Today only Star Swarm overrides it, for `wave_completed` (#3250). The modules
are listed once, in the `_MODULES` tuple in `backend/games/registry.py`.
Field types shared by the metadata models (the legacy `player_name`, 64
characters in every game) live in `backend/games/metadata.py`.

The normative protocol, route behavior, outcome vocabulary, and new-game
checklist live in [GAME-CONTRACT.md](GAME-CONTRACT.md). This architecture file
does not duplicate them.

### Generated backend → frontend vocabulary

`backend/scripts/gen_vocab_ts.py` generates shared product vocabulary into
`frontend/src/api/vocab.ts`, including values such as:

- game/outcome vocabulary;
- winner semantics;
- board definitions.

`backend/tests/test_vocab.py` is the drift guard. When the backend declaration
changes, regenerate the client vocabulary rather than hand-maintaining a second
configuration.

### Persistence

Production schema changes go through Alembic migrations. The production API
uses Supabase as plain PostgreSQL; dev uses its separate Supabase `dev`
branch database; local development/CI can use SQLite. Environment/deploy details belong
in [RENDER.md](RENDER.md), not duplicated here.

### Catalog cache and the stale-sweep gate (#2966)

`game_types` and `event_types` change almost only through migrations (#3304 removed the
admin PATCH route; the replay dial columns below are the exception), so `backend/games/catalog_cache.py` keeps one
snapshot of both per process: `{name: GameTypeRow}` (frozen dataclasses, never
ORM instances) and `{game_type_id: {event_name: event_type_id}}` for the
non-deprecated event types. `check_entitlement` (it reads `is_premium` there
and queries only the `game_entitlements` row of a premium game),
`POST /games`, `POST /games/{id}/events` and the leaderboard's game-type
lookup read it instead of the tables. **Purchase verification bypasses the
cache** (`purchases/service.py` `_premium_slug_for` reads `is_premium` from the
DB): the store has already charged the user, so a worker whose snapshot
predates a free → premium migration must not reject the purchase as
`unknown_product`. That path is not hot.

- **TTL 60 s.** Game tier and category change only by Alembic migration,
  which ships with a deploy that restarts every process. The replay dial
  (`replay_enabled` / `replay_sample_rate`, #3279) is edited in SQL and
  lowered by the storage-budget job, which invalidates its own process's
  snapshot; other processes see the change within the TTL.
- **Concurrency.** A refresh builds a new snapshot and swaps one module-level
  reference, so readers never see a half-built one; a load that raced an
  invalidation is discarded rather than stored. No lock, no Redis
  (cross-process caching is out of scope).
- **Tests.** The cache is process-global: `tests/conftest.py` clears it (and
  the sweep gate) around every test, so a test that edits those tables
  directly starts from the DB.

`/stats/me` runs the stale-session sweep (#2621) through
`backend/games/sweep_gate.py`: after a sweep it records, per session and in
process, when the sweep could next match anything (the oldest open game's
start + 24 h, capped at one hour), and skips the UPDATE until then.
`POST /games` on the same process moves that time forward for a backdated
game. A game created through another worker can therefore be counted up to an
hour late, and only in `sessions` / `total_games` / `favorite_game`: abandoned
rows never earn XP, streaks, best values or time played. `/games/me` still
sweeps on every first page. `daily_challenge.definitions.pick_template` is
memoised (pure, hashable arguments, frozen result).

Steady-state statement counts (guarded by
`tests/test_entitlement_lookup_perf.py`): `POST /games` 1-3 (was 4-6),
`/stats/me` 5 (was 7).

## 3. The rule engine — written once

For any game that may eventually support multi-player, the rule engine lives in
**one place**: a TypeScript module at `frontend/src/game/<name>/engine.ts`.

To allow the same engine to run server-side in multi-player, every engine must
be:

- **Headless** — no React, no UI, no platform imports inside `engine.ts`.
- **Pure(ish)** — no AsyncStorage, network, audio, haptics, or other side
  effects inside the engine itself. Side effects live one layer up (in screen /
  hook / service code that consumes the engine). The "ish" is module-level
  state: eight engines keep a mutable singleton outside their game state (an
  RNG slot, an id counter, Star Swarm's LCG seed). A move function is pure
  given that state; the rules for it are in §3.2.
- **Runnable in Node** — covered by tests that import the engine and exercise it
  outside React Native, to confirm portability.

This is a discipline, not new infrastructure. Existing games are audited for
compliance under epic #894.

### 3.1 Where game code lives

One folder convention (#2980, epic #2950):

| Kind of code                                                | Location                          |
| ----------------------------------------------------------- | --------------------------------- |
| Engines, types, storage, sounds, layout, solvers, hooks     | `frontend/src/game/<name>/`       |
| React components for a game (boards, piles, tiles, pickers) | `frontend/src/components/<name>/` |
| Screens                                                     | `frontend/src/screens/`           |

React components shared by several card games live in `frontend/src/components/cards/`
(the foundation pile and tableau column FreeCell and Solitaire both use, #2983); the
game folders keep thin wrappers that fix the per-game props.

`game/<name>/` is headless: nothing in it may import from `components/` or
`screens/` (enforced by the `bc-arcade/no-game-ui-imports` ESLint rule, which
has no `.tsx` exemption apart from the list below).

Explicit exception to the lint rule, plus contexts that stay under `game/`:

- `game/_shared/**` — the cross-game card/drag/deck UI kit and its contexts
  (`SelectableCard`, `drag/*`, `decks/*`, `CardSizeContext`, `SoundContext`,
  `NetworkContext`). These are the only `.tsx` files allowed to import
  `components/`.
- Per-game React contexts (`game/blackjack/BlackjackGameContext.tsx`,
  `game/hearts/RoundsContext.tsx`, `game/yacht/ScorecardContext.tsx`) stay in
  `game/<name>/` by design. They are **not** exempt from the lint rule; they pass
  because they import no UI.

**Game canvases on web.** The Skia canvases (`@shopify/react-native-skia`) are native. On
web, Mahjong and Star Swarm draw with their own Canvas 2D `GameCanvas.web.tsx`. Cascade
instead runs the same Skia code on web through Skia's web runtime, CanvasKit (WebAssembly),
so web demos show what the phones show (owner decision on #2960). Its route,
`screens/CascadeRoute.web.tsx`, loads CanvasKit from our own origin when Cascade opens and
only then imports the screen; nothing else loads it, and native bundles do not contain it.
Details and cost: [games/cascade.md](games/cascade-decisions.md#rendering-2960),
[PERFORMANCE.md](PERFORMANCE.md#cascade-on-web-canvaskit-2960). Any other web path that
imports `@shopify/react-native-skia` before CanvasKit has loaded breaks Skia on web, so keep
Skia imports behind a native file or the Cascade route.

### 3.2 Determinism, RNG and counters (#2985, #2999)

The rule: **an engine is replayable from `(seed, inputs)`.** Given the same
seed (or the same pinned random source) and the same sequence of moves or
ticks, it produces the same states, ids included. Saved games store the whole
state, so the app never replays a game to restore it; replayability is what
lets tests, golden fixtures, seed banks and the balance simulator pin a game
exactly. Everything below follows from it.

**One LCG.** `frontend/src/game/_shared/seededRng.ts` exports
`createSeededRng(seed)` (one 32-bit LCG, `state / 2^32`, so a draw is always in
`[0, 1)`), `lcgNext(state)` (one step, for an engine that keeps its own LCG
state), `createRngSlot()` and `RandomSource`. Seeded deals use it directly:
Solitaire and FreeCell shuffle with `createSeededRng(seed)` for a seed from
their `seeds.json` bank (the same generator `backend/scripts/gen_*_seeds.py`
mirrors), and Mahjong's `createGame(layout, seed)` does the same when it is
given a seed. `_shared/simRandom.ts` (Mulberry32) is the simulators' separate
generator; do not use it in engines.

**The `setRng` test seam.** Randomness that is not dealt from a seed goes
through a per-engine slot, `const rngSlot = createRngSlot()` with
`export const setRng = rngSlot.setRng`: Solitaire and FreeCell (which bank seed
to deal), Mahjong (an unseeded deal and the in-game shuffle), Twenty48 (tile
spawns), Blackjack (the shoe), Hearts (the deal and the AI's noise) and Yacht (the dice).
The slot defaults to `Math.random`, so live play is not replayable for these
draws; tests pin them with `setRng(createSeededRng(seed))` and restore
`Math.random` afterwards. Each engine owns its slot, so pinning one engine
never moves another. Sudoku's `loadPuzzle(…, rng = Math.random)` and Cascade's
spawn selector take the source as a parameter instead.

**Module-level counters.** Ids that must be unique across a game live outside
the game state, in module `let`s:

| Engine     | Counter                                                        | Set or restored by                                                                   | Test reset            |
| ---------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------- |
| Twenty48   | `_nextTileId` (`game/twenty48/engine.ts`)                      | `seedNextTileId(maxId + 1)` in `twenty48/storage.ts` `loadGame` (#698)               | `_resetTileIds()`     |
| Star Swarm | `_seed`, `_nextId`, `_nextBuddyId` (`starswarm/engine/rng.ts`) | `seedRng` in `initStarSwarm`; `engineCounters()` / `restoreEngineCounters()` (#2645) | `_resetIds()`         |
| 7 engines  | the RNG slot above                                             | `setRng`                                                                             | `setRng(Math.random)` |

The rules that follow:

- **A restored game restores its counters before its first move or tick.**
  A new process starts every counter over (ids from 1, Star Swarm's seed from
  42), so without this a resumed game reissues ids its pieces already hold
  (duplicate React keys in 2048, #698) and Star Swarm's random stream restarts.
  Twenty48 derives the counter from the saved tiles; Star Swarm saves
  `engineCounters()` with a paused run (`StarSwarmScreen`'s `savePausedRun`)
  and `pauseStore` calls `restoreEngineCounters(save.counters)` when it loads
  the run. Restoring only moves ids forward (never onto one this process has
  issued) and sets the seed. A new engine with a counter adds it to its save
  and restores it in the storage module's load.
- **Tests reseed.** A test that depends on ids or draws resets the counters
  (`_resetIds`, `_resetTileIds`) and pins the slot or seed in `beforeEach`;
  the Mahjong and Star Swarm golden replays (`__tests__/goldenReplay.test.ts`)
  compare a seeded run against a recorded fixture, Star Swarm's including the
  final `engineCounters()`.
- **`Math.random` is for cosmetics only.** A draw that cannot change a game's
  outcome (the background-music track, Mahjong's web noise texture) may use
  `Math.random`, or its own `createSeededRng` (Star Swarm's starfield).
  Anything that feeds the rules goes through the slot or the seed. Picking a
  seed is not a draw: Star Swarm's canvas seeds each live run from
  `Date.now() ^ Math.random()` and passes it to `initStarSwarm`. The Hearts
  PIMC search (`game/hearts/pimc/engine.ts`) takes its source as a parameter
  (default `Math.random`); only the dev-only debug-panel benchmark reaches it,
  so no play path draws from `Math.random` there.

**Known exception.** Star Swarm's power-up type (`pickPowerUpType`,
`engine/entities.ts`) and power-up drop X (`engine/collisions.ts`) still call
`Math.random`, and they do affect play. Seeding the LCG alone therefore does not reproduce a
Star Swarm run: the golden replay test stubs `Math.random` as well. Moving
those draws onto the seeded source would change Star Swarm's gameplay
sequence and needs its own golden re-record.

**The Star Swarm simulator.** The balance simulator
(`frontend/tooling/starswarm/`) runs the real engine, not a copy. It couples
to it in two ways only:

- **Tuning** (#2988): `tick`, `initStarSwarm` and `applyPowerUp` take a
  `Tuning` object defaulting to `DEFAULT_TUNING`; `engineVariant.ts` binds
  them to `DEFAULT_TUNING` plus a variant's overrides (§3.4). An override key
  that is not a `Tuning` field throws.
- **Counters**: the variant shares the real module's LCG and id counters. The
  harness seeds them per run (`_resetIds()`, then `initStarSwarm(…, seed)`),
  and to fork a run (`balance.ts`, the with- and without-Buddy branches) it
  takes `engineCounters()` at the fork and calls `_resetIds()` plus
  `restoreEngineCounters()` before the second branch, so both branches see the
  same ids and draws. Buddy draws ids from its own range (`BUDDY_ID_BASE`,
  #2880) so launching it does not shift the main stream.

### 3.3 Shared engine modules (#2986)

Rule-agnostic engine pieces live once under `frontend/src/game/_shared/` and
are headless and pure like the engines that import them:

| Module                         | Exports                                                                                              | Used by                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `_shared/seededRng.ts`         | `createSeededRng`, `createRngSlot`, `RandomSource` (§3.2)                                            | every seeded engine                                      |
| `_shared/cards/types.ts`       | `Suit`, `Rank`, `SUITS`, `RANKS`, `PlayingCard {suit, rank}`, `cardColor`                            | Solitaire, FreeCell, Hearts                              |
| `_shared/cards/deck.ts`        | `createDeck()` (ordered 52), `fisherYates(deck, rng)`                                                | Solitaire, FreeCell, Hearts                              |
| `_shared/cards/foundations.ts` | `Foundations<C>`, `emptyFoundations`, `withFoundation`, `isWin(f, deckSize)`, `canStackOnFoundation` | Solitaire, FreeCell                                      |
| `_shared/undoStack.ts`         | `UNDO_CAP` (50), `pushCapped(stack, entry, cap)`, `withUndo(prev, next, cap)`                        | Solitaire, FreeCell (`withUndo`), Mahjong (`pushCapped`) |

- Each game's `types.ts` re-exports the shared card names, so `Card`, `Suit`,
  `Foundations` and `cardColor` still import from `game/<name>/types`. A game
  extends `PlayingCard` for its own state: Solitaire's `Card` is
  `PlayingCard & { faceUp: boolean }`; FreeCell's and Hearts' are
  `PlayingCard`. The saved card shape (`{suit, rank[, faceUp]}`, in that key
  order) is unchanged.
- `fisherYates` always takes the RNG as an argument; engines pass a
  `createSeededRng(seed)` or their own slot's `rng`. There is no shared RNG
  slot. The deck order and draw order are part of every seeded deal (and are
  mirrored by `backend/scripts/gen_*_seeds.py`), so changing either is a
  behaviour change that breaks the `seeds.json` parity tests.
- `withUndo` stores whole-state snapshots (the snapshot's own `undoStack`
  emptied so they never nest) and appends `undoStack` after `next`'s fields.
  Solitaire wraps it to drop one-shot `events` and carry the live clock.
  Mahjong keeps its delta entries (#2961) and only shares the capped push.
- Game rules stay in the game: `validateMove`, `applyMove`, tableau stacking,
  hints and auto-complete are not shared. Blackjack's cards (`rank: string`,
  suit glyphs) are a different domain and do not use `_shared/cards`.

### 3.4 Star Swarm engine layout (#2988)

An engine that outgrows one file becomes a package behind a barrel: the
public module keeps its path (`game/starswarm/engine.ts`, now a pure
`export *` barrel, so no importer changes) and the code lives in
`game/starswarm/engine/`, one module per subsystem, each under the
`max-lines` gate with its own `__tests__/engine.<module>.test.ts`:

| Module             | Owns                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `registries.ts`    | The content lists (`POWERUP_TYPES`, `ENEMY_TIERS`, …) the per-wave stats are keyed by; imports nothing                          |
| `tuning.ts`        | Every tunable, the difficulty tiers (`DIFFICULTY_TIERS`), and the injectable `Tuning` / `DEFAULT_TUNING`                        |
| `rng.ts`           | The seeded LCG (`seedRng`, via `_shared/seededRng`) and the id counters; `engineCounters()` for saves                           |
| `geometry.ts`      | Béziers, overlap tests, the formation slot layout, path factories, proportional aim, `hashFrac`                                 |
| `roster.ts`        | Roster reads (leader tiers, Carrier armor and stage), the per-tick `TickCtx`, `mapKeep` / `mapFilterKeep`                       |
| `stats.ts`         | Per-tier dodge/flak counters and the run-wide counters                                                                          |
| `waveStats.ts`     | The per-wave stats record (#3245): open, `bumpWave`, close into a v1 snapshot, the wire format                                  |
| `entities.ts`      | Pickups, explosions, the power-up type roll                                                                                     |
| `extraction.ts`    | The `weaponsFree` / `playerFireAllowed` / `hazardsLive` gates, hazards, the autopilot, `clearTransientCombat`                   |
| `lightningBeam.ts` | The guns' layout (`GUN_LAYOUT`) and Lightning's beams (#3562): when on, their geometry, the pulse clock, #3709's swept hit test |
| `asteroids.ts`     | Rocks: entries, spawns, the threat contract, and the enemies' response to them (`tickAsteroidThreats`)                          |
| `buddy.ts`         | Buddy: station, attack runs, evasion, the fire it draws, the hits it takes                                                      |
| `carrier.ts`       | The Carrier: cadences, the volley seam, beam, attack run, and the event selectors                                               |
| `enemyPhases.ts`   | The per-ship phase machine (SwoopIn → Formation → Wiggling → Diving → Circling → Returning, Fleeing)                            |
| `enemies.ts`       | `tickEnemies`: the fleet-wide tick (dive scheduling, sway, the Carrier context, reinforcements, stragglers)                     |
| `collisions.ts`    | Bullets in flight and the single damage-resolution pass (`tickCollisions`, `applyBombBlast`)                                    |
| `powerups.ts`      | The player's volley, upgrade ladders, pickups, `applyPowerUp`                                                                   |
| `wave.ts`          | `initStarSwarm`, `buildWaveState`, `tick` (the pipeline order is in its header), the phase machine                              |

Modules only import downward in that order (no cycles), and the barrel is the
only thing outside the package that imports them.

**Tuning injection.** The tunables the balance simulator sweeps are fields of
a `Tuning` object; `tick(state, dt, input, tuning = DEFAULT_TUNING)`,
`initStarSwarm(…, tuning)` and `applyPowerUp(state, type, tuning)` thread one
object through the sub-ticks that read it — a property read per use, no
per-tick allocation, and the shipped game never passes one. The simulator
(`tooling/starswarm/engineVariant.ts`) binds those entry points to
`DEFAULT_TUNING` plus a variant's overrides instead of patching the engine's
source. Adding a sweepable knob means adding a `Tuning` field (defaulting to
the module constant of the same name) and reading it where the behaviour
lives; a prototype behaviour is a knob that is a no-op at its default.

## 4. Persistence and offline contract

**One write path.** Every game records its sessions the same way, and **no
game implements its own queue**:

```text
useGameSync → gameEventClient → PendingGamesStore + eventStore (device)
            → SyncWorker → POST /games, POST /games/{id}/events,
                           PATCH /games/{id}/complete
```

- `useGameSync` (`frontend/src/game/_shared/useGameSync.ts`) — the hook every
  game uses: the eleven game screens in `frontend/src/screens/` and
  Blackjack's `game/blackjack/BlackjackGameContext.tsx`. Only `SyncWorker`
  calls the `/games` write routes; screens only read (`api/stats.ts`).
- `PendingGamesStore` — pending games (creation metadata, completion summary)
  persisted across app restarts.
- `eventStore` — queued gameplay events and bug logs, by priority tier. On
  disk (#3333, `eventStoreChunks.ts`) each tier is a run of chunk keys,
  `event_queue_v1/chunk/<tier>/<seq>`, each a JSON array of at most 64 rows /
  32 KB, oldest first; `event_queue_v1/meta` holds the capacity-warning
  state. New rows go into the tier's last chunk, or a new one when they don't
  fit, so a save writes one chunk per tier it touches — at most ~16–32 KB
  plus its own rows, whatever the queue's size (the #2959 format kept a tier
  per key and rewrote the whole tier, ~1 MB per save at the cap). Eviction
  and the TTL sweep rewrite only the chunks they remove from and remove the
  ones they empty; adjacent chunks that fit in one are merged, so a tier
  holds at most about twice the chunks it needs (~80 keys at 5,000 rows).
  Writes across keys are not atomic, so rows only ever move into a chunk
  with a higher `<seq>`, and a chunk is removed only after the chunk its rows
  moved to was written: a crash can leave a row in two chunks, never in
  none, and the load keeps the higher copy and cleans the disk up. The
  first load also migrates the #2959 keys (`event_queue_v1/tier/<tier>`):
  their rows are written as chunks, one write at a time, and the old key is
  removed last, so an interrupted migration completes on the next launch.
  `clearAll` removes every `event_queue_v1/` key it finds. The tiers are
  mirrored in memory (#2959): the first operation loads them from
  AsyncStorage, every change writes the changed chunks back, and `peek`,
  `stats`, row updates and dead-lettering read only the mirror — so a game
  move costs one chunk write, not a re-read of the whole queue. `onStats`
  tells subscribers (the capacity-warning toast) the new stats after each
  change, so nothing polls the queue. `enqueueMany` (#3274) queues several
  events in one lock turn and one write per tier touched; `gameEventClient.enqueueEvents` reserves
  their `event_index` values contiguously and calls it. The gameplay
  recorder (`gameRecorder.ts` / `useGameRecorder.ts`,
  [GAME-CONTRACT §2.10](GAME-CONTRACT.md#210-recording-gameplay)) saves each
  unit of play that way, sized against the per-game caps in
  `eventQueueConfig.ts`.
- `SyncWorker` — uploads both: every 30 s (`SYNC_INTERVAL_MS`) while the app
  is active, on foreground and on reconnect (`NetworkContext`), and on demand
  through
  `flushQueuedGames()` (`game/_shared/flushQueuedGames.ts`) from screens that
  read server results — the result card (`lookupGameRank`), `useMyStats`,
  `LeaderboardScreen`, `HomeScreen` and `useDailyChallenge` — so a game just
  finished is uploaded before they ask. After a 5xx or network failure it backs
  off globally, exponentially (1 s → 30 min); after a 429 it backs off globally
  for the response's `Retry-After` when it has one (and delays the refused rows
  by it). An event row is deleted after a 2xx, and also when the server answers
  409 "Game is already completed." (below); a 400 or 403 dead-letters it (kept on the
  device, never re-sent); and `eventStore` drops rows older than 7 days and
  evicts over its cap (see "Queue cap" below). So a row that never got a 2xx
  can still leave the device. The interval is torn down while `AppState` is
  `background` or `inactive` and re-armed, with one immediate flush, on the
  return to `active` (#2959), so nothing wakes to read an empty queue. A
  flush takes one snapshot of the queue (one `peek`) and derives the per-game
  batches, the bug-log batches and the "all events delivered" check for
  completions from it; a game completed after the snapshot waits for the next
  pass, so its `game_ended` is always sent before its completion.
  - **No gameplay uploads mid-game (#3275).** Radio wake-ups dominate the
    network's battery cost, so while the app is in the foreground a session
    that is open (not completed, and opened or resumed by this process) sends
    only its lifecycle rows (`game_started`, `hand_resolved`, `game_ended`) on
    the 30 s schedule. Its gameplay rows are held until the session completes,
    the app goes to `background` (one releasing flush as the interval is torn
    down; `inactive` alone releases nothing), or its oldest held row is
    `GAMEPLAY_HOLD_MAX_MS` (5 min) old. A flush that runs while the app is
    already in the background holds nothing. A killed process's open session
    is nobody's game at the next launch, so its held rows go out on the first
    flush; resumed, it is held again, with the fallback still measured from
    its oldest row. Held rows stay ordinary live rows: TTL, eviction, per-row
    backoff, 413 splitting and dead-lettering apply to them unchanged.
    The cost: with the queue at its cap and the device online, up to about
    5 min of the current session stays on the device, so eviction removes
    older rows that much sooner (the eviction order is in §5; replay rows are
    evicted after the granular and diagnostic data, #3276).
  - **Sampled-out sessions (#3279).** The replay dial (`replayDial.ts`, from
    `GET /games/catalog`) decides each session's mode once, at `startGame`. A
    `local` (not sampled) session sends only its lifecycle and keep-list rows
    (held as usual), in every case, and its other rows never block its
    completion; step 3 deletes them just before its `PATCH /complete`. Until
    then an error about that game (its event's `game.id` tag), a bug report
    or a crash on the last run upgrades it to `full`, unless the game's sample
    rate is 0. See [GAME-CONTRACT.md §2.10](GAME-CONTRACT.md#210-recording-gameplay).
- `displayNameSync` — one pending leaderboard join or leave (see below).
- `PendingGamesStore`, `eventStore` and `displayNameSync`
  (`pendingGamesStore.ts`, `eventStore.ts`, `displayNameSync.ts`) are
  AsyncStorage-backed and survive app kill. `useGameSync`'s and `SyncWorker`'s
  own state (the active-play window, the backoff) is in memory only and does
  not.

Nothing else writes a game's result. The result card submits nothing: it only
asks `GET /games/{id}/rank` where the synced game landed (#2677; §14). There
is no per-game "name attach" either — the name is the player's (below). The
old offline score queue is gone (#2644); what older builds left under its
AsyncStorage key is cleared at launch and by "Delete my data"
(`game/_shared/legacyScoreQueue.ts`). Daily Word's
`POST /daily-word/guess` checks each guess against the server's answer during
play; it is not a result write.

**In-progress saves and device stats (#2987).** Each game keeps its resumable
game (and any device-only stats, best score or progress) in AsyncStorage
through `game/_shared/storageSlot.ts`, not its own copy of the plumbing. A
game's `storage.ts` holds only its key, the check of a stored payload and any
migration or normalising around it; the keys and the bytes written are the
game's own and have not changed (`_shared/__tests__/storageCompat.test.ts`
replays saves recorded from the pre-#2987 modules).

- `createJsonSlot` — the saved game. `load` resolves null when nothing usable
  is stored. A payload that can't be read or parsed, or whose loading throws,
  is removed and reported as a Sentry _warning_ (`captureMessage`): the
  screen recovers by starting fresh. A payload that parses but fails the
  game's check is removed silently (Blackjack, 2048, Yacht and Daily Word
  leave it stored instead; Hearts and Sudoku report it). Save and clear
  failures are reported with `captureException`. Nothing rejects.
- `createRecord` — a value that always loads (stats, a best score, Mahjong's
  layout progress): its fallback when nothing is stored or it can't be read,
  the failure reported with `captureException`, and the stored value left
  alone.
- Every report is tagged `{ subsystem: "<game>.storage", op }`. Sort's
  storage used to swallow every failure; it now reports like the others, and
  a failed read keeps its progress and level cache stored (as Sudoku's does).
- When a game saves is the screen's decision (most after every move;
  Mahjong debounced, #2961), not the slot's.

**Personal best (#3757, owner decision #3798).** Every game that keeps a best
keeps it through one module, `game/_shared/personalBest.ts`, not its own
record. The device is the source of truth; nothing writes the server, and the
only read is the one-off seed below (#3802).

- **API.** `getBest(game, variant?)` (0: none), `getBests(game)` (by
  variant), `recordResult(game, variant?, value)` → `{ best, improved,
isNewBest }`, `readBests`/`recordBests` (below, for Sort), and
  `judgeResult(game, prior, value)` for screens that read
  the best when a game starts and decide its end synchronously. The "new
  best" rule stays `bestOf`: the first result sets the best but is never a new
  best (Yacht's solo end beat counts the first game as a win itself).
- **What "best" means** is each game's metric from before #3757
  (`personalBestGames.ts`): highest score (Cascade, Star Swarm, 2048, Yacht
  solo, at most 1575), fewest moves in a win (FreeCell), fastest win
  (Solitaire), fastest solve per mode and difficulty (Sudoku,
  `"classic.easy"`), fastest clear per layout, never under the 36 s floor
  (Mahjong), fewest moves per catalog level (Sort, #3821, variant = level id:
  `"1"`…`"120"`). A value that can't be a best (a 0 score, a broken clock, a
  0-move solve) is never stored. Blackjack, Hearts and Daily Word keep no
  best.
- **Bests kept in memory (Sort, #3821).** Sort's bests are also its progress
  (its solved levels, and the leaderboard's `total_moves` sum), and its screen
  decides every solve from bests it holds in memory. It reads them with
  `readBests(game)` (`null` when storage couldn't be read or holds a newer
  build's record: it must then not write them back) and mirrors them with
  `recordBests(game, bests)`: merged in, the better value per variant winning,
  in one write and only when something improves. What the screen computes and
  submits is unchanged.
- **Format.** One AsyncStorage key per game, `personal_best_v1:<game>`:
  `{"v":1,"b":{"<variant>":<best>}}`, variant `"_"` for a game with none; a
  few dozen bytes per variant.
- **Older saves** (`cascade_best_score`, `starswarm.bestScore`,
  `twenty48_best_score_v1`, `yacht_best_score_v1`, `freecell_stats_v1`,
  `solitaire_stats_v1`, `sudoku_stats_v1`, `mahjong_stats_v1`) are moved in on
  the game's first read: merged with any new-format best (the better one wins,
  so nothing is lowered or lost), written once, and the old key removed only
  after that write lands. A failed write leaves the old key for the next read;
  the move is idempotent. Sort's `@sort/best_moves` (#3821) is moved in the
  same way, but only once `@sort/catalog_version` names this build's catalog
  (a key read alongside, never removed: `legacy.context`): until the catalog
  migration has run, the old key may hold the random levels' bests, so it is
  left exactly as stored and counts for nothing (`legacy.read` returns
  `null`).
- **Seed from the server (#3802).** A reinstall's empty best is seeded once per
  game from `best_value` in the `GET /stats/me` response the app already
  fetches (`useMyStats.rememberMyStats` → `game/_shared/personalBestSeed.ts`):
  no request of its own, nothing written to the server. Only games whose
  server `best_value` is the local metric, matched by `best_label_key`: Cascade,
  2048, Star Swarm (score) and FreeCell (moves). Not Solitaire (server: score,
  local: fastest win), Sudoku (one server best, local per mode and
  difficulty), Mahjong (per layout), Yacht (server counts every mode, local is
  solo) or Sort. A game with a local best is never touched, so a local best is
  never overwritten and a seeded game is never seeded again; offline or with
  no matching stat nothing happens and the next stats response tries again.
  Kill switch: backend env `PERSONAL_BEST_SEED_ENABLED` (Render), served on
  `GET /games/catalog` as `personal_best_seed: {enabled}` and taken by
  `replayDialSync` (held as `personalBestSeedDial.v1`; default on after 7 days
  unconfirmed; with no value held or fetched yet nothing is seeded, the next
  stats response retries). A server value outside 1..10,000,000 is ignored, and
  nothing is seeded while "Delete my data" runs (`deletingData.ts`, set before
  its network delete). Local bests survive that deletion by current policy
  (#3888). Volume and cap: [DATA-INVENTORY.md](DATA-INVENTORY.md).
- **Fail-safe.** Nothing rejects. A record that can't be parsed reads as no
  best (a Sentry warning, and the record is removed); a value that can't be a
  best is dropped. A record in a format version this build doesn't know (a
  newer build's, kept across a rollback) reads as no best and is left exactly
  as stored: nothing is written over it, and an older save still counts in
  memory but stays stored. A failed read writes nothing either, so a best it
  couldn't see is never overwritten. A game's reads and writes run in order.
  Each kind of failure (read, write, moving an older save in, a corrupt
  record) is reported to Sentry at most once per app session per game
  (`sentryThrottle`), so broken storage can't send an event per move.
- **Cost.** No server I/O of its own (the seed above reads a response the app already fetches); Sentry bounded as above. Storage writes only when a best improves (plus the
  one-off move of an older save); no work on the frame or gesture path: the
  best is read when a game starts and recorded once when it ends (2048
  records as the live score passes the best, as its old record did). Each
  game's bests are cached in memory once read or written, so storage is read
  about once per game per session: a 2048 move that raises the best costs one
  small `setItem` and no read (it was one `getMany` plus one `setItem`).

**Identity and leaderboard name (#2624, #2519 decisions 17–18, #2778).** A
player is their player id: the app's `game_session_id`, sent as `X-Session-ID`
(one per install; a reinstall or a new device is a new player until accounts,
#1047). Their public name is a property of the player, not of a game, and it
is **generated by the server, never typed** (decision record:
[LEADERBOARD-IDENTITIES.md](LEADERBOARD-IDENTITIES.md)). The server keeps one
per player (`players` table): `PUT /players/me` (no body) joins the boards and
assigns a name such as "Brave Otter 4821", `POST /players/me/reroll` swaps it
for another generated one, and `DELETE /players/me` leaves. Every leaderboard
ranks only players who have joined, counts all of their finished games, and
shows the current name, so a new name applies to all of their history at once.
A player who hasn't joined is on no board.

The app keeps **one** pending intent, join or leave, in an AsyncStorage slot
(`displayNameSync.ts`). The latest intent wins, and the slot is cleared only
once the server confirms it. It is flushed on reconnect and foreground
alongside the queues above, and on launch. A leave is stored in the slot
before the device forgets the name, so the DELETE can't be lost (launch
finishes a device clear a kill interrupted). The generated name reaches the
device from the join's response. At launch (after the flush) and when Profile
opens online, the device's copy is refreshed from `GET /players/me`, because
the server is the source of truth: migration 0030 replaced typed names. A name
typed on the device before #2624 that the server was never sent becomes a
join, once. "Get a new name" is online only.

**Safe replays (idempotency).** Retries are the normal case, so every write
the app makes is safe to repeat (`backend/games/sessions.py` module docstring):
`POST /games` dedupes on the client game id (`create_game`); events dedupe on
`(game_id, event_index)` (`INSERT … ON CONFLICT DO NOTHING`); a completed game
can't be completed again — the first completion wins and a replayed
`PATCH /games/{id}/complete` returns the row unchanged (`complete_game`), the
one exception being a row the stale-session sweep closed (#2621, below), which
a real completion replaces. `PUT /players/me` from a player who has already
joined keeps their name and writes nothing, and `DELETE /players/me` without
one deletes nothing (#2624, #2778). With the
name on the player there is no per-game name left to duplicate. The per-game
`POST /<game>/score` routes, which inserted a row per call, were removed in
#2644, and migrations 0026 and 0029 deleted the unattributable `*-anon` rows
they wrote (#2622). Rows the old instance writes during a deploy, after 0029
has run, are kept off the boards by their `*-anon` filter.

What we log:

- **Outcomes:** final score, completion / abandonment, duration, metadata.
- **Gameplay event logs:** per-move or per-action records, useful for analytics
  and for diagnosing reported bugs.

Player-submitted feedback, automatic Sentry diagnostics, and session-linked
internal bug logs are separate channels. Their current data flows and privacy
boundaries are documented in
[FEEDBACK-OBSERVABILITY.md](FEEDBACK-OBSERVABILITY.md); this architecture
section owns only the shared offline event/session pipeline.

**Result envelope (#2449).** `PATCH /games/{id}/complete` accepts an optional
`result` dict alongside `final_score` / `outcome` / `duration_ms`. Each game
module may declare a `result_model` (a Pydantic model, separate from the
creation-time `metadata_model`, which forbids extra keys); the validated result
is merged into `games.metadata` — a creation-time key wins on a collision
unless it holds `null` (`merge_result_metadata`, `backend/games/boards/limits.py`),
because leaderboards read partition keys such as `difficulty` (and the legacy
per-game leaderboard routes read `player_name`) from there — and an
invalid or oversized (> 8 KB) result returns 400 without completing the game
and is reported to Sentry (game type, failing field paths, error types — no
session id or values), because the app's sync worker dead-letters a 400. Modules with
`result_model = None` accept any dict. Result models ignore unknown keys so a
newer app build never fails completion against an older backend. Older app
builds that send no `result` keep working. The client passes the result block
explicitly as `summary.result` to `useGameSync.complete()`; the analytics
`game_ended` payload is never copied into it (#2619).

**Outcome (#2519 decision 11).** `games.outcome` carries the result, not
only the lifecycle. Games that can record a winner (`GameModule.has_winner`:
Yacht, Hearts, Daily Word, Blackjack, Mahjong, Twenty48, Cascade) record `win` /
`loss` / `push` (a tie); a `completed` row from such a game (solo Yacht, or a
Cascade build before #3699) is a finish with no winner, not a win. Score-only
games (Solitaire, FreeCell, Sudoku, Sort, Star Swarm) record `completed` — a
finished game with no win concept. `kept_playing` means the same; only Twenty48 builds from
before #2631 send it. `abandoned` is a quit, excluded from boards, stats and XP
by `games.filters.not_abandoned()`. The per-game rules live in one place, the
`GameOutcome` docstring in `backend/vocab.py`; `won` inside a result block is
only a daily-challenge input, not the win signal. Summary and per-game table:
[GAME-CONTRACT §1.2](GAME-CONTRACT.md#12-gameoutcome--outcome-vocabulary).

- **Client mapping.** A screen turns its result card's outcome into the
  recorded one with `recordedOutcome()`
  (`frontend/src/game/_shared/recordedOutcome.ts`: win→`win`, loss→`loss`,
  draw→`push`, ended→`completed`).
- **Generated vocabulary.** `HAS_WINNER` (each module's `has_winner`),
  `RESULT_OUTCOMES` and `LIFECYCLE_OUTCOMES` are generated into
  `frontend/src/api/vocab.ts` from the backend by
  `backend/scripts/gen_vocab_ts.py`; `backend/tests/test_vocab.py` fails on
  drift.
- **Runtime guard (#2642, PR #2744).** `assertOutcomeAllowed`
  (`frontend/src/game/_shared/outcomeGuard.ts`) checks every outcome as it
  leaves the app: `useGameSync`'s `complete()`, its own abandons, the outcome
  a progress snapshot reports, and `gameEventClient.completeGame`, which the
  killed-session sweep also goes through. A game with no winner recording
  `win` / `loss` / `push` throws `OutcomeNotAllowedError` in development and
  tests; in production the outcome is sent unchanged and the first violation
  per game and outcome is reported to Sentry.
- **The backend does not reject it.** `complete_game` only checks that the
  value is in `GameOutcome` — a 400 would dead-letter the game in the app. It
  does rewrite one case: an older build's certain win (a Mahjong cleared
  board, a Blackjack cash-out, the Twenty48 session that first reached 2048)
  is stored as `win` (`games/legacy_outcomes.py`, #2703).

**Abandons.** Only a session the player started (`markStarted()`) is ever
abandoned — on unmount, `start()`, `restart()` or `close()` over an open session. Those
same paths discard an untouched session instead (`gameEventClient.discardGame()`:
the pending game and its queued events are dropped, so it is neither completed
nor left pending). A game registers a progress snapshot so
the hook's own abandon carries the result block, and any explicit abandon the
screen still sends builds its result with the same helper.

**Duration.** `SyncWorker` sends the game's own `durationMs` (its active play
time) when it is > 0, and `null` ("unknown") for anything else — 0, missing or
negative (#2619). It never derives a duration from the pending game's
`completedAt − startedAt`: wall-clock time counts idle and backgrounded time as
play, so a Daily Word left open all day would record 12 h. A negative value
never reaches the server, where `duration_ms` is `ge=0` and would 400 the
whole completion.

**Duration fallback.** A game's own `durationMs` > 0 always wins. A game with
no timer of its own still reports one (#2684): `useGameSync` fills in the
time its active-play window has counted.

- The window counts foreground time only: `foregroundClock.foregroundNow()`,
  one app-wide counter that stops while `AppState` is `background` or
  `inactive`.
- It also stops while the game screen is blurred by a screen pushed on top
  (Stats, Leaderboard, Scorecard) and resumes when focus returns
  (`useIsScreenFocused`, #2735, PR #2743).
- Each idle gap between player-activity pings (`markStarted()`, `enqueue()`,
  `complete()`) adds at most `IDLE_GAP_CAP_MS` (10 minutes).
- It runs from mount, pauses at zero when a session ends (so a result card or
  a menu between games is never counted), and restarts from zero on
  `start()` / `restart()` after a pause, on `resume()` (a session resumed
  after a killed process counts from the resume), and on `resetPlayWindow()`.
- `complete()` sends the game's `summary.durationMs` when > 0, otherwise the
  window; the hook's own abandons send the progress snapshot's `durationMs`
  when > 0, otherwise the window. A window reading 0 sends nothing
  (`resolveDurationMs`: unknown). Blackjack sends no duration of its own, so
  the window applies.

Every rule, with the screens that call `resetPlayWindow()`, is in
[GAME-CONTRACT.md](GAME-CONTRACT.md) §2.3 "useGameSync". A game's own
clock pauses the same way, in the background and while covered
(`usePauseWhileAway`, #2750).

**Deferred create and killed sessions (#2654).** `startGame()` records the
session on the device only. `SyncWorker` sends `POST /games` and the session's
events once `markStarted()` (or a completion) marks it started, so a session the
player never started never reaches the server.

When the OS kills the app no unmount runs, so the next launch finds the pending
games the earlier process left open ("orphans") — decided by where the record
came from (read from disk, not created by this process), not by comparing
clocks, so a session of the current process is never swept. A game the player
resumes stays one game:

- **Startup sweep.** `gameEventClient` registers a sweep that the pending-games
  store runs inside its own `init()`, right after the load. `SyncWorker.flush()`
  awaits that `init()`, so no flush runs between the load and the sweep. An
  unstarted orphan is discarded (it never reached the server). A started orphan
  under 24 h old is kept for its screen to resume; one 24 h old or more — the
  age the server's sweep uses — is abandoned. All changes are written in one
  AsyncStorage write, and the discarded games' events are deleted in one pass.
- **Resume.** A screen that restores saved progress calls
  `useGameSync.resume()`. If a started orphan of that game type exists, the hook
  adopts its id: already started, no new create, no `game_started`, the event
  counter continues. Otherwise nothing changes and the screen starts its session
  as usual. Daily Word passes `{ puzzle_id }` so only that puzzle's session
  matches. Twenty48, Blackjack, Solitaire, FreeCell, Mahjong, Sudoku, Hearts,
  Daily Word, Cascade, Sort, Yacht and a paused Star Swarm run resume.
- **Fresh game instead.** When a session of the same type is marked started (or
  completed) without resuming, its type's orphans are abandoned then. If that
  happens before the load, the sweep abandons them.

Every orphan abandon goes through `completeGame()` (a bare `abandoned`,
`completedAt` = its last event, else its start, and no `durationMs`), so its
`game_ended` is queued before the game is marked completed and the PATCH waits
for it. A pending record saved by an older build has no `started` field: it
counts as started if its create was sent (`startedSynced`), it has an event
beyond `game_started`, or it was finished; otherwise it is an untouched session
and is discarded. The server's stale-session sweep (below) remains the
fallback for devices that never report back.

**Stale-session sweep (#2621, #2519 decisions 9 and 15).** A row still open
24 h after `started_at` was left by a killed app that never reported back.
`sweep_stale_games` (`backend/games/sweep.py`) closes the caller's own such
rows as `abandoned` — `completed_at = started_at + 24 h`, `duration_ms` left
NULL, `metadata.swept = true` — in one UPDATE. It runs **on read, per player**,
at the start of `GET /stats/me` and on the first page of `GET /games/me` (no
`cursor`; later pages continue a listing that was just swept,
`backend/games/router.py`). There is no scheduler, so a player who never calls
those again keeps their open rows (boards never read open rows). A sweep
failure is logged and the read goes on unswept. A swept row still counts as
open to the device: `append_events` accepts events for it, and a later real
completion replaces it (`complete_game`), so a long-offline queue still lands
its events and then its result.

**Events for a completed game.** Whenever a game's row already has a real
(not swept) completion, `POST /games/{id}/events` answers 409 "Game is already
completed." (`append_events`). `SyncWorker` deletes those rows quietly — no
Sentry error, no dead-letter (`isAlreadyCompleted` in `syncWorker.ts`) —
because retrying can't help; the completion itself still goes out, and a
replayed completion returns the row unchanged.

**A game the server 404s (#3492).** A 404 on `POST /games/{id}/events` or
`PATCH /games/{id}/complete` means the server has no such game, so `SyncWorker`
re-flips `startedSynced` and the next pass re-creates it (`POST /games`). For
the events path that re-create is capped at `MAX_GAME_REFLIPS` (5,
`eventQueueConfig.ts`) per game: the count is kept on the pending game
(`reflipCount`, persisted) and reset when the server accepts an event batch. The
6th 404 dead-letters the game's rows and forgets the game, like a terminal 4xx
on `POST /games`. Cost: at most 5 extra `POST /games` plus 6 failing requests
per game; the Sentry warning is throttled (one per key per session) and carries
`reflipCount`. A 404 on `PATCH /complete` is **not** capped: giving up would
drop the game's score, so it keeps re-creating and retrying.

**Queue cap.** `eventStore` holds at most 5,000 rows or 5 MB
(`MAX_ROWS` / `MAX_SIZE_BYTES` in `game/_shared/eventQueueConfig.ts`) and drops
rows older than 7 days; over the cap it evicts (see §5, and the
`eventStore.ts` header for the order it implements: bug logs, mid and
granular rows oldest-first, then replay rows a whole game at a time, and
lifecycle rows last). Pending games and their
completion summaries live in `PendingGamesStore`, not in this queue. If the
cap turns out to be too small in practice, that is a signal to revisit _how_
we queue — not a signal to bump the cap.

## 5. Eviction policy

The queue's priority number controls **sync/processing order**, not a simple
"evict P3 before P2 before P0" hierarchy. Capacity eviction uses an explicit
order (#486, #3276).

When the queue exceeds either the 5,000-row or 5 MB cap, it evicts in this
order, stopping as soon as it is back under both caps:

1. **The pool: P0 bug logs, P2 mid and P3 granular rows, oldest first.** The
   oldest row in that combined pool is evicted first, regardless of tier. A
   newer granular event can therefore outlive an older bug log. P3 is what an
   event type no game registers gets (diagnostics).
2. **P4 replay rows, a whole game at a time.** The replay tier holds the
   gameplay events that rebuild a game (turn_completed, roll, score, move, wave_completed,
   guess_submitted,
   bet_placed, ...), as `gameEventRegistry` marks them. A replay with rows
   missing is useless, so eviction drops all of one game's replay rows, the
   least recently active game (the one whose latest row is oldest) first, then
   the next game, until the queue is under its caps. The game being played
   holds the newest rows, so it goes last, and only if it is the only game
   left. One eviction can select several games. The queue remembers the last
   64 games it evicted this way (a game only if some of its replay rows
   actually left; saved under `event_queue_v1/evicted`, written ahead of the
   delete (if that write fails the save still lands but deletes no replay
   row, so the queue can stay over its cap until a later write works, but
   never past `HELD_OVERAGE_FACTOR` (2) times `MAX_ROWS` or `MAX_SIZE_BYTES`:
   beyond that the save is rejected and the games stay intact), so it
   survives a
   restart; a kill between the marker and the delete, or a failed unmark write
   followed by a kill, can leave an intact game marked, which loses the rest of
   that game's replay but never corrupts one) and drops their later replay rows on enqueue instead
   of storing a suffix with no start. It reaches this step only when the pool is empty, and walks the tier
   once.
3. **P1 lifecycle rows are protected.** These events describe the
   load-bearing game lifecycle (`game_started`, `game_ended`,
   `hand_resolved`). If nothing else is left, P1 is still FIFO-evictable:
   last-to-evict, not permanently immune to the hard cap.
4. Rows older than the queue TTL are removed independently of capacity
   eviction.

This policy is enforced by `eventStore.ts` plus the queue-cap tests. It
replaced the older pure tier-walk policy because preserving fresh events
sometimes requires evicting older nominally "higher-priority" rows.

Rows queued before the replay tier existed stay in the P3 granular and P2 mid
tiers (they are not re-tiered on load) and are evicted as part of the pool.

Eviction runs against the in-memory mirror (#2959): the row and byte totals
are kept per row as rows enter and leave, so the check after an enqueue is
O(1) while the queue is under its caps, and a pass over the pool only happens
when it is over. The order above is unchanged. On disk (#3333) the oldest
rows sit in each tier's first chunks, so an eviction rewrites only the chunks
it removes rows from (and removes the ones it empties).

The current priority assignments still matter for batching/sync behavior:

| Tier   | Typical contents                                       |
| ------ | ------------------------------------------------------ |
| **P0** | Bug logs                                               |
| **P1** | Lifecycle events                                       |
| **P2** | Mid-tier: an event with no type; rows queued before P4 |
| **P3** | Granular: diagnostic events no game registers          |
| **P4** | Replay: gameplay events that rebuild a game            |

Bug/event priority is assigned automatically by the client; users do not choose
a priority.

## 6. Boundary security

Even though the server is not a referee, it remains the security boundary:

- Every endpoint validates input shape and types.
- Every endpoint is rate-limited (per the security standard in `~/.claude/standards/security.md`, outside this repo).
- Payload size caps on every POST.
- Content sanitization on any user-supplied text (player names, bug report
  bodies, etc.).
- Database access through the ORM only — no raw SQL, no string-built queries.
- Auth and authorization on anything user-scoped.

This layer is anti-OWASP, not anti-cheat. The fact that we trust the client
about _game rules_ does not mean we trust it about _the request_.

## 7. Multi-player

When multi-player ships, it is server-authoritative. The MP server uses the same
TypeScript rule engine the SP client uses (§3). One rule engine, two execution
contexts.

Multi-player does not get its own application — it lives in this repo, sharing
identity, persistence, the event pipeline, and the UI shell. The MP service
architecture (Node sidecar, embedded JS runtime, separate service) is deferred
until at least one MP game design is on the table.

## 8. Escape hatch

The default answer is **no.** Server-authoritative single-player is not allowed
in this repo because it fragments the architecture. If a game appears to require
it — for example, server-side physics, daily-content tamper resistance, or
prize-stakes tournaments — **stop and discuss before writing code.** Three
possible outcomes:

1. **Redesign to fit.** Many "we need server authority" instincts come from
   anti-cheat reflex, not real requirements. Preferred outcome.
2. **Accept as a documented exception.** Captured in this file, with a written
   reason and the constraint kept narrow.
3. **Carve out as a separate application.** If the requirement is real and the
   constraint is broad (e.g., a prize tournament platform), the game does not
   belong in BC Arcade.

Do not silently introduce server-authoritative single-player for a new game.

## 9. Implications for current games

Existing games that don't fit the policy are **not** critiqued here. They are
tracked in:

- **#893 — Trouble-game migrations.** Its original findings no longer hold in
  the code: Yacht's server-side gameplay routes were deleted (#896) and its
  score routes with #2630 — `backend/yacht/` is a `GameModule` descriptor only;
  Blackjack's server-side engine was deleted (#897), so its one rule engine is
  `frontend/src/game/blackjack/engine.ts`; and Star Swarm's and FreeCell's
  leaderboards are not in memory — both rank finished `games` rows on the
  generic boards (#2626, #2632).
- **#894 — Shared TS rule engine epic.** Audit existing engines for headlessness
  ahead of multi-player work, including Mahjong's
  (`frontend/src/game/mahjong/engine.ts`).

Both issues note that "first step is further research" — the snapshots in those
issues are not authoritative.

**Leaderboards.** Every game's board is served by the generic routes
(`GET /games/leaderboard/{game_type}`, `backend/games/boards/`), from a
`board` each `GameModule` declares; no game has its own leaderboard store. The
rules are the same for every game — most importantly **one entry per player**
(#2519 decision 12): rows are grouped by player (`session_id`, the install,
until accounts in #1047) and only each player's best row is listed and
ranked, so a replay that doesn't beat it never appears. Only players who have joined the
leaderboards rank, under a server-generated name (decisions 17–18, #2778). The rules and routes are in
[GAME-CONTRACT.md — Leaderboard routes](GAME-CONTRACT.md#leaderboard-routes-2618);
each game's board (metric, direction, partitions, cap) is in §1.3 there and
in its own page under [`docs/games/`](games/). The per-game score and
leaderboard routes (e.g. `POST /solitaire/score`, `GET /solitaire/scores`,
`GET /freecell/leaderboard`) were removed in #2644; they now answer 404.

## 10. Premium entitlements

BC Arcade has a server-authoritative premium access layer that is independent of
game rule enforcement. Entitlements control _which games a session may open_, not
how those games behave once open.

How purchases feed this system (store verification, the `purchases` table, restore,
refunds, the product catalog) is specified in [IAP.md](IAP.md). Purchases write
`game_entitlements` rows; they do not add a second entitlement model.

### 10.1 How it works

1. The client calls `GET /entitlements` on startup and on every foreground-resume.
   Purchase and restore responses also carry a fresh token ([IAP.md §8.2](IAP.md#82-endpoints)).
   If a fetch fails with a network error and no premium games are cached, the
   client also re-fetches once on each offline → online edge (`useNetwork()`),
   or at once if the launch fetch failed while already online, until a fetch
   reaches the server or a token is applied (#3868). A cached unlock or a
   non-network failure (401/5xx) arms no retry.
2. The server returns an **RS256-signed JWT** containing:
   - `sub`: session_id
   - `entitled_games`: array of game slugs the session may access
   - `iat` / `exp`: issued-at and expiry (24-hour TTL)
3. The token is cached in AsyncStorage by `EntitlementContext.tsx`.
4. Before navigating to any premium game, the context checks `entitled_games`.
   If the game is absent, the UI shows the paywall instead ([IAP.md §9](IAP.md#9-frontend-contract--841)).

### 10.2 Offline grace period

The client may reuse the cached entitlement set for **7 days past JWT expiry**
when it cannot refresh (reviewed for paid access and retained: [IAP.md §10](IAP.md#10-entitlement-refresh-policy)). If the cache is missing or beyond the grace period,
premium access is denied locally until the app reconnects. Free games remain
accessible.

The cache is read when the launch fetch fails, and when any `refresh()`
(foreground, reconnect or on demand) fails with a network error before any
entitlements are loaded (it superseded the launch fetch, whose own fallback is
then dropped, #3879). The reconnect retry is armed before that cache read and
disarmed after it only if the cache unlocked premium games. Once entitlements
are held, a refresh that fails with a network error keeps them as they are and
does not re-read the cache, so a transient error cannot downgrade access. (A
fetch that returns an expired or undecodable token still falls back to the
cache, as before.)

This grace is client-side continuity only. Once online, current server
authorization comes from the session's database entitlement rows, not from a
client-presented JWT claim.

### 10.3 Server authorization

The JWT is the app's signed entitlement cache; it is **not** the server's
authorization credential.

Server-side premium checks use the validated `X-Session-ID` and current
`game_entitlements` rows:

- generic `POST /games` calls `check_entitlement` before creating a premium
  game session;
- a premium game's own backend router uses
  `require_entitlement(game_slug)` when it exposes game-specific endpoints;
- shared game operations remain scoped to the session that owns the game row.

This means editing/decoding the cached client JWT cannot grant server-side
premium access. An already-open game is allowed to finish under the product rule
that entitlement changes do not interrupt gameplay.

The current session id is a client-held UUID, not an authenticated account
credential. It is still the only thing that proves a caller owns a player's data
(`/me` reads and deletes by it), so it is minted only from a CSPRNG and fails
closed (#3303). `generateUUID()` in `frontend/src/game/_shared/uuid.ts` tries
`expo-modules-core` `uuid.v4()` (the native CoreModule's `uuidv4`: iOS `UUID()`,
Android `UUID.randomUUID()` over `SecureRandom`; web `crypto.randomUUID`), then
`globalThis.crypto.randomUUID`, then `globalThis.crypto.getRandomValues` (web
pages outside a secure context). Hermes, React Native and Expo's runtime install
no `crypto` global, so on release iOS and Android builds the native CoreModule is
the source. It is the primitive `expo-crypto` wraps, without adding an
encryption library to the export-compliance surface. With none of them it throws
`CsprngUnavailableError`. `getOrCreateSessionId()` (`session.ts`) then stores
nothing, reports to Sentry once per launch and rethrows; `httpClient` rejects the
request without sending it, and `syncApi` returns a synthetic status 0 so the
sync worker backs off with rows still queued. `syncApi` does the same when
AsyncStorage throws while reading or storing the id (#3321): it never sends a
made-up id, which the backend would 400 and the worker would dead-letter. It
reports the first such failure per launch to Sentry (throttled; error class
only, never the id or the error text). An id already in storage is returned
unchanged (no rotation), except an id the removed predictable fallback
minted (`isLegacyFallbackId`, #3325): it is re-keyed once on read, after the old
player's queued games, events and bug logs and their cached entitlement token,
streak and daily-challenge answers are dropped (`sessionRekey.ts`); if any drop
fails, the legacy id stays stored (never returned) and the next call retries. Each mint adds a `session` breadcrumb naming
the source, never the id. Game, event and bug-row ids use the same generator.
The paid-IAP ownership/replay gate and the exact current trust model
are documented in [../SECURITY.md](../SECURITY.md).

### 10.4 Dev override

Set `ENTITLEMENT_DEV_OVERRIDE=true` in the backend environment to skip all
entitlement checks and grant access to every game. Never set this in production.

### 10.5 Key files

| Layer                            | File                                                                     |
| -------------------------------- | ------------------------------------------------------------------------ |
| Backend — JWT issuance           | `backend/entitlements/service.py`                                        |
| Backend — Route guard            | `backend/entitlements/dependencies.py`                                   |
| Frontend — Token cache & context | `frontend/src/entitlements/EntitlementContext.tsx`                       |
| DB — premium flag                | `backend/alembic/versions/0014_game_types_premium_cat.py`                |
| DB — entitlement rows            | `backend/alembic/versions/0015_add_game_entitlements.py`                 |
| DB — purchases, links, events    | `backend/alembic/versions/0031_add_purchases.py`                         |
| Backend — purchase routes/logic  | `backend/purchases/` ([IAP.md §8.4](IAP.md#84-implementation-notes-840)) |
| Store product catalog            | `frontend/src/entitlements/premiumProducts.json`                         |

### 10.6 Adding a premium game

1. Add `is_premium=true` in the Alembic migration that inserts the game row.
2. Add the game slug to `PREMIUM_GAMES` in `EntitlementContext.tsx`.
3. Add `require_entitlement("<slug>")` to every route in `backend/<game>/router.py`.
4. Document the tier in `docs/games/<game>.md`.
   4a. Add its store product to `frontend/src/entitlements/premiumProducts.json` and create the
   product in both store consoles ([IAP.md §2](IAP.md#2-catalog)); the premium-products drift
   tests fail until the catalog matches `is_premium`.
5. While v1.0 hides premium games (§10.7), also add the slug to `HIDDEN_GAMES` in
   `gameVisibility.ts` and its route to `PREMIUM_ROUTES` in `premiumRoutes.ts`
   (plus the unguarded screen in `App.tsx`'s `PREMIUM_SCREEN_BASES`). The
   `gameVisibility` / `premiumRoutes` tests fail if any of these sets drift.

### 10.7 Game visibility in store builds (v1.0)

Entitlement answers "locked or playable?". **Visibility** answers "does this game
exist in this build at all?" and lives separately in
`frontend/src/entitlements/gameVisibility.ts`.

v1.0 ships with the premium games hidden entirely — no tile, no route, no
locked screen — until IAP lands (epic #822). As of 2026-09-25 those are blackjack,
cascade, hearts, starswarm and mahjong (Blackjack and Yacht swapped tiers
on 2026-09-23 so the store build carries no simulated gambling; Mahjong and Sort
swapped tiers on 2026-09-24; Sudoku moved to free on 2026-09-25 with no
compensating premium swap — see §10.8). `isGameVisible(slug)` filters:

- the Home grid and chunk prefetch (`HomeScreen.tsx`);
- route registration — `App.tsx` registers premium screens from the
  `premiumRoutes.ts` registry (a game may own several routes — Blackjack has four);
- Profile — the tiles (sessions, completed, completion rate, time played, games
  tried, favourite by completed) and the per-game list are re-derived from
  visible games, and hidden-game rows are dropped from Recent Games, so earlier
  plays by a tester cannot resurface. Profile shows no cross-game score (#2637):
  each game's best appears only in its own row, in its own terms.

`SHOW_HIDDEN_GAMES = __DEV__ || EXPO_PUBLIC_TEST_HOOKS === "1" || isPreLaunchApiBuild()`,
so dev builds, e2e test builds and **pre-launch builds** keep all 12 games; a store
build shows 7 tiles.

**Disabled games.** `DISABLED_GAMES` (empty today) is a second compiled list for a
premium game switched off for a rework: a store build hides it even after the
premium games leave `HIDDEN_GAMES` (#2875), so the premium unhide cannot bring it
back. Internal builds still show it so the rework and the Playwright helpers have
a target. A disabled game stays premium (`PREMIUM_GAMES`, `is_premium`); its store
product is held back (`"enabled": false`, IAP.md §2), the paywall and the backend
purchase routes refuse it, and no Daily Challenge slate picks it
(DAILY-CHALLENGE.md §2). `metro/storeBundle.js` must keep excluding its screens
from store bundles (`storeBundle.test.ts`). The backend mirrors the list in
`backend/entitlements/service.py` (`test_disabled_games_match_the_frontend_list`).
Cascade was the only entry, from #3001 until its rework shipped (#3703); it is now
an ordinary premium game.

Tabs do not depend on visibility: every build has the same three — Lobby,
Profile, Settings — registered by `MainTabs()` from `navigation/mainTabs.ts`
(`mainTabs.test.tsx` fails on a fourth). The Star Swarm-only **Ranks** tab was
retired in #2634; a game's leaderboard opens from its result card and ⋯ menu
(the Home-stack `Leaderboard` route, #2633).

**Pre-launch builds (owner decision, 2026-09-19).** Until launch, internal
TestFlight / Play test builds keep every game visible and free. A build is
"pre-launch" only when it was compiled against the pre-launch API,
`https://dev-games-api.buffingchi.com` (`isPreLaunchApiBuild()` in
`game/_shared/envFlags.ts`) — the one backend that runs with
`ENTITLEMENT_DEV_OVERRIDE` (§10.4) and so grants every premium game to every
session. Anything else — the production URL, an unknown host, no URL — is a store
build (fails closed). There is deliberately **no flag to flip back before
launch**: pointing the release config at the production API hides the games and
ends the free entitlements in the same step. `gameVisibility.test.ts` reads the
real config to keep that true: the tracked `.env.production` must yield a store
build, `ci_post_clone.sh` may write only the pre-launch or the production API, and
only an Xcode Cloud workflow with `BC_API_TARGET=prelaunch` gets the pre-launch
one. An unset variable means production (`docs/IOS.md`, "API URL per workflow").

It is a compiled constant on purpose:

- **Not a new env var** — `frontend/ios/ci_scripts/ci_post_clone.sh` deletes
  `.env.production` and rewrites `.env` on every Xcode Cloud build, so a new
  `EXPO_PUBLIC_*` flag would silently vanish and could ship premium games to
  App Review. (`EXPO_PUBLIC_API_URL` is exempt: it is one of the two vars that
  script itself writes.)
- **Not server-driven** — the binary App Review approves must be the binary users
  get (guideline 2.3.1). The API URL is inlined at build time, so this still holds.

Store screenshots must therefore come from a release build without test hooks.

The gate is the build flavour, not the platform: the **Render web build hides
the premium games too** (owner decision, 2026-09-20). Web is unmonetized, and
nothing premium should be free anywhere. That is the production site
(`bc-arcade-frontend`, built against the production API). The `dev`-branch
staging site (`bc-arcade-frontend-dev`) is built against the pre-launch API, so
like TestFlight it shows all 12 until launch.

A leaked `EXPO_PUBLIC_TEST_HOOKS=1` would unhide everything. Android release
builds refuse to run when the flag is set (`docs/ANDROID-CI.md`, "Release bundle
guard"), `scripts/check-build-env.js` rejects it for the Render web build, and
Xcode Cloud rewrites `.env` on every build (it does not check the workflow's own
environment variables — never add the flag there). `frontend/metro.config.js`
keys Metro's cache on `EXPO_PUBLIC_*` values so a stale transform from a
test-hooks build can never be reused by a store build on any platform.

**Lobby grid (#4005).** `lobbyColumns(width)` in
`frontend/src/components/home/lobbyColumns.ts` picks the Home tile columns from the
window width: `< 360` → 1, `< 700` → 2, `< 1000` → 3, otherwise 4 (rotation and split
view recompute through `useWindowDimensions`). A short last row is padded with
invisible spacer cells (`testID="lobby-spacer"`, hidden from accessibility) so every
tile keeps the column width. The tile icon slot is `TILE_ICON_ZONE` (68 pt) from the same
module; art drawn in it (emoji 44 pt, Star Swarm image and Cascade icon 56 pt) must fit.
Locked and unlocked Play buttons both carry a 1 pt border so tiles are the same height.

**Lobby tile type (#4006).** Title 16 pt (line height 20), description 12 pt (16), button
label 13 pt in sentence case, letter-spacing 0.2 (constants in `lobbyColumns.ts`); nothing
in a tile is below 11 pt. Every tile `Text` sets `maxFontSizeMultiplier={LOBBY_MAX_FONT_SCALE}`
(1.5), so Dynamic Type / Android font size grows tile text by at most 1.5x. No tile text has
a fixed height: `lobbyTileTextSizing(fontScale)` returns `minHeight`s that scale with the
window's `fontScale` (capped at the same 1.5, rounded up to whole points): the description reserves 3 lines, or 5 once
`fontScale > 1` (`numberOfLines` to match), and the title 1 line, or 2 once `fontScale > 1`, so a title wraps
instead of truncating and tiles in a row stay equal. The button reads `common:play`
("Play"); the tile's accessibility label is the game's `game.playLabel`, kept on the
`GameCard` entry rather than keyed by translated title.

**Lobby order (#4009).** Tiles follow `allGames` in `HomeScreen.tsx`, a fixed order with Daily
Word first (the daily game) and every other game in its existing relative slot. Store builds
show Daily Word, Yacht, 2048, Solitaire, FreeCell, Sudoku, Sort Puzzle. The order never changes
with play history or saves (owner decision: muscle memory); hidden games keep their slots when
unhidden (#2875).

**Lobby tile status (#4008).** A tile can show one status line from this device's storage, in the
description's slot (so it keeps the reserved lines and rows stay equal): **Resume** ("In progress",
accent text, and the button reads "Resume", the label adds ", in progress, tap to resume") over
**Done today** (Daily Word, tertiary text) over **Best** (muted, in the game's own unit: a score, a
`m:ss` time for Solitaire, "Best moves" for FreeCell). A locked tile shows none. Each game
contributes a `getLobbyStatus()` in `game/<name>/lobbyStatus.ts`, listed in
`components/home/lobbyStatusReaders.ts`; `useLobbyTileStatus` runs them all in one `Promise.all`
after first paint (`setTimeout(0)`), on mount, on Home's `focus` and on app foreground, and the grid never waits
on them. The resume rule lives in the game's `lobbyStatus.ts` (`isResumable`); Yacht's is also what
`startYacht` uses, so the tile and the tap agree (#2203). Most other screens always reopen a stored
game, so their rule only decides the label: a game in progress is one that is not over and has had a
move. **Sort is the second whose tap must match:** its screen opens on the level grid, so while the
tile says Resume the tile navigates to `Sort` with `{ resume: true }`, and `SortScreen`, once its
progress has loaded, runs the same `handleContinue()` as the level grid's Continue button (once, and
the param is cleared). Sort's `isResumable` (a level plus an unfinished board, on this build's level
catalog) is also what the grid uses to offer Continue. Shown for: Yacht, 2048, Solitaire, FreeCell,
Sudoku, Sort (Resume), Daily Word (Done today), and Best for Yacht, 2048, Solitaire, FreeCell.
**Not listed:** the hidden games (their storage is never imported or read, so a store bundle holds
none of it); Sudoku and Sort show no best (one per mode and difficulty, one per level). The reads are silent and write-free: a save or best that cannot be read, parsed or checked reads as no status and is left as stored (no removal, no Sentry event, and an older-format best is not moved in: the best comes from `peekBests`, not `getBest`). They run on mount, on Home's `focus` and when the app returns to the foreground, so "Done today" is derived again against the current date (with Home open and the app in the foreground across midnight, it stays until the next focus or foreground; there is no timer). Keys read: `docs/DATA-INVENTORY.md` §3.

### 10.8 How the free/premium split is decided

The split is **criteria-driven, not quota-driven.** The original 6/6 was an
artifact of the launch-review pass (six tiles shown to reviewers, six hidden
pending IAP) — it was never a design target, and the roster will keep growing,
so nothing should be swapped just to keep the count balanced. Judge each game
against these, roughly in priority order, and let the ratio fall out wherever it
lands:

1. **Compliance/rating risk (hard constraint).** Simulated gambling, violence,
   or other rating-raising mechanics push a game to premium regardless of
   anything else — this is the only non-negotiable criterion. It's why
   Blackjack and Star Swarm are premium.
2. **Perceived paywall value.** Would someone who's never paid look at this and
   think "that's worth unlocking"? Deep content banks, real AI opponents, a
   skill ceiling — these read as premium. A shallow, single-session mechanic
   doesn't, however polished.
3. **Free-tier onboarding pull.** Name recognition and zero-friction appeal —
   the games that get someone to open the app a second time before they've
   spent anything.
4. **Genre coverage in the free tier.** A non-paying player should get a
   complete arcade, not five variations on one genre.
5. **Engineering churn cost (tie-breaker only).** Swapping a game's tier
   touches the migration, both entitlement registries, the daily-challenge
   goal pool, and the e2e specs — real but bounded, and never a reason to keep
   a game on the wrong side of #1–#4.

### 10.9 Premium difficulty levels

**Product policy:** [PRODUCT.md](PRODUCT.md#monetization) permits premium access
to complete games, not paid levels or modes inside a free game. No premium
difficulty levels are configured. The machinery below exists in the client,
but must not be used to create freemium gameplay; #1129 needs review against
this policy before any level is listed.

The existing mechanism can mark a single level of a game as premium (#1129). List it under the game's
key in `PREMIUM_LEVELS` (`frontend/src/entitlements/premiumLevels.ts`); none
is listed yet. Every level picker (the shared `DifficultyPicker`, the Star
Swarm tier picker, the Blackjack table cards and Next Table) goes through
`usePremiumLevels`, which shows the level with a lock and, when it is tapped,
opens `PremiumLevelNotice` ("part of BC Arcade Premium, coming soon") instead
of starting it.

The pickers are not the only guard. Every new game starts through
`useLastDifficulty`'s `rememberDifficulty` (Blackjack: `handleTableSelect`),
which turns a premium level into the game's default. That covers Play Again,
Quick Restart and a remembered level that has since become premium. A game
already in progress at such a level (a resumed save, a paused run) plays on. A
game's default level must never be premium; `useLastDifficulty` warns in dev
if it is. Nothing unlocks a listed level until IAP lands (epic #822); gate
`isPremiumLevel` on the entitlement then.

Each game also remembers the difficulty it was last started at
(`game/_shared/lastDifficulty.ts`, key `<gameKey>.difficulty`) and opens its
picker on it. Yacht keeps its own mode-and-difficulty preference
(`yacht_pref_v1`).

## 11. Database topology and environments

Three tiers, and no tier ever points at another's data:

| Tier       | API                                | Database                                                  | Sentry environment |
| ---------- | ---------------------------------- | --------------------------------------------------------- | ------------------ |
| Production | Render `bc-arcade-api` (`main`)    | **Supabase** Postgres, via the session pooler (port 5432) | `production`       |
| Dev        | Render `bc-arcade-api-dev` (`dev`) | **Supabase** `dev` branch (own database, session pooler)  | `development`      |
| Local + CI | uvicorn / pytest                   | SQLite (`tests/conftest.py` creates it)                   | `development`      |

- **Schema has one source: Alembic.** Both Render APIs run `alembic upgrade head`
  on every boot, so a merged migration applies itself on the next deploy. Supabase
  is used as plain Postgres — no Supabase CLI migrations, no branching, no
  PostgREST. Its **Data API is switched off**: Alembic's `public` tables carry no
  RLS, so the Data API would expose every table to anyone holding the anon key.
  (The Supabase MCP server is unaffected — it uses the Management API.)
- **Production started empty.** Nothing is ever copied from dev: no test scores,
  no dev-override entitlements.
- **The environment follows the wiring, not a switch.** The backend reads
  `ENVIRONMENT` (set per service in `render.yaml`; unset means `development`).
  The app derives it from the API URL it was compiled against
  (`frontend/src/utils/sentryConfig.ts`) — the same rule as game visibility
  (§10.7) — so pointing a build at the production API flips visibility,
  entitlements and the Sentry environment together.
- **Keep-alive.** `GET /health` never touches the database; `GET /health/db` does
  a `SELECT 1`. An external uptime monitor polls it so the database connection is
  exercised continuously and a pooler outage is visible.
- **Guards:** `test_render_yaml_prod_database_is_not_a_render_db` and
  `test_render_yaml_prod_does_not_set_dev_override`
  (`backend/tests/test_entitlements.py`) keep the blueprint from wiring prod to
  dev data or to the entitlement override.
- **Dialect policy (#2996).** Postgres is the only runtime dialect; SQLite
  exists for the test suite and CI's schema check. Service code never branches
  on `dialect_name(session)` (bar the exceptions listed below). SQL that differs between the two — reading a
  JSON key as a number or a flag, setting a flag, moving a timestamp — is a
  dialect-compiled element in `backend/db/jsonx.py` (`json_number`,
  `json_is_true`, `json_set_true`, `plus_hours`): one statement, compiled per
  dialect through SQLAlchemy's `@compiles`, with the SQLite body as the default.
  `games/boards/sql.py`'s `metadata_count` follows the same pattern. The only
  remaining dialect-aware code is the `insert()` constructor picked in
  `db/dialect.py` (SQLite's `ON CONFLICT` needs its own), engine/pool setup in
  `db/base.py`, `games/legacy_outcomes.py`, whose SQL is frozen against
  migration 0028, and its one caller, `games/sessions.py`, which passes
  `dialect_name(session)` to `win_update`. `JSONB_VARIANT` (`db/models.py`) is the one JSON column type:
  JSONB on Postgres, JSON on SQLite. `tests/test_jsonx.py` compiles each element
  for both dialects and executes it on the suite's database, so running the
  suite with `DATABASE_URL` pointed at a Postgres checks parity.

Operational detail — env vars, first deploy, connection rules — is in
[`RENDER.md`](RENDER.md).

---

## 11.1 Infrastructure and external services

BC Arcade intentionally keeps external-service responsibilities narrow. This is
the system map; operational commands, environment variables and secrets belong
in their runbooks.

| Service                                    | What BC Arcade uses it for                                                           | What happens if it is unavailable                                                                                               | Operational source                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **GitHub**                                 | Source, PR review, Actions/CI, dependency/security automation and repository history | Development/release automation stops; already-installed apps continue to run                                                    | Root workflows + testing/build docs                                                                    |
| **Render**                                 | Dev/prod FastAPI services and secondary Expo Web sites; dev Postgres                 | Server reads/sync/entitlement/daily services are unavailable; offline-capable single-player continues locally and queues writes | [RENDER.md](RENDER.md)                                                                                 |
| **Supabase**                               | Production PostgreSQL only, through the session pooler                               | Production server features that require DB access fail; local single-player can continue until sync/read services are needed    | [RENDER.md](RENDER.md)                                                                                 |
| **Sentry**                                 | Native app + backend crashes/errors/performance and in-app User Feedback             | Diagnostics/feedback visibility is reduced; gameplay should continue                                                            | `sentryConfig.ts`, backend `observability/sentry.py`; canonical feedback/observability doc under #2805 |
| **Cloudflare**                             | DNS/TLS/network routing for BC Arcade domains                                        | Custom domains/routing may fail even when Render services are healthy                                                           | Render/domain configuration                                                                            |
| **Apple/Xcode Cloud/App Store Connect**    | iOS build/sign/test/distribution toolchain                                           | New iOS builds/releases stop; installed builds are unaffected                                                                   | [IOS.md](IOS.md)                                                                                       |
| **Google Play / Gradle signing toolchain** | Android build/sign/test/distribution                                                 | New Android releases stop; installed builds are unaffected                                                                      | [ANDROID-CI.md](ANDROID-CI.md)                                                                         |

### Secrets and configuration ownership

This public repository documents **secret names and required placement, never
secret values**. Runtime credentials live in the appropriate service/dashboard
or the owner's password manager. Do not paste secrets into source, issues,
documentation, PR descriptions, or tool arguments.

For the concrete Render/Supabase environment topology and variable inventory,
use [RENDER.md](RENDER.md). Build-time API-target rules live in
[IOS.md](IOS.md) and [ANDROID-CI.md](ANDROID-CI.md).

**Backend settings (#2997).** The API reads its env vars through one
pydantic-settings object, `Settings` in `backend/settings.py`. `create_app()`
builds it once, keeps it on `app.state.settings` and passes it to the code that
needs it, so a test either passes a `Settings` to `create_app()` or sets env
vars before calling it. `Settings(...)` still fills any field it is not given
from the environment (including a developer's `backend/.env` once `main` has
loaded it), so tests should build it with `Settings.isolated(ENVIRONMENT="test",
...)`, which ignores the environment and uses defaults for the rest. Env var names (case-sensitive,
no prefix) and defaults are exactly the ones the old `os.environ.get` calls
used, and a bad `TRUSTED_PROXY_*` value still raises `ValueError` at startup.
Operational tunables (#3110) are optional env vars with bounds (below); a value outside
its range fails `Settings()`, so the API refuses to start. Game rules stay constants.

| Setting                                                              | Default when unset                                                                                                                                                                                                                                 | Read by                                                                                                                                 |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ENVIRONMENT`                                                        | unset (Sentry reports `development`)                                                                                                                                                                                                               | `main` (docs routes, `/debug/error`), Sentry, `limiter`                                                                                 |
| `ALLOWED_ORIGINS`                                                    | `http://localhost:8081`, `http://localhost:19006`                                                                                                                                                                                                  | `main` (CORS)                                                                                                                           |
| `SENTRY_DSN`                                                         | unset (Sentry off)                                                                                                                                                                                                                                 | `observability/sentry.py`                                                                                                               |
| `RENDER_GIT_COMMIT`                                                  | unset (no Sentry release)                                                                                                                                                                                                                          | `observability/sentry.py`                                                                                                               |
| `TRUSTED_PROXY_MODE`                                                 | `cloudflare`                                                                                                                                                                                                                                       | `limiter.py`                                                                                                                            |
| `TRUSTED_PROXY_HOPS`                                                 | `1` (1–10)                                                                                                                                                                                                                                         | `limiter.py`                                                                                                                            |
| `LOG_PROXY_HEADERS`                                                  | unset (off; ignored in production)                                                                                                                                                                                                                 | `limiter.py`                                                                                                                            |
| `RATE_LIMIT_STORAGE_URL`                                             | unset or blank (in-memory counters); `redis://` / `rediss://` shares them                                                                                                                                                                          | `limiter.py` (`build_limiter`)                                                                                                          |
| `DATABASE_URL`                                                       | unset or blank (no database; the API still boots)                                                                                                                                                                                                  | `db/base.py` (on first use), `alembic/env.py` (when `MIGRATION_DATABASE_URL` is unset)                                                  |
| `MIGRATION_DATABASE_URL`                                             | unset or blank (Alembic uses `DATABASE_URL`)                                                                                                                                                                                                       | `alembic/env.py` only — the privileged role; the app role is DML-only (#3302, [RENDER.md](RENDER.md#app-database-role-least-privilege)) |
| `DAILY_WORD_SALT`                                                    | `0` (empty or non-integer fails the import)                                                                                                                                                                                                        | `daily_word/puzzle.py` (at import)                                                                                                      |
| `DAILY_CHALLENGE_SALT`                                               | `0` (blank → `0`; non-integer is hashed)                                                                                                                                                                                                           | `daily_challenge/definitions.py` (at import)                                                                                            |
| `ENTITLEMENT_DEV_OVERRIDE`                                           | unset (override off; only `true` turns it on)                                                                                                                                                                                                      | `entitlements/service.py` (lazy, on first use)                                                                                          |
| `ENTITLEMENT_PRIVATE_KEY` / `ENTITLEMENT_PUBLIC_KEY`                 | unset or blank (an ephemeral pair is generated)                                                                                                                                                                                                    | `entitlements/service.py` (lazy, on first use)                                                                                          |
| `APPLE_BUNDLE_ID`                                                    | unset (Apple verification dormant)                                                                                                                                                                                                                 | `purchases/apple_store.py` (lazy, via `purchases/_common.py`)                                                                           |
| `APPLE_APP_ID`                                                       | unset (required when `Production` is allowed)                                                                                                                                                                                                      | `purchases/apple_store.py` (lazy)                                                                                                       |
| `APPLE_IAP_ISSUER_ID` / `APPLE_IAP_KEY_ID` / `APPLE_IAP_PRIVATE_KEY` | unset (no App Store Server API; all three or none)                                                                                                                                                                                                 | `purchases/apple_store.py` (lazy)                                                                                                       |
| `APPLE_IAP_ONLINE_CHECKS`                                            | unset (on; refused when off in production)                                                                                                                                                                                                         | `purchases/apple_store.py` (lazy)                                                                                                       |
| `APPLE_IAP_ENVIRONMENTS`                                             | unset/empty → `Production,Sandbox` (blank → none: misconfigured)                                                                                                                                                                                   | `purchases/verifiers.py` (lazy, once per process)                                                                                       |
| `GOOGLE_PLAY_PACKAGE_NAME`                                           | unset (Google verification dormant)                                                                                                                                                                                                                | `purchases/google_play.py` (lazy)                                                                                                       |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`                                   | unset (required with the package name)                                                                                                                                                                                                             | `purchases/google_play.py` (lazy)                                                                                                       |
| `GOOGLE_RTDN_AUDIENCE` / `GOOGLE_RTDN_PUSH_SA`                       | unset (required with the package name)                                                                                                                                                                                                             | `purchases/google_play.py` (lazy)                                                                                                       |
| `GOOGLE_PLAY_ENVIRONMENTS`                                           | unset/empty → `production,test` (blank → none: misconfigured)                                                                                                                                                                                      | `purchases/verifiers.py` (lazy, once per process)                                                                                       |
| `ENTITLEMENT_TOKEN_TTL_HOURS`                                        | `24` (1–168; the client's offline grace is 7 days)                                                                                                                                                                                                 | `entitlements/service.py` (lazy)                                                                                                        |
| `STALE_GAME_AFTER_HOURS`                                             | `24` (1–720)                                                                                                                                                                                                                                       | `games/sweep.py`, `games/sweep_gate.py` (lazy)                                                                                          |
| `MAX_RESULT_BYTES`                                                   | `8192` (1024–131072)                                                                                                                                                                                                                               | `games/sessions.py` (lazy)                                                                                                              |
| `MAX_EVENT_DATA_BYTES`                                               | `8192` (1024–131072; per event `data`, UTF-8 bytes of its `jsonb::text`, `payload_size.jsonb_bytes`; over-size dropped)                                                                                                                            | `games/sessions.py` (lazy)                                                                                                              |
| `MAX_EVENTS_PER_GAME` / `MAX_EVENT_BYTES_PER_GAME`                   | `5000` / `1048576` (1–1000000 events; 1024–1073741824 bytes; per game; excess dropped; appends of one session are serialised by a Postgres advisory lock; a game ends at most one event over a ceiling)                                            | `games/sessions.py` (lazy)                                                                                                              |
| `MAX_GAME_METADATA_BYTES`                                            | `16384` (1024–131072; `POST /games` `metadata` + `players` as compact JSON; over → 413)                                                                                                                                                            | `games/sessions.py` (lazy)                                                                                                              |
| `MAX_BUG_LOG_CONTEXT_BYTES`                                          | `16384` (16384–131072; must be ≥ the client's 16 KB; over-size log dropped)                                                                                                                                                                        | `logs/service.py` (lazy)                                                                                                                |
| `MAX_EVENT_BYTES_PER_SESSION_DAY`                                    | `16777216` (1024–2147483647; rolling 24 h, all of a session's games; excess dropped)                                                                                                                                                               | `games/sessions.py` (lazy)                                                                                                              |
| `MAX_BUG_LOGS_PER_SESSION`                                           | `500` (1–1000000; stored bug logs per session; excess dropped)                                                                                                                                                                                     | `logs/service.py` (lazy)                                                                                                                |
| `BUG_LOG_RETENTION_DAYS`                                             | `90` (1–3650)                                                                                                                                                                                                                                      | `logs/retention.py` (lazy)                                                                                                              |
| `STREAK_LOOKBACK_DAYS`                                               | `60` (1–365; also the largest streak reported)                                                                                                                                                                                                     | `daily_challenge/streak.py` (lazy)                                                                                                      |
| `DAILY_CHALLENGE_PERSONALIZED`                                       | `true` (kill switch: `false` serves the shared template and reads/writes no `daily_challenge_assignments` row)                                                                                                                                     | `daily_challenge/assignments.py` (lazy)                                                                                                 |
| `DAILY_CHALLENGE_ASSIGNMENT_RETENTION_DAYS`                          | unset → `STREAK_LOOKBACK_DAYS` + 1 (1–365; refused below `STREAK_LOOKBACK_DAYS` + 1)                                                                                                                                                               | `daily_challenge/assignments.py` (lazy)                                                                                                 |
| `DAILY_CHALLENGE_PIN_RECENT_PLAY_HOURS`                              | `48` (1–720; an install pins only with a game created this recently)                                                                                                                                                                               | `daily_challenge/assignments.py` (lazy)                                                                                                 |
| `DAILY_CHALLENGE_STRETCH_PCT`                                        | `12` (0–50; personal target = recent median ± this %)                                                                                                                                                                                              | `daily_challenge/personal.py` (lazy)                                                                                                    |
| `DAILY_CHALLENGE_AFFINITY_DAYS`                                      | `14` (1–60; days of play weighing a game's core slots)                                                                                                                                                                                             | `daily_challenge/personal.py` (lazy)                                                                                                    |
| `DAILY_CHALLENGE_HISTORY_GAMES`                                      | `10` (3–50; latest finished games per game a target reads)                                                                                                                                                                                         | `daily_challenge/personal.py` (lazy)                                                                                                    |
| `DAILY_CHALLENGE_BONUS_ENABLED`                                      | `true` (`false` pins no new optional bonus goal, #3995)                                                                                                                                                                                            | `daily_challenge/personal.py` (lazy)                                                                                                    |
| `DAILY_CHALLENGE_DISCOVERY_SHARE`                                    | `0.5` (0-1; share of bonus goals that are a discovery game, the rest a bigger stretch, #3995)                                                                                                                                                      | `daily_challenge/personal.py` (lazy)                                                                                                    |
| `APPLE_REPLAY_WINDOW_HOURS`                                          | `48` (1–720)                                                                                                                                                                                                                                       | `purchases/apple_notifications.py` (lazy, via `purchases/_common.py`)                                                                   |
| `DB_PING_TIMEOUT_SECONDS`                                            | `5.0` (above 0, at most 60)                                                                                                                                                                                                                        | `routes/health.py` (lazy)                                                                                                               |
| `DB_STATEMENT_TIMEOUT_SECONDS`                                       | `5.0` (at least 0.001, at most 300; Postgres `statement_timeout`, sent at connect and `SET` on each new connection)                                                                                                                                | `db/base.py` (with `DATABASE_URL`; Postgres only)                                                                                       |
| `DB_COMMAND_TIMEOUT_SECONDS`                                         | `10.0` (above 0, at most 600; must exceed the statement timeout)                                                                                                                                                                                   | `db/base.py` (asyncpg `command_timeout`)                                                                                                |
| `DB_POOL_TIMEOUT_SECONDS`                                            | `10.0` (above 0, at most 120)                                                                                                                                                                                                                      | `db/base.py` (SQLAlchemy `pool_timeout`)                                                                                                |
| `REPLAY_RETENTION_DAYS`                                              | `30` (1–3650): replay event rows older than this are pruned                                                                                                                                                                                        | `games/replay_storage.py` (lazy)                                                                                                        |
| `REPLAY_STORAGE_BUDGET_MB`                                           | `250` (1–500): `game_events` budget; Sentry at 50/75/90 %                                                                                                                                                                                          | `games/replay_storage.py` (lazy)                                                                                                        |
| `DATABASE_PLAN_MB`                                                   | `500` (1–10000): the database plan's limit; Sentry at 50/75/90 % of it                                                                                                                                                                             | `games/replay_storage.py` (lazy)                                                                                                        |
| `REPLAY_JOB_HOUR_UTC`                                                | `9` (0–21): start of the 3-hour off-peak window for the daily prune and budget check                                                                                                                                                               | `games/replay_storage.py` (lazy)                                                                                                        |
| `REPLAY_RECORDING_ENABLED`                                           | `true`: `false` drops every replay event on write (lifecycle kept) and cuts the game at the first dropped index (`replay_paused`, `replay_cutoff_index`); the no-release kill switch for every game (per game: `game_types.replay_enabled`, #3279) | `games/sessions.py` (lazy)                                                                                                              |
| `STARSWARM_HITS_BY_TIER`                                             | `true`: `false` strips `damage.hitsByTier` from every stored Star Swarm `wave_completed` (the unpruned per-tier hit grid, #3710); the rest of the event is unchanged. A no-release dial finer than the replay switches, which stop the whole wave  | `starswarm/models.py` (lazy)                                                                                                            |
| `CLIENT_SENTRY_ENABLED`                                              | `true`: `false` stops the apps' Sentry events but the keep-list, served on `GET /games/catalog` as `client_sentry.enabled` (#3437)                                                                                                                 | `observability/client_sentry_dial.py` (lazy)                                                                                            |
| `CLIENT_SENTRY_SAMPLE_RATE`                                          | `1.0` (0–1): share of the apps' Sentry events sent, served as `client_sentry.sample_rate` (#3437)                                                                                                                                                  | `observability/client_sentry_dial.py` (lazy)                                                                                            |
| `SORT_CATALOG_EDITION_ENFORCED`                                      | `false`: `true` makes the Sort board and Stats "Best" rank only solves of the current level catalog (#2761; set once the catalog builds are live); also moves Sort's daily-challenge goals from 3/8/15 to 10/30/60 for unfrozen days (#3728)       | `games/boards/editions.py` (lazy)                                                                                                       |

`db/base.py` reads `DATABASE_URL` on its first `is_configured()` /
`get_engine()` call and keeps it for the process, because the engine is
process-wide; `create_app()` does not pass its `Settings` there, and tests
override it with `monkeypatch.setattr(base, "_settings", Settings.isolated(...))`.
The two salts are still read when their modules are imported (the Daily Word
shuffle needs its salt), so `load_dotenv()` in `main` must still run before the
imports.

`ENTITLEMENT_DEV_OVERRIDE` and `ENTITLEMENT_PRIVATE_KEY` / `_PUBLIC_KEY`
(`entitlements/service.py`) follow the `db/base.py` pattern: built on first use,
kept for the process, overridden in tests with
`monkeypatch.setattr(service, "_settings", ...)` (`tests/_helpers.set_dev_override`).
The `APPLE_*` / `GOOGLE_*` store config (`purchases/_common.py`'s `_settings`,
via `get_settings()`) follows the same pattern, including the two
`*_ENVIRONMENTS` lists, which `allowed_environments()` therefore reads once per
process instead of on every call. Tests reset it with
`monkeypatch.setattr(_common, "_settings", None)` after changing those env vars
(`tests/_helpers.StoreEnv`, the `store_env` fixture).
The six operational tunables above follow the same pattern: each module keeps its own
lazy `_settings`, so `create_app(settings)` does not affect them and tests override
them with `monkeypatch.setattr(module, "_settings", Settings.isolated(...))` (the
`_reset_tunable_settings` fixture in `tests/conftest.py` clears them per test).
`daily_word.progress.MAX_GUESSES` (6) is deliberately **not** a setting: it is a game
rule that must equal the client's board size (`MAX_ROWS` in
`frontend/src/game/daily_word/engine.ts`), so an env var could only make the server
disagree with installed apps.
The admin token, the keys, the Apple private key and the Google service-account
JSON are `SecretStr`, so `repr(settings)` does not show them.

The meaning of each variable and where it is set are in
[RENDER.md](RENDER.md#environment-variables).

**Rate limits (#2997).** Every rate-limit string lives in
`backend/rate_limits.py` (not `limits.py`: a top-level `limits` module would
shadow the third-party `limits` package slowapi uses). Routes pass its
constants to `@limiter.limit(...)`; none spells a literal. Its `ROUTE_LIMITS`
table maps each handler to the limits it must carry, and
`tests/test_rate_limit_coverage.py` fails on a route with no entry, a stale
entry, or a decorator that differs from the table.

**Operational tunables** stay as named constants beside the code they govern
(they are not env vars and not in `Settings`):

| Constant                                 | Module                                                | Value                                                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TOKEN_TTL_HOURS`                        | `entitlements/service.py`                             | `24`                                                                                                                                                                                                      |
| `STALE_GAME_AFTER` (`STALE_GAME_HOURS`)  | `games/sweep.py` (also read by `games/sweep_gate.py`) | 24 hours                                                                                                                                                                                                  |
| `_TS_WINDOW_LOW` / `_TS_WINDOW_HIGH`     | `games/sessions.py`                                   | 365 days back / 24 hours ahead                                                                                                                                                                            |
| `_MAX_RESULT_BYTES`                      | `games/sessions.py`                                   | `8192`                                                                                                                                                                                                    |
| `RETENTION`                              | `daily_word/retention.py`                             | 14 days                                                                                                                                                                                                   |
| `DEFAULT_CAP` / `CAPS_BY_GAME_TYPE`      | `games/replay_caps.py`                                | 500 events / 160 KB per game (JSON + 200 B/row); Star Swarm 200 / 104 KB; 2048 2,000 / 690 KB; Blackjack 2,000 / 560 KB; Daily Word 4 / 2.4 KB (one event per game); Cascade 3,000 / 900 KB (provisional) |
| `LIFECYCLE_CAP` / `RETENTION_KEEP_NAMES` | `games/replay_caps.py`                                | 4 started / 4 ended / 1,000 hand_resolved / 384 KB; keep `wave_completed`, `guess_submitted`                                                                                                              |
| `PRUNE_BATCH_SIZE` / `PRUNE_MAX_BATCHES` | `games/replay_storage.py`                             | `5000` rows / `200` batches per run                                                                                                                                                                       |
| `MAX_GUESSES`                            | `daily_word/progress.py`                              | `6`                                                                                                                                                                                                       |
| `STREAK_LOOKBACK_DAYS` (setting)         | `settings.py`, read by `daily_challenge/streak.py`    | `60`                                                                                                                                                                                                      |
| `REPLAY_WINDOW`                          | `purchases/apple_notifications.py`                    | 48 hours                                                                                                                                                                                                  |
| `VOIDED_WINDOW`                          | `purchases/google_jobs.py`                            | 48 hours                                                                                                                                                                                                  |
| `ACK_SWEEP_MAX_AGE` / `ACK_SWEEP_LIMIT`  | `purchases/google_jobs.py`                            | 4 days / `500`                                                                                                                                                                                            |
| `MAX_SESSIONS_PER_PURCHASE`              | `purchases/service.py`                                | `5`                                                                                                                                                                                                       |
| `NEW_LINK_WINDOW`                        | `purchases/service.py`                                | 30 days                                                                                                                                                                                                   |
| `DEFAULT_MAX_BODY_BYTES`                 | `middleware/body_size.py`                             | 1 KB (default)                                                                                                                                                                                            |
| `LARGE_BODY_BYTES`                       | `middleware/body_size.py`                             | 256 KB (`/games`, `/logs`, `/stats`)                                                                                                                                                                      |
| `PURCHASE_BODY_BYTES`                    | `middleware/body_size.py`                             | 32 KB (`/purchases`)                                                                                                                                                                                      |
| `DB_PING_TIMEOUT_SECONDS`                | `routes/health.py`                                    | `5.0`                                                                                                                                                                                                     |

## 12. Daily cross-game challenge

Daily Challenge is a shared read-side product system built on completed
`games` rows: three core goals per local day (a personal pick pinned per
install, or the shared template frozen per date/slate), an optional bonus goal
on a personal day, plus an app-wide derived streak.

The current product rules, goal scheduling/evaluation, free/premium slate
resolution, API behavior, streak algorithm, offline implications, and the
known UTC-offset/DST limitation are canonicalized in
[DAILY-CHALLENGE.md](DAILY-CHALLENGE.md).

At the architecture level, the important boundaries are:

- normal games write their existing shared session/result data; they do not
  call a separate challenge-completion endpoint;
- `backend/daily_challenge/` reads those rows and freezes each day's assigned
  goal specs in `daily_challenge_days`, and pins each install's goals for a
  served day in `daily_challenge_assignments` (#3992);
- the challenge and streak are derived views, not mutable counters;
- the Home card consumes the session-scoped status route and localizes goal
  copy on the client.

## 13. Yacht computer opponent

Since #2246 (architecture decision #2269, epic #2283) the Yacht difficulties are **one optimal engine, handicapped**; Expert (#4126) is the same engine unhandicapped and win-aware late in the game. There is no separate "medium brain". The engine is the solved-game oracle (`frontend/src/game/yacht/oracle/`, [research/YACHT_ORACLE.md](research/YACHT_ORACLE.md)); `frontend/src/game/yacht/ai.ts` reads it for every decision.

Each tier values a move as **points banked now + λ × the optimal expected points still to come**, then picks among near-best options with a capped softmax:

| Tier   | Foresight λ | Temperature T | Loss cap Δ | Mean score | Upper-bonus rate |
| ------ | ----------- | ------------- | ---------- | ---------- | ---------------- |
| Easy   | 0 (greedy)  | 3             | 10         | ~162       | ~1%              |
| Medium | 0.4         | 1             | 5          | ~212–216   | ~13–17%          |
| Hard   | 1 (optimal) | 0.5           | 3          | ~245–252   | ~63–67%          |
| Expert | 1 (optimal) | 0             | 0          | ~252       | not gated        |

- **Foresight** is the structural dial. λ = 0 grabs the biggest score on the table and never plans for the bonus, which reads as a real beginner. λ = 1 is perfect play. With noise off the tiers still differ.
- **Temperature** adds plausible slips: options are weighted by exp(−loss / T), so small misjudgements happen and big ones are rare.
- **The loss cap** stops outright blunders: nothing more than Δ points below the tier's best is ever picked. Holds whose best outcome can't beat banking the roll are excluded too, so no tier rerolls a made yacht or large straight.
- Easy to Hard ignore the opponent's score (the old Hard adversarial layer was retired), so turn order can't affect their strength.
- **Expert** (#4126) plays Hard with no slips in rounds 1–8. From round 9, once both scorecards have at most 5 open boxes (or the opponent has finished), it picks the hold or category with the best **chance of winning**, `P(my total + banked + X > their total + Y)`, using expected points only to break ties. X and Y, each player's points still to come under expected-score play, come from `oracle/winTable.generated.ts`: exact distributions for 2 or fewer open boxes, a standard deviation (normal approximation) for 3–5. `winChance.ts` holds the maths; `ai.ts` the `expertTurn` that uses it. The hook gets the opponent's state from `GameScreen`. It beats Hard in ~53% of games and Hard with no slips in ~52% ([games/yacht.md](games/yacht.md#expert-playing-to-win-4126)).

Head to head, Hard beats Easy ~92% and Medium ~72% of the time. The nightly calibration gate (`frontend/tooling/yacht/gate.ts`, `.github/workflows/yacht-sim-gate.yml`) guards these numbers, and the regret gate checks each tier's per-decision quality against the oracle ([TESTING.md](TESTING.md)).

**Runtime.** The table ships compressed (~0.6 MB of JS) and decodes on first use (~0.3 s on a dev machine; slower on-device). `GameScreen` calls `preloadOracleTable()` when a VS game's difficulty is set, so the first AI turn doesn't pay for it. After that a decision is a few milliseconds. Expert's win tables (~170 KB of JS) decode the same way, in ~55 ms on a dev machine, when the hook starts an Expert game (`preloadWinTables()`); an Expert turn costs about what a Hard one does.

## 14. Result, leaderboard and stats screens

BC Arcade has five distinct player-facing reporting surfaces: the end-of-game
result card, one-game leaderboards, one-game Stats, live Scorecards, and the
cross-game personal Profile.

Their current product behavior and ranking model are documented in
[LEADERBOARDS.md](LEADERBOARDS.md). The normative integration contract—what a
game records, how `BoardDefinition` works, and how `GameShell` /
`useGameSync` connect those surfaces—remains
[GAME-CONTRACT.md](GAME-CONTRACT.md).

At the architecture level, the important boundary is:

- completed/history/ranking surfaces read the shared server-side game/session
  model;
- a Scorecard reads the live game already running on the device;
- no surface submits an independent per-game score outside the shared game
  session contract;
- Profile aggregates only metrics that are comparable across games and never
  invents a cross-game score.

The result card lives in `frontend/src/components/result/` (`GameResultModal`,
`ResultCard`, `SubmissionLine`, `resultButtons`, `resultTypes`; #2990). Its
leaderboard line is fed by `useGameRank(gameType)`
(`game/_shared/useGameRank.ts`), which runs `lookupGameRank` and exposes
`{ status, rank, isBest, playerName, lookup(gameId), joinLeaderboards, retry,
reset }`; `toSubmission(leaderboard)` maps that state to the card's
`submission` prop.

Manual device verification lives in
[MANUAL-QA-LEADERBOARDS.md](MANUAL-QA-LEADERBOARDS.md).
