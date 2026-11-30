# BC Arcade — Gameplay Standards

This document defines how every interactive game in BC Arcade must be structured. It covers the five architectural layers, per-layer conventions, the shared drag-and-drop system, and the screen that composes them. It is a companion to [`ARCHITECTURE.md`](ARCHITECTURE.md) (server/client split) and [`GAME-CONTRACT.md`](GAME-CONTRACT.md) (backend protocol and new-game checklist).

---

## Table of Contents

1. [The Five-Layer Model](#1-the-five-layer-model)
2. [Layer 1 — Game Logic](#2-layer-1--game-logic)
3. [Layer 2 — Board Layout](#3-layer-2--board-layout)
4. [Layer 3 — Gesture / Input](#4-layer-3--gesture--input)
5. [Layer 4 — Animation](#5-layer-4--animation)
6. [Layer 5 — Rendering](#6-layer-5--rendering)
7. [Shared Drag System](#7-shared-drag-system)
8. [Screen Layer](#8-screen-layer)
9. [New-Game Gameplay Checklist](#9-new-game-gameplay-checklist)

---

## 1. The Five-Layer Model

Every game in BC Arcade is built from five discrete layers. **Layers must not reach into each other in the wrong direction.** The common failure mode is blending Logic with Animation or Layout with Rendering — this is what causes "every fix breaks something else."

```
┌──────────────────────────────┐
│  Layer 1 · Game Logic        │  Pure TS/engine.ts — no React, no animation
├──────────────────────────────┤
│  Layer 2 · Board Layout      │  Responsive calculation — no hardcoded px
├──────────────────────────────┤
│  Layer 3 · Gesture / Input   │  RNGH or tap — never state per frame
├──────────────────────────────┤
│  Layer 4 · Animation         │  Reanimated shared values, worklets
├──────────────────────────────┤
│  Layer 5 · Rendering         │  React Native views or Skia canvas
└──────────────────────────────┘
```

The flow is **top-down**: Logic feeds Layout, Gesture triggers Logic or Animation, Animation drives Rendering. Never call up the stack (Rendering should not mutate game state; Animation should not read React state per frame).

---

## 2. Layer 1 — Game Logic

### Rule

The rule engine lives in `frontend/src/game/<name>/engine.ts` and is fully headless — no React, no AsyncStorage, no animation, no platform imports. It is pure apart from module-level singletons: eight engines keep an RNG slot (`setRng`) or an id counter (Twenty48's `_nextTileId`, Star Swarm's seed and ids) outside their game state. Those follow the determinism rules in [`ARCHITECTURE.md §3.2`](ARCHITECTURE.md#32-determinism-rng-and-counters-2985-2999): the engine replays from `(seed, inputs)`, a restored game restores its counters, tests reseed, and `Math.random` is for cosmetics only. See [`ARCHITECTURE.md §3`](ARCHITECTURE.md#3-the-rule-engine--written-once). All React UI for a game lives in `frontend/src/components/<name>/` and `screens/`, never in `game/<name>/` (see [§3.1](ARCHITECTURE.md#31-where-game-code-lives)).

### Conventions

- Export pure functions: `validateMove(state, move) → boolean`, `applyMove(state, move) → GameState`.
- Randomness that affects play goes through the engine's seed or `setRng` slot (`_shared/seededRng`), never `Math.random` directly. An id counter kept at module level gets a reseed function that the storage module's load calls.
- Never call `setState`, `useSharedValue`, or any animation API from inside the engine.
- Side effects (audio, haptics, score submission) happen one layer up in the screen or a hook that consumes the engine.
- Game state is persisted to AsyncStorage **after** the engine returns a new state — never inside the engine.

### Reference implementations

| Game        | Engine                                  | Notes                                                    |
| ----------- | --------------------------------------- | -------------------------------------------------------- |
| Solitaire   | `frontend/src/game/solitaire/engine.ts` | `validateMove` + `applyMove` pure functions              |
| FreeCell    | `frontend/src/game/freecell/engine.ts`  | Same pattern; auto-move candidates computed separately   |
| Mahjong     | `frontend/src/game/mahjong/engine.ts`   | Tile matching, shuffle, deadlock detection all headless  |
| Bottle Sort | `frontend/src/game/sort/engine.ts`      | `validatePour` + `applyPour` pure; no animation coupling |

---

## 3. Layer 2 — Board Layout

### Orientation (#3603)

Phones run portrait only; every game screen is designed for it. The lock lives in three places that must agree:

- **iOS** `frontend/ios/GamingApp/Info.plist`: `UISupportedInterfaceOrientations` (iPhone) lists only the portrait orientations; `UISupportedInterfaceOrientations~ipad` keeps all four, because iPad multitasking (`UIRequiresFullScreen` false) needs them.
- **Android** `AndroidManifest.xml`: `android:screenOrientation="portrait"` on `MainActivity`. Android 16 (target SDK 36+) ignores orientation locks on large screens (smallest width 600dp and up), so tablets may still rotate.
- **`frontend/app.json`**: `"orientation": "portrait"`, so a prebuild never undoes the native settings.

Tablets, split-screen windows and the web can still be landscape or short, so layouts must stay usable there (the felt table's fit rules above), but they are not designed for it. The landscape-only layout paths were reviewed for this in #3648 and all kept, since each is reachable on a tablet, in split-screen or in a short web window: Hearts' landscape table (any window wider than tall, as on an iPad), Blackjack's wide arrangement (a landscape window whose felt is too short to stack: a short web window, or a 900x600 Android tablet with 4 hands; not an iPad at 1024x768 or larger, which stacks), and the felt table's fit floor (a short web window only). Their tests keep the old phone-landscape sizes (844x390, 901x222) as short-window guards, and `game/_shared/__tests__/tabletLandscape.test.ts` pins the iPad sizes.

### Rule

**No hardcoded pixel sizes in pile or tile components.** Every game must have a layout calculation function that derives all dimensions from screen size, safe area insets, and board geometry. Compute once at the screen level; pass results down via context or props.

### Pattern

```ts
// frontend/src/game/<name>/layout.ts
interface <Name>LayoutInput {
  screenWidth: number;
  screenHeight: number;
  safeAreaTop: number;
  safeAreaBottom: number;
  // game-specific geometry (rows, cols, pile count, etc.)
}

interface <Name>Layout {
  // all dimensions this game needs — no constants in child components
}

function calculate<Name>Layout(input: <Name>LayoutInput): <Name>Layout { ... }
```

### Conventions

- Call `useWindowDimensions()` + `useSafeAreaInsets()` at the screen level; pass the result into the layout function.
- Clamp all sizes to a readable minimum. For cards: `cardWidth ≥ 36px` (`MIN_CARD_W` in `CardSizeContext.tsx`). For tiles: `tileWidth ≥ 28px`.
- The visible stripe of a covered face-up card keeps at least 24px (Solitaire's `MIN_FACE_UP_STRIPE`, `MIN_FACE_UP_STEP` on the felt table), so its rank and suit stay readable and tappable. The one exception: when a column cannot otherwise fit the table (the 6 face-down + 13 face-up worst case on a small phone), the felt-table layout first shrinks the cards to 36px and shortens the face-down step to 8px, and only then lets the stripe shrink to 18px (`MIN_COVERED_STRIPE`, the rank's height). The stacked corner index (rank, suit under it) would lose its suit there, so a covered face-up card whose stripe is too short for it (under 24px, `COMPACT_INDEX_THRESHOLD`: the stacked suit's baseline plus 2px is at least that far down at every card width) draws a compact corner index instead (#3622): the suit beside the rank on one line, sized to fit the stripe. Rank AND suit (and so the red/black colour, even on Neon's white rank) stay readable in a compressed column, on every deck. The column picks it from each card's real stripe (`compactIndexFor` in `decks/cornerIndex.ts`), so FreeCell's 15px case and the fit floor get it too; the top card, uncompressed columns, the waste, the foundations, Hearts and Blackjack keep the stacked index. Arcade, Parlor and Synthwave keep their own stacked index while it fits the stripe (its suit ends about 15px down on a 36px card; `bcStackedIndexFits`), because beside the rank their suit would crowd the top pips and court frame; they go compact only below that, with the whole row kept above the top pips and the court frame (`bcCompactCorner`), so its rank is smaller than the stacked one. A stripe under 10px (`MIN_COMPACT_STRIPE`, the landscape fit floor) is too short for any compact row, so the card keeps its stacked index there. For Klondike the 18px stripe holds at 375x667 and up at font scale 1; a smaller felt (360x640 with 3-button navigation, or a large font scale) gets the fitted step, which may be under 18px. It never scrolls the board: a scroll fights the drag. FreeCell sits on the same felt (#3607): it has no face-down cards, so its tallest legal column (19 face-up cards) skips the face-down step, keeps its widest cards when even 36px ones miss the 24px stripe (only while that costs at most 2px of stripe), and then takes the fitted stripe: about 22px at 390x844, and 15px at 375x667 for that 19-card worst case, an owner-approved exception to the 18px floor (rank and suit readable through the compact corner index, #3622). Ordinary columns keep 0.72 of the card. On any felt the tallest legal column fits (`tableLayout.ts`): a felt too short for it even at a 1px stripe with 36px cards gets narrower cards, down to a 12px floor (`FIT_FLOOR_CARD_WIDTH`). That is a deliberate exception to the 36px minimum card width and to the 24px touch target: on such a felt (split-screen or a short window) the alternative is cards off the felt, unreachable. A Klondike felt 218px high (216px inside the rim, with the 44px band) gets 31px cards at a 1px stripe, and about 27px at 205px; FreeCell's 901x222 felt (the old phone-landscape size, kept as a short-window guard) still gets 36px cards (3px stripe). Phones are locked to portrait (#3603, see Orientation below), and a tablet's felt is tall enough: at iPad landscape sizes (1024x768 to 1366x1024) Solitaire's cards are 40 to 96px and FreeCell's 36 to 109px, so the floor is reached only on a short window (#3648): a 1280x400 web window gives Solitaire 29px cards, 1280x300 gives both games 12px. A short window or split-screen keeps the felt usable; it is not designed for. FreeCell's Large cards give way to the fitted cards rather than go under 18px.
- If the board overflows the screen even at the minimum size, wrap in a `ScrollView` rather than squishing further.
- Offsets between stacked items (tableau FACE_UP_OFFSET, Mahjong LAYER_DX/DY) must be derived proportionally from the computed tile/card size — never fixed.

### Reference implementations

| Game        | Layout Function                                                     | Notes                                                         |
| ----------- | ------------------------------------------------------------------- | ------------------------------------------------------------- |
| Solitaire   | `computeTableGeometry()` in `game/_shared/cards/tableLayout.ts`     | Felt table (#3606): card width and steps from the felt's size |
| FreeCell    | `freeCellGeometry()` in `game/freecell/layout.ts`                   | Same felt helper, 8 columns, top row at 0.92 (#3607)          |
| Bottle Sort | `computeBoardLayout()` in `components/sort/gridGeometry.ts`         | Fills the board, at most 2x the default bottle (#3658)        |
| Mahjong     | `calculateMahjongLayout()` in `frontend/src/game/mahjong/layout.ts` | Responsive layout with tested fit/clamp behavior              |

The card games (Solitaire, FreeCell, Hearts, Blackjack) report a measured layout whose cards run off the table to Sentry, with a screenshot: see [Cards off the table (#3653)](#cards-off-the-table-3653).

---

## 4. Layer 3 — Gesture / Input

### Rule

Choose the simplest input primitive that preserves both gesture correctness and accessibility.

- Use the shared RNGH/Reanimated gesture infrastructure when a control needs drag, pan, gesture composition, or UI-thread per-frame updates.
- `Pressable` / `TouchableOpacity` are acceptable for simple tap-only game controls when there is no measured RNGH composition conflict. Their native activation path is often the most direct screen-reader surface.
- Any custom `GestureDetector`-driven primary control must expose an equivalent assistive-technology activation path (for example `accessibilityActions` / `onAccessibilityAction` and iOS `onAccessibilityTap`).
- Never use raw `onTouchStart`, browser drag events, or `PanResponder` for game input.
- Never update React state on every frame of a gesture — that belongs in Layer 4 (shared values on the UI thread).

### Card games (drag required)

Use the shared drag system (see [§7](#7-shared-drag-system)).

- Wrap draggable cards in `<DraggableCard>`.
- Register drop targets with `<DropTarget>`.
- Wrap the board in `<DragContainer>` with `<DragProvider>`.
- Tap fallback (select + tap-to-place) must work independently of drag — iOS testers use this fallback when gesture conflicts occur.

### Board games (tap only)

For a simple tap-only board with no competing gesture recognizers, prefer an accessible native control such as `Pressable` / `TouchableOpacity`. Keep the element's role, label, disabled state, and activation behavior available to VoiceOver/TalkBack.

Use `Gesture.Tap()` inside `<GestureDetector>` when the game genuinely needs RNGH composition or coordination with another gesture. In that case, the gesture surface must provide an explicit accessibility activation path that reaches the same validated action as the touch gesture.

Current examples:

- Bottle Sort intentionally keeps `TouchableOpacity` in `BottleView`; its bottles are accessible buttons and there is no competing RNGH gesture on that surface.
- Blackjack and Sudoku likewise may keep their existing accessible tap controls unless a real gesture-contention problem justifies migration.
- Canvas-based games (Mahjong on native uses Skia, on web uses Canvas2D) implement hit-testing at the canvas/root surface because there are no individual React elements per tile; the game must provide separate accessible state/actions where required.

### Conventions

- Do not copy a global `activeOffsetX/Y` threshold into every gesture. Tune activation for the interaction and target size, and cover it with regression tests. The shared card drag system currently uses `minDistance(5)`; the former `activeOffsetX/Y([-12, 12])` setting was intentionally removed because it made narrow-card drags feel unresponsive.
- Do not use `simultaneousHandlers` unless you have measured a specific conflict. It is rarely needed and introduces ordering bugs.
- `GestureHandlerRootView` must wrap the entire app root — never nested, never missing. Its absence causes silent gesture failures on iOS.
- Test gesture interactions on a **physical iOS device**, not just the simulator. The simulator does not faithfully reproduce iOS UIGestureRecognizer priority resolution.

### Reference implementations

| Game        | Pattern                                        | File                                                 |
| ----------- | ---------------------------------------------- | ---------------------------------------------------- |
| Solitaire   | `DraggableCard` (Pan + Tap via shared system)  | `frontend/src/game/_shared/drag/DraggableCard.tsx`   |
| FreeCell    | Same shared system + double-tap (300ms window) | `frontend/src/components/freecell/FreeCellBoard.tsx` |
| Bottle Sort | Accessible `TouchableOpacity` per bottle       | `frontend/src/components/sort/BottleView.tsx`        |
| Mahjong     | `onPress` → canvas hit-test                    | `frontend/src/components/mahjong/GameCanvas.tsx`     |

---

## 5. Layer 4 — Animation

### Rule

All per-frame animation uses `react-native-reanimated` shared values and worklets. **Never drive per-frame updates through React `setState`.** Use `useSharedValue`, `useAnimatedStyle`, and `withSpring`/`withTiming`/`withSequence` from Reanimated.

### Conventions

- Commit game state **after** the animation finishes — not before. Pass a completion callback to `withSpring`/`withTiming` and call `runOnJS(updateGameState)()` at the end.
- Provide a `useReduceMotion()` path for every animation. Skip intermediate steps (ghost, lift, travel) but still call the completion callback so game state advances.
- Animation state (ghost position, tilt angle, burst particles) is local to the animation component or hook. It must not be stored in game engine state.
- Sequences that involve multiple steps (lift → travel → tilt → commit) use `withSequence` + `withDelay`. Never chain `setTimeout` calls.

### Animation types by purpose

| Purpose                   | Tool                                         | Notes                                 |
| ------------------------- | -------------------------------------------- | ------------------------------------- |
| Drag ghost position       | `useSharedValue` + `useAnimatedStyle`        | UI-thread only; no setState per frame |
| Card selection lift/glow  | `withSpring`                                 | Short spring, ~200ms                  |
| Invalid move shake        | `withSequence` of `withTiming` translations  | X-axis only                           |
| Pour/tilt sequence        | `withSequence` + `withDelay`                 | Completion commits game state         |
| Win/match burst particles | `FlyingPair` or equivalent overlay component | Separate from game state              |
| Snap-back on failed drop  | `withSpring` to `originX/Y`                  | In `snapBackAndClear` in DragContext  |

### Reference implementations

| Game        | Animation                                      | File                                                            |
| ----------- | ---------------------------------------------- | --------------------------------------------------------------- |
| Solitaire   | Win cascade, card lift/glow, shake             | `frontend/src/components/solitaire/SolitaireWinCascade.tsx`     |
| FreeCell    | Foundation complete, game win, auto-complete   | `frontend/src/components/freecell/FreeCellGameWinAnimation.tsx` |
| Bottle Sort | Pour choreography (lift, travel, tilt, stream) | `frontend/src/components/sort/SortBoard.tsx`                    |
| Bottle Sort | Every duration, ceiling and `pourTimeline`     | `frontend/src/game/sort/motion.ts`                              |
| Mahjong     | Match burst (FlyingPair)                       | `frontend/src/components/mahjong/FlyingPair.tsx`                |
| Mahjong     | Shuffle pulse, deadlock shake                  | `frontend/src/components/mahjong/useMahjongFeedback.ts`         |

---

## 6. Layer 5 — Rendering

### Rule

Rendering is the output of the layers above it. Components in this layer are pure presentational: they receive layout, animation style, and game state as props/context and render — they do not validate moves, measure themselves for drop detection, or trigger API calls.

### Patterns

**React Native views** — default for all games. Cards, piles, bottles are standard RN components styled by the layout layer and animated by Reanimated `useAnimatedStyle`.

**Skia Canvas** — used by Mahjong on native (iOS/Android) via `@shopify/react-native-skia`. Required when the number of individual elements would create thousands of React views (Mahjong has 144 tiles across 4 layers). If you use Skia, you must:

- Maintain a parallel web implementation (`GameCanvas.web.tsx`) using Canvas2D.
- Keep the same hit-test coordinate math in both files.
- Drive both from the same layout calculation function.

**Skia Picture for per-frame scenes** — Star Swarm (`frontend/src/components/starswarm/GameCanvas.tsx`, #2562). When the whole scene changes every frame, don't rebuild a declarative Skia tree through React state. Build a plain-data display list in a pure, tested function on the JS thread (`game/starswarm/render/frame.ts`), write it to one shared value, and replay it in a worklet into a `Picture` (`createPicture` inside `useDerivedValue`, drawn by `game/starswarm/render/drawFrame.ts`). The worklet makes no decisions, so all drawing rules stay unit-testable without a canvas.

### Conventions

- Keep `CardView`, `TileView`, `BottleView` purely presentational. No game logic, no gesture detection, no direct Reanimated shared value reads.
- Do not use `StyleSheet.absoluteFill` inside a game component unless it is intentionally an overlay.
- For overlays (ghost bottle, match burst): render as a sibling of the board inside the game's root container, with `position: absolute` + appropriate `zIndex`. Do not portal to the app root. The one exception is the shared card-drag ghost, which is drawn by the root `DragGhostHost` so it shares RNGH's coordinate origin (§7, #3531).

---

## 7. Shared Drag System

The shared drag system lives in `frontend/src/game/_shared/drag/`. Use it for **any card game that requires drag-and-drop**. Do not reimplement drag for a new game.

### Components

| File                 | Purpose                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DragContainer.tsx`  | The board's drag scope; owns `onLayout` measurement of the container bounds (diagnostics only). It does not draw the ghost                                                                                |
| `DragContext.tsx`    | Provider: a stable API context (shared values, refs, callbacks), the drag store, drop-zone registry; publishes the active drag to the root host. Hooks: `useDragApi`, `useDragSelector`, `useDragContext` |
| `dragStore.ts`       | The drag state store (#2264): the active drag and its legal zone ids, written once at drag start and once at its end                                                                                      |
| `DraggableCard.tsx`  | Wraps a card; handles Pan gesture → `startDrag`, `endDrag`, `snapBackAndClear`; writes the ghost's window position                                                                                        |
| `DropTarget.tsx`     | Registers a drop zone with an `id`, bounds measurement, and `onDrop` handler                                                                                                                              |
| `DragGhostHost.tsx`  | The root ghost host (#3531): full-window, `pointerEvents="none"`, mounted once in `App.tsx`; draws the dragged card(s)                                                                                    |
| `ghostHost.ts`       | The host's store: the active drag's cards and shared values, published by `DragProvider` in `startDrag`/`clearDrag`; the host reads it with `useSyncExternalStore` (one commit with the drag store)       |
| `dragGeometry.ts`    | Pure worklets: `ghostPosition` (finger − grab, #3531), drag-start diagnostics (`computeDragOrigin`, #3397), `computeGhostOffset`                                                                          |
| `dragDiagnostics.ts` | Cost-capped `drag.positionMismatch` (#3397) and `drag.ghostOffset` (#3528) reporting                                                                                                                      |
| `ghostCheckState.ts` | The per-drag ghost-check state held once in `DragProvider` (#3528)                                                                                                                                        |

### Render scope at drag start and end (#2264)

Picking a card up and putting it down re-renders only what changes on screen. That keeps the JS commit that mounts the ghost small, so the ghost appears under the finger on the first drag after a cold launch, even on a slow phone (#3554).

- **The API context never changes identity during a drag.** `DragProvider` holds no React state. Its context value (shared values, animated refs, the store and the callbacks `startDrag`, `endDrag`, `snapBackAndClear`, `cancelDrag`, `registerDropZone`, …) is memoized. `getLegalDropIds` and `snapRadiusFraction` are read through refs, so a board may pass them inline. Only a changed `diagnosticTags` gives the value a new identity. Read it with `useDragApi()`.
- **The drag state is a store.** `dragState` and `legalTargetIds` live in `dragStore.ts`. Components subscribe with `useDragSelector(selector)` (`useSyncExternalStore`) and re-render only when the selected value changes. Select a primitive, not a fresh object.
  - `DraggableCard` selects "am I in the dragged stack" (`isCardInDragStack`), so only the source card(s) re-render.
  - `DropTarget` selects `idle | legal | illegal`. An illegal zone without a `dimStyle` stays `idle`, because it looks the same.
  - `DragContainer` uses only the API and never re-renders on a drag.
- **One commit.** The drag store and the root ghost host's store (`ghostHost.ts`) both notify at sync priority from the same `startDrag`/`clearDrag` call. The source card hides, the zones light up and the ghost mounts in one commit.
- **Gestures are built once per card.** `DraggableCard` memoizes its `Gesture.Pan/Tap/Exclusive`, so a re-render does not hand RNGH fresh worklets. The worklets read only shared values, animated refs, stable callbacks and the memo's deps (`draggable`, `hitSlop` by value, card size). The JS callbacks (`startDrag` hop, drop, snap-back, tap) read the latest `dragSource`, `dragCards` and `onTap` through refs, never stale closures.
- **Leaf cards are memoized.** `PlayingCard`, `SelectableCard` and Solitaire's `CardView` are `React.memo` (CardView compares the card's suit, rank and face). A board update after a move skips every card whose props didn't change. Pass primitives and stable callbacks to keep that.
- `useDragContext()` still returns the API plus `dragState`/`legalTargetIds`, but it re-renders on **every** drag start and end. Use it in tests and tools only, never in a component rendered per card or per zone.

`DragRenderCount.test.tsx` pins this. On a 16-card, 8-zone board, a drag start, a drop and a cancel each re-render only the source stack, the zones whose look changes and the ghost host, in one commit.

### How to use

**Step 1 — Wrap the screen** with `<DragProvider>` and `<DragContainer>`:

```tsx
<DragProvider getLegalDropIds={getLegalDropIds}>
  <DragContainer>
    <MyBoard />
  </DragContainer>
</DragProvider>
```

The ghost is not drawn here: the app's one `DragGhostHost` (mounted in `App.tsx`, after the navigator) draws whichever provider's drag is active. A screen needs nothing extra.

`getLegalDropIds` is optional. If provided, it receives the `DragSource` and dragged cards and returns the set of drop zone IDs that are legal — those zones will receive a highlight.

**Step 2 — Make cards draggable** with `<DraggableCard>`:

```tsx
<DraggableCard
  dragCards={[{ suit, rank, width: cardW, height: cardH }]}
  dragSource={{ game: "mygame", type: "pile", col: 3, fromIndex: i }}
  onTap={() => handleTap(card)}
  draggable={card.faceUp}
>
  <CardView card={card} />
</DraggableCard>
```

- `dragCards` — the card(s) that will appear in the ghost, at their `width`/`height` (the root host has no `CardSizeContext`). For a tableau run, include all cards from `fromIndex` to end of pile, each with `stackTop` = its offset in the pile minus the run's first card's, so the ghost fans exactly like the pile (`components/cards/TableauColumn.tsx` does this for both games).
- `dragSource` — identifies where the card came from; passed to `onDrop` on the receiving zone.
- `onTap` — fallback for users who tap instead of drag. Always provide this.
- `draggable={false}` — face-down cards still receive tap but cannot be dragged.

**Step 3 — Register drop targets** with `<DropTarget>`:

```tsx
<DropTarget
  id={`pile-${col}`}
  onDrop={(source, cards) => {
    const accepted = engine.validateDrop(state, source, cards, col);
    if (accepted) dispatch({ type: "DROP", col, cards });
    return accepted; // false triggers snap-back
  }}
>
  <PileView col={col} />
</DropTarget>
```

`onDrop` must return `true` if the drop was accepted (DragContext clears state) or `false` to trigger snap-back. A drop made by a gesture also passes a third argument, `offset` (`DropOffset`: the ghost's unlifted offset from where it was picked up, `finger − grab − origin`), so a board can animate the drop from where the ghost was let go (Solitaire's settle, #3572; subtract `GHOST_LIFT` for the drawn position). A drop delivered any other way has none.

### Shared pile components (#2983)

FreeCell and Solitaire draw their foundations and tableau columns with one pair of components in `frontend/src/components/cards/`, so a drag fix lands once:

| File                 | What it owns                                                                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FoundationPile.tsx` | Top card as a `DraggableCard` (`type: "foundation"`), the empty suit placeholder, the `DropTarget` wrap (`dropId` doubles as the testID, #2346)                                                     |
| `TableauColumn.tsx`  | Stacking offsets (face-down cards use `faceDownOffset`), the dashed empty placeholder, one `DraggableCard` per card with the run from it up, buried-card `hitSlop` (#1248), the column `DropTarget` |

The game wrappers (`components/freecell/FoundationPile.tsx` and `TableauColumn.tsx`, `components/solitaire/FoundationPile.tsx` and `TableauPile.tsx`) only fix the per-game props: `game` / `ns`, testIDs, label keys, corner radius (6 vs 8), hint border width (4 vs 3; FreeCell draws source and destination with `cards/HintFrame.tsx`, #3346), the placeholder glyph's style, and — for the tableau — the offsets and `renderCard` (FreeCell: `SelectableCard`, with `HintFrame` overlays for the hinted run and destination; Solitaire: `CardView`, or `SelectableCard` when selected, plus a hint frame on the hint source). A change to drag, drop or hit areas belongs in `components/cards/`; check it on a physical iPhone and Android device (pitfalls below).

### DragSource type

`DragSource` is a discriminated union defined in `DragContext.tsx`. When adding a new game, extend the union:

```ts
// In DragContext.tsx — add your game's source variants:
export type DragSource =
  | { game: "solitaire"; type: "tableau"; col: number; fromIndex: number }
  | { game: "freecell"; type: "freecell"; cell: number }
  | { game: "mygame"; type: "pile"; col: number; fromIndex: number }; // ← add
// ...
```

Update `isCardInDragStack()` in the same file to handle the new variant.

### Known iOS pitfalls

| Pitfall                                              | Symptom                                           | Fix                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GestureHandlerRootView` not at app root             | Pan gesture silently fails on iOS                 | Ensure it wraps `<App />` once, at the top                                                                   |
| Positioning the ghost from a layout measure          | Card floats a constant distance from the finger   | **Never.** The ghost is `finger − grab` in the root host (#3531). Measures may feed diagnostics only         |
| Drawing the ghost inside a board or screen view      | Offset by the header/safe area, clipped, scrolled | Keep it in the root `DragGhostHost`; it shares RNGH's absolute origin only there                             |
| A view between `GestureHandlerRootView` and the host | Ghost offset by that view's position              | `DragGhostHost`'s native parent must be the root view: no provider above it in `App.tsx` may render a `View` |
| Fixed ghost fan for a tableau run                    | Dragged run looks squashed or stretched           | Pass `stackTop` from the pile's real offsets in `dragCards`                                                  |
| Pan activation tuned too aggressively                | Drag fires on taps or feels sticky                | Start from the shared card drag's tested `minDistance(5)`; change only with device regression coverage       |
| Testing only on simulator                            | Works in sim, fails on device                     | iOS UIGestureRecognizer priority differs from simulator; test on physical device                             |

### Ghost positioning: finger-anchored (#3531)

**The invariant.** The ghost's window position is `finger − grab`, every frame, and nothing else:

- `finger` = RNGH `absoluteX/Y`.
- `grab` = the finger's offset inside the card it touched, at activation, captured once in `onStart` from RNGH itself: `e.x/y`. RNGH resets the pan's translation to 0 when it activates (iOS `RNPanHandler`, Android `PanGestureHandler.resetProgress`, web), so the ghost starts exactly on the card with no jump. The code computes `e.x/y − e.translationX/Y`, which is the same today and stays right should RNGH ever report a translation at activation.
- `onStart` writes `cardX/Y = absolute − grab`; `onUpdate` writes `cardX/Y = absoluteX/Y − grabX/Y` (arithmetic only, plus the one pending ghost-check compare). `ghostPosition()` in `dragGeometry.ts` is the same formula, lift included.
- The card's own window position is `startFinger − grab` (`startFinger = absolute − translation`, so it equals `absolute − x`): `originX/Y`. A snap-back springs there, and `cancelDrag` parks the ghost there. `#2772`'s generation guards are unchanged.

**Where it is drawn.** `DragGhostHost` is mounted once in `App.tsx`, inside `GestureHandlerRootView`, as a sibling after `NavigationContainer`. None of the providers between them renders a view, so the host's native parent is the root view and its `absoluteFill` origin is assumed to be RNGH's absolute origin: window coordinates on iOS (`locationInView: window`); on Android `absoluteX/Y` are relative to `android.R.id.content` (captured when the handler is prepared), which the root view fills (edge-to-edge, `edgeToEdgeEnabled=true`); on web they are `clientX/Y`, the viewport, where the root view sits. **That assumption is verified only on device (#3530).** If it does not hold, the RN surface (where the host and every `measure()` live) is offset from RNGH's origin, the player sees the ghost that far from the finger, and the ghost check reports a consistent `measureSpace` offset (below). The ghost is `translate(cardX, cardY − GHOST_LIFT)` from that origin. The host draws above every screen, is never clipped by a board's `overflow: hidden`, is not scrolled with FreeCell's Large-cards `ScrollView` (#3347), and renders **nothing** while no drag is active, so it can't cover `GameResultModal` between drags. RN `Modal` and native `presentation: "modal"` screens always draw above it; a native touch-cancel when one opens mid-drag snaps the ghost back. `DragProvider` publishes the active drag (cards + `cardX/Y`, `ghostRef`, `ghostMounted`) to the host's module store (`ghostHost.ts`) synchronously in `startDrag` and clears it in `clearDrag`, in the same call as the drag store update (both read with `useSyncExternalStore`, #2264), so the ghost mounts in the same commit as the source card dims (no one-frame blink). It clears only the entry it published, and an unmounting provider clears its own.

**Rule: never position the ghost from a layout measure.** Before #3531 the ghost was drawn inside `DragContainer` at `measured card page − measured container page`, so three coordinate spaces (RNGH gesture, Reanimated `measure()` page, the overlay's render origin) had to agree. A header/safe-area offset, a stale or null container measure, a card measure inside the cross-check tolerance or a selected card's lift each showed up as a constant card-vs-finger offset, and each earlier fix (#1840, #2154, #3397) patched one of them. `DragGhostInvariant.test.tsx` pins the invariant (±1 px at start, after 10 moves and at release) across those layouts and fails on the pre-#3531 implementation for every offset case. It guards against a regression to measure-based positioning; it cannot prove the device assumption above.

**Coordinate spaces still in play:**

| Space                          | Values                                                                  | Used for                                          |
| ------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------- |
| RNGH gesture                   | `absoluteX/Y` (finger), `x/y` (finger in the gesture view)              | **the ghost** (`finger − grab`), snap-back target |
| Root host (window)             | `cardX/Y`, `originX/Y` (DragGhostHost's `translateX/Y`)                 | where the ghost is drawn; assumed = RNGH origin   |
| Reanimated `measure()` page    | `pageX/Y` relative to the RN surface (the host's origin)                | diagnostics only (below) and the ghost check      |
| `measureInWindow` (drop zones) | `DropTarget` bounds, hit-tested against RNGH `absoluteX/Y` in `endDrag` | drops (unchanged)                                 |

**Per-drag cost.** `onStart`: the gesture arithmetic, plus 2 `measure()` calls (card + container) for the diagnostics below, 1 `runOnJS` hop (`startDrag`). Per frame: 2 subtractions and 2 shared-value writes (plus the ghost check's single compare). End: 1 hop. The ghost check's own budget is below. 3 shared values per card (`panActivated`, `grabX/Y`), as before.

### Drag-start diagnostics (#3397)

`computeDragOrigin` (`dragGeometry.ts`, once in `onStart`) **no longer positions the ghost**. It is kept because its comparisons are still the cheapest signal that Reanimated `measure()` page space disagrees with RNGH space, which the ghost check's `measureSpace` kind and the `drag.positionMismatch` event report:

1. Container offset: a fresh `measure(containerRef)` at drag start; if that returns null, the offset cached by `DragContainer.onLayout` (`containerSource: "cached"`).
2. Card origin: the measured card wrapper, accepted only if it agrees with the gesture-derived origin (`absolute − local`) within `max(24, cardHeight / 2)`; otherwise (or if the measure is null) `cardSource: "gesture"` and, if it disagreed, `cardMismatch`.

If RNGH and `measure()` ever disagree by a constant (the RN surface offset from RNGH's origin), every drag is flagged `cardMismatch` (when beyond the tolerance) with the same `mismatchX/Y` across the `trace` entries. Since #3531 the ghost is drawn in that same surface, so such an offset **is** visible: the ghost sits that far from the finger. It is reported as a consistent `measureSpace` ghost-check fail.

Lifecycle: a new `onStart` writes `cardX/Y`, which cancels any snap-back spring still running from the previous drag; that spring's clear is generation-guarded (#2772). Unmounts, `draggable` flips, system cancels and AppState changes all end the drag (see `DragLifecycle.test.tsx`, `DragPosition.test.tsx`).

**Known repro (#3397).** Dragging the top Solitaire waste card sometimes drew the ghost near the bottom of the screen while the finger was near the top, displaced for the whole gesture: one bad measurement persisted for the whole drag. #3397 added the cross-check above; #3531 removed measurements from the ghost's position altogether.

**Triaging `drag.positionMismatch`** (Sentry, level `warning`, tags `subsystem: drag`, `game`). It is sent only when a drag start is `anomalous`:

| Field                                                       | Meaning                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `cardMismatch`, `mismatchX/Y`                               | `measure(card)` disagreed with the gesture origin by more than the tolerance; the gesture origin was used. Deltas in px. |
| `fingerOutsideCard`                                         | The finger sits far outside the card rect the origin implies: RNGH's local `x/y` looked wrong.                           |
| `originOutsideContainer`                                    | The origin lies outside the container's known size: the (cached) container offset is likely stale.                       |
| `containerUnknown`                                          | No fresh container measure and none ever cached: the offset is the initial 0,0.                                          |
| `cardSource` / `containerSource`                            | `measured`, or the fallback used (`gesture` / `cached`).                                                                 |
| `containerDriftX/Y`                                         | Fresh container measure minus the cached one (a non-zero value means `onLayout` was stale; the fresh one was used).      |
| `containerAgeMs`                                            | ms since the cached container offset was measured; −1 = never.                                                           |
| `originX/Y`, `fingerX/Y`, `gestureLocalX/Y`, `containerX/Y` | Rounded integer coordinates (container-local origin, RNGH finger, gesture-local, container page).                        |
| `platform`, `windowWidth/Height`, `dragGen`                 | Device context and the drag's generation.                                                                                |
| `trace`                                                     | The last ≤ 5 drag starts: generation, sources (`m`/`g`/`c`), anomaly flag, rounded origin and finger.                    |

No personal data is collected. Fallback-only drags (a null measure that agreed with everything else) leave a `drag.originFallback` breadcrumb; anomalous drags a `drag.positionAnomaly` breadcrumb; normal drags only the existing `drag.start` breadcrumb, now with `cardSource`/`containerSource`.

**Volume, cap and dial.** One event is ~2–3 KB. It is sent at most `DRAG_MISMATCH_MAX_EVENTS_PER_PROCESS` (1) time per app process, and only in a `DRAG_MISMATCH_SAMPLE_RATE` (25%) share of processes, decided once per process; further anomalies are local breadcrumbs (~250 bytes, sent only attached to some other event). The cap is per app process (a device may start several processes a day), so the total scales with about 0.25 × the number of processes that see an anomaly, a few KB each. To turn it down without an app release, add a Sentry inbound filter (or a rate limit / spike-protection rule) on the `drag.positionMismatch` message. Nothing runs per frame; the diagnostics ride the single `runOnJS` hop `onStart` already makes.

**E2E.** Maestro does not run on PRs (#2400) and test builds force draw-1, so the draw-3 waste repro is covered at the unit/integration level only (`dragGeometry.test.ts`, `DragPosition.test.tsx`, `DragGhostInvariant.test.tsx`).

### Rendered-ghost check (#3528)

`drag.positionMismatch` compares computed positions with each other, so a constant offset between where the ghost is drawn and where the drag thinks it is drawing passes every computed check. This check `measure()`s the **rendered** ghost (in the root `DragGhostHost` since #3531) and compares it with two expectations. `measure()` is relative to the RN surface and the host sits at the surface origin, so since #3531 the two kinds mean different things:

- **`render`** guards the host being shifted **inside** the RN layout (a view wrapping it, a transform), or the ghost not following `cardX/Y`. The gesture-space delta cannot see an offset of the whole RN surface from RNGH's origin: measure(ghost) is `cardX` by construction.
- **`measureSpace`** is where an RN-surface-vs-RNGH offset shows: the card's gesture origin (`absolute − x`) minus its `measure()` at `onStart` (`surfaceOffsetX/Y`). The player sees the ghost exactly that far from the finger. It is judged on its own, against a fixed `SURFACE_OFFSET_TOL` (12 px), with no frame lag and no ghost measure needed. A **recurring** offset (`measureSpaceConsistent: true`) is that visible offset on device; a one-off is a stale card measure.

**The invariant, in two spaces.** DragGhostHost draws the ghost at `(cardX, cardY − GHOST_LIFT)` from its origin. `GHOST_LIFT` (8) is its upward lift, exported from `dragGeometry.ts` and used by both. The pure worklet is `computeGhostOffset`. Positive `deltaY` means the ghost is drawn **below** where it should be.

- **Gesture space**: `ghost page origin == ghostPosition(finger, grab, GHOST_LIFT)`. `grab` is the same grab the ghost is positioned with (`e.x/y` at activation, #3531). This catches a host shifted inside the RN layout. Because `grab` comes from the finger, a constant offset between RNGH `absoluteX/Y` and `measure()` page space **cancels out** of this delta.
- **Measure space**: when the card wrapper was measured at `onStart` (whether `computeDragOrigin` accepted the measure or rejected it as `cardMismatch`), `ghost page origin == card measure at onStart + (finger − finger at activation) − (0, GHOST_LIFT)`. This does not cancel: when the render check passes it equals the card's gesture origin minus its measure (`surfaceOffsetX/Y`), so an RN surface ε px off RNGH's origin reads `deltaMeasure` ≈ ε while `delta` reads ≈ 0, and that ε is what the player sees. A card with no measure at `onStart` (a freshly mounted draw-3 waste card) is checked in gesture space only.

The gesture-space delta decides `failKind: "render"`, against `dragTolerance(cardHeight)` (`max(24, cardHeight / 2)`) **plus the finger's last step** on each axis. **Frame lag vs a frozen ghost (#3532).** Reanimated's `measure()` reads the shadow tree, whose transform is that of Reanimated's last commit; under load that commit can be several frames old (CI's software-rendered emulator measured `Δ(19,58)` dp at ~7.5 dp/frame, about 8 frames), so the ghost sits where the finger _was_. A sample is therefore judged in three bands, with the implied finger = ghost origin + grab (+ lift):

1. **Within `tol + |step|`** of the latest finger: ok, as before.
2. **Lag**: beyond that, but inside the box of the finger's running min/max since `onStart` (± tol) AND within `tol + GHOST_LAG_FRAMES × |step|` (12 frames, per axis) of the latest finger. Not a verdict: the check stays pending and takes **one follow-up** sample on the next `onUpdate` past `GHOST_CHECK_DELAY_MS`, or in `onEnd`, whichever comes first. The follow-up is ok if it is within tolerance, or still lagging but having advanced along the finger's travel between the two samples by at least `GHOST_FOLLOW_UP_MIN_PROGRESS` (half) of it (`judgeGhostFollowUp`; a ghost trailing by a steady number of frames advances ~100%, a frozen one 0%, one moving the wrong way < 0). When the finger barely moved (< tol) the ghost must instead close half the gap it had. A frozen or backwards ghost is `failKind: "render"`, with the follow-up's distance to its finger as the delta. With no evidence either way (a lift right after the lag sample, under a tolerance of travel and a check interval), or no follow-up possible (no measure budget left, the ghost gone, a null measure at the end, or the first sample was itself the end), the lag sample stands as ok.
3. **Anything else** (off the path box, or more than 12 frames of recent motion behind): `render` at once.

Blind spots: a steady offset smaller than 12 frames of travel along the drag's direction reads as lag, and the follow-up then passes it because it moves with the finger; a frozen ghost on a gesture whose only sample is its end. The running min/max is four scalar compares in the `onUpdate` that already runs while the check is pending (no allocation), so a drag that goes out and comes back does not false-fail. Measures stay at most `GHOST_CHECK_TOTAL_MEASURES` (3) per drag. The measure-space verdict (#3531 review 2) is the surface offset alone: `|surfaceOffsetX| > 12 || |surfaceOffsetY| > 12` with a card measure present (`SURFACE_OFFSET_TOL`, `surfaceOffsetFails` in `dragGeometry.ts`). A measure-space-only fail is `failKind: "measureSpace"` (own caps below); `deltaMeasure` is still reported but no longer decides anything. Because the surface offset comes from `onStart` values, it is reported even when the ghost cannot be measured (not mounted, or null twice): the event then carries `ghostPageX/Y`, `deltaX/Y` and `deltaMeasureX/Y` as −1 (unknown).

Why 12 px: every legitimate source of a non-zero surface offset stays under it, and a visible offset sits above it.

| Source                                                   | Bias on `surfaceOffset` | Reported?                                             |
| -------------------------------------------------------- | ----------------------- | ----------------------------------------------------- |
| Selected card: lift −6 and scale 1.03 (`SelectableCard`) | y −4 to −8, x ≈ −1      | no                                                    |
| Its lift spring overshooting                             | y ≈ −6.6                | no                                                    |
| Shake (rejected-move feedback)                           | \|x\| ≤ ~6              | no                                                    |
| Sub-pixel rounding                                       | < 1                     | no                                                    |
| Stale card measure (moved, remounted)                    | anything                | yes, `measureSpaceConsistent: false`                  |
| RN surface offset from RNGH's origin                     | the visible offset      | yes, `measureSpaceConsistent: true` from the 2nd drag |

A selected or shaking card biases `surfaceOffset` by up to ~8 px because the lift, scale and shake move the gesture view the finger touched, not the wrapper `measure()` reads. `measureSpaceConsistent` is true when the surface offset agrees within `SURFACE_AGREE_PX` (10 px, both axes) with any of the previous measureSpace surface offsets in the process (an in-memory history of at most 5, ~80 B). A recurring offset is the visible-offset signature; stale one-offs (say 40 then 75 px) do not agree. The check runs about 100 ms in, which is when React commits the host's ghost and dims the source card. Reanimated can hold UI-prop commits during a React commit, so the measured transform may be one or more frames behind the finger. Since #3532 such lag is the `lag` band above, settled by one follow-up sample.

**When it runs.** Once per drag, on the UI thread. The host's ghost view carries the active provider's `ghostRef` (from `DragContext`, via the host store). DragGhostHost also sets `ghostMounted` (a `DragContext` shared value) in a layout effect while the ghost is mounted and clears it on unmount. `DraggableCard` checks on the first `onUpdate` at least `GHOST_CHECK_DELAY_MS` (100 ms) after `onStart` (the host mounts the ghost in the React commit after the drag starts). The check runs before that frame's `cardX/Y` write, against the finger of the previous write (the frame on screen). A drag that ends sooner is checked in `onEnd`. **`onEnd` is also the last chance (#3532):** a check still pending when the finger lifts (the ghost mounted late, its measures were null, or a sparse gesture sent few `onUpdate`s) makes one final attempt there, before the drop or snap-back moves the ghost, against the same path box. iOS CI hit this: Maestro's XCUITest swipe on the first FreeCell drag read `drag-check: unmeasured` on a drop that landed, because the mid-drag attempts had run out and the check gave up before the drop.

- **Not mounted.** The ghost is never measured unless `ghostMounted` is true and the UI-side `ghostRef()` is non-null. Before the first mount the ref is null, and `measure()` only guards `-1`, so measuring would throw a fatal JSI error in the worklet. After unmount the stale tag returns null plus a console warning. A not-mounted ghost is retried 100 ms later, up to `GHOST_CHECK_MAX_ATTEMPTS` (5) attempts; after that the check waits for `onEnd`. If the ghost is still not mounted in `onEnd`, the drag is recorded `unmeasured` with no measure.
- **Null measure.** A null measure is retried once. After `GHOST_CHECK_MAX_MEASURES` (2) nulls mid-drag the check waits for `onEnd`, which measures once more; if that is null too the drag is recorded `unmeasured`, never as an offset.
- **Transform ignored.** The ghost can measure at its host's origin (0,0 since #3531, within 1 px) while its transform is larger than the tolerance (`|cardX|` or `|cardY − lift|`). With today's Reanimated flags (synchronous UI props off, `measure()` includes the transform) that can only mean a real render failure: the ghost is stuck at the screen's top-left. It is reported as an event with `failKind: "transformIgnored"` on the same budget as `render`. If synchronous UI props were ever turned on, the signature would instead be a delta of about −(finger movement since the overlay mounted), which this guard does not catch. A `transformIgnored` event carries `deltaX/Y`, `deltaMeasureX/Y` = 0 and `failGesture`/`failMeasure` = false (the guard returns before the deltas are computed). Compare `ghostPageX/Y` with `expectedX/Y` for the real distance.
- **Why `unmeasured` (#3532 diagnostics).** An `unmeasured` verdict carries why, from the last attempt: `notMounted` (`ghostMounted` never true: the host never rendered the ghost, which the player also doesn't see), `noRef` (mounted, but the UI-side animated ref was still null), `nullMeasure` (ref present, `measure()` null), or `noSample` (the pan ended without `onEnd`, so no attempt ran). With it: the attempts and measures made, the ms from `onStart` to the first attempt that found the ghost mounted with its ref (`mount`, an upper bound; `none` if never) and to the verdict (`end`). The overlay shows it (`drag-check: unmeasured notMounted a=3 m=0 mount=none end=+600ms`) and the existing `drag.ghostCheck` breadcrumb carries it (`why`, `a`, `m`, `mount`, `end`); no new event. All of it is written on the existing per-drag check path, nothing per frame.
- **Web.** `measure()` warns and returns null on web, so the check is skipped entirely there: no measures, no tracking, no breadcrumb.

The per-drag state (grab, finger at start and the last two fingers, card measure at start, sources, deltas, attempts) is one shared value in `DragProvider` (`ghostCheck`, `ghostCheckState.ts`): one drag runs at a time, so cards hold none of it. `onUpdate` tracks the finger only while the check is pending. Once the check has run, `onUpdate` is one compare plus the arithmetic.

**Per-drag cost.** Passing drag: 1 ghost `measure()` (2 for a lag sample and its follow-up; at most `GHOST_CHECK_TOTAL_MEASURES` (3) with null retries and `onEnd`'s last attempt; 0 while the ghost is not mounted). Once the mid-drag budget is spent `onUpdate` is back to one compare (no `Date.now()`, no writes), no extra `runOnJS` hop (its short result rides the hop `onEnd` already makes), 0 bytes uploaded. Failing drag: +1 container `measure()` and 1 `runOnJS` hop to `recordGhostOffset`. Shared values: 2 per provider (`ghostMounted`, `ghostCheck`), none per card. One small object is allocated per drag in `onStart`.

**Breadcrumb.** Every checked drag leaves `drag.ghostCheck` (~170 B: `status` `ok`/`fail`/`unmeasured`, rounded `dx`/`dy` and measure-space `dmx`/`dmy`, `game`, `src`, `kind` = the `failKind` on a `fail`, and `cons` = `measureSpaceConsistent` on a measureSpace fail), so a later crash or feedback event carries the last result. Breadcrumbs cost nothing unless an event is sent.

**Triaging `drag.ghostOffset`** (Sentry, level `warning`, fingerprint `["drag.ghostOffset", failKind, game, sourceType]`, tags `subsystem: drag`, `failKind` (`render` = the host is shifted inside the RN layout; `transformIgnored` = the ghost is stuck at the screen's top-left; `measureSpace` = the RN surface is offset from RNGH's origin when `measureSpaceConsistent` is `true`, else a stale card measure), `measureSpaceConsistent` (`true`/`false`, measureSpace only), `game`, `sourceType` (`tableau`/`waste`/`foundation`/`freecell`), `platform`, `cardSize` (FreeCell `normal`/`large`), `drawMode` (Solitaire `draw1`/`draw3`)). Search: `subsystem:drag message:drag.ghostOffset`.

| Field                                                     | Meaning                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `deltaX/Y`                                                | Gesture space: rendered ghost minus where the finger says it should be, px. A constant `deltaY` across events means the host is shifted inside the RN layout.                                                                                                                                                                                                                                          |
| `deltaMeasureX/Y`                                         | Measure space: rendered ghost minus the card's `onStart` measure moved with the finger (0 without a card measure; −1 when the ghost was not measured). Includes frame lag; context only, the verdict is `surfaceOffsetX/Y`.                                                                                                                                                                            |
| `failGesture` / `failMeasure`                             | Which comparison exceeded its tolerance.                                                                                                                                                                                                                                                                                                                                                               |
| `fingerX/Y`                                               | RNGH `absoluteX/Y` of the frame the measured ghost was drawn for.                                                                                                                                                                                                                                                                                                                                      |
| `ghostPageX/Y`                                            | `measure()` of the ghost view (page space, after its transform; includes the lift).                                                                                                                                                                                                                                                                                                                    |
| `expectedX/Y`                                             | `finger − grab`: the unlifted ghost origin the finger implies.                                                                                                                                                                                                                                                                                                                                         |
| `grabX/Y`                                                 | The finger's offset inside the card at activation: the grab the ghost is positioned with (#3531).                                                                                                                                                                                                                                                                                                      |
| `surfaceOffsetX/Y`                                        | The card's gesture origin (`absolute − x`) minus its `measure()` at `onStart`: where the RN surface sits in RNGH space (+Y = ghost drawn below the finger; −1 = no card measure). The measureSpace verdict: beyond 12 px on an axis. A selected or shaking card biases it by up to ~8 px. A real offset can also round to −1: check `cardMeasuredX/Y` (−1 there = no card measure) to tell them apart. |
| `measureSpaceConsistent`                                  | measureSpace only: this surface offset agrees within 10 px with one of the process's previous (up to 4) measureSpace surface offsets.                                                                                                                                                                                                                                                                  |
| `cardX/Y`                                                 | The host's transform input for the measured frame (window coordinates; the drawn `translateY` is `cardY − lift`).                                                                                                                                                                                                                                                                                      |
| `containerPageX/Y` / `containerUsedX/Y`                   | A fresh container measure at check time (−1 = null) / the container offset at `onStart`. Context only: since #3531 the ghost is not drawn in the container.                                                                                                                                                                                                                                            |
| `cardSource` / `containerSource` / `cardMismatch`         | The drag-start diagnostics: which measures were usable, and whether the card measure disagreed with RNGH (see `drag.positionMismatch`).                                                                                                                                                                                                                                                                |
| `cardMeasuredX/Y`                                         | The card's `measure()` page origin at `onStart` (−1 = none).                                                                                                                                                                                                                                                                                                                                           |
| `fingerStepX/Y`                                           | Finger movement since the measured frame.                                                                                                                                                                                                                                                                                                                                                              |
| `tolX/Y`, `velocityX/Y`                                   | The tolerance applied (base + last finger step) and the RNGH pan velocity (px/s) at check time. A failure with a high velocity and a delta near the tolerance is likely frame lag.                                                                                                                                                                                                                     |
| `msSinceStart`, `measures`, `at`                          | When the check ran, ghost measures used, `update` or `end`.                                                                                                                                                                                                                                                                                                                                            |
| `windowWidth/Height`, `screenWidth/Height`, `orientation` | Device geometry.                                                                                                                                                                                                                                                                                                                                                                                       |
| `insetsTop/Bottom/Left/Right`                             | Launch-time safe-area insets (`initialWindowMetrics`; not updated on rotation; −1 = unavailable).                                                                                                                                                                                                                                                                                                      |
| `trace`                                                   | The last ≤ 5 drag starts, as for `drag.positionMismatch`.                                                                                                                                                                                                                                                                                                                                              |

No personal data is collected.

**Triage note: a late snap-back spring.** `snapBackAndClear` starts the previous drag's spring from the JS thread. If that `withSpring` write reaches the UI thread after the next drag's `onStart` (a busy JS thread, a quick re-grab), the spring overrides the new ghost until the next `onUpdate` write cancels it, about one frame. That drag's clear is generation-guarded, but a check landing on that frame reports a one-off offset roughly equal to the distance from the old card's origin to the new ghost, and it does not repeat on the next drag. A constant offset across events is the real bug.

**Volume, caps and dial.** One event is ~3.5 KB. `render` and `transformIgnored` events (real visible bugs) share one budget. Internal builds (`IS_INTERNAL_BUILD`, `buildFlavour.ts`) always report, at most `GHOST_OFFSET_MAX_EVENTS_INTERNAL` (3) per app process. Store builds report at most `GHOST_OFFSET_MAX_EVENTS_STORE` (1) per process, and only in a `GHOST_OFFSET_SAMPLE_RATE` (25%) share of processes, decided once per process. `measureSpace` has its own budget and never uses the render one: internal builds at most `GHOST_MEASURE_SPACE_MAX_EVENTS_INTERNAL` (3) per process, so a constant offset is recognisable across events; store builds send no event, only the breadcrumb (which carries `cons`). Worst case per process: internal 6 events (3 + 3) ≈ 21 KB; store 1 event (≈ 0.25 × 3.5 KB × processes that see the bug), ~0 once it is fixed. Every event also passes the server Sentry dial (`utils/sentryDial.ts`, `CLIENT_SENTRY_ENABLED` / `CLIENT_SENTRY_SAMPLE_RATE`), which can turn all client Sentry traffic down without a release. The dial has no per-message field (adding one would change the backend `client_sentry` contract), so the targeted kill switch for this event alone is a Sentry inbound filter (or rate limit) on the `drag.ghostOffset` message, as for `drag.positionMismatch`.

### Cards off the table (#3653)

Every card game draws its cards from pure geometry computed for a measured container: Solitaire and FreeCell from `game/_shared/cards/tableLayout.ts`, Hearts from `game/hearts/layout.ts`, Blackjack from `game/blackjack/layout.ts`. Cards only run off when that geometry and the container disagree (font scaling, safe-area insets, split screen, a tablet in landscape, or a bug like #3624). Those happen on real devices, which CI and the web recordings do not cover, so each screen checks its layout and reports a miss to Sentry, with a screenshot.

**The check** (`game/_shared/cards/offTableReport.ts`). Each screen runs it from an effect after a layout change: the container was measured, or the geometry or a card count changed. It never runs per frame or from a gesture or animation worklet, and it measures nothing: it compares the geometry's content bounds with the measured container, a few comparisons on numbers the screen already has. The first-frame estimate (the window less the chrome) never counts; only a container reported by `onLayout` does. Content may pass an edge by `OFF_TABLE_TOLERANCE` (3 dp) before it counts. For Solitaire and FreeCell the geometry already guarantees that the tallest legal column fits above the band (`computeTableGeometry`'s `ensureFits`), so the height check mostly catches what the geometry does not model: the 36 dp card floor on a felt too narrow for the board (a width overflow), a band measured taller than the felt can spare, and a mismatch between the geometry and what is drawn around it (the Large-cards scroller's padding and button strip, or a step other than the board's own). Hearts and Blackjack have minimum card sizes, so a small enough table overflows there too.

| Screen    | Content                                                                                                                                                                                         | Container                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Solitaire | The tallest tableau column's bottom (padding, top row, row gap, column at the board's step); the centred board's width                                                                          | The felt inside its rim, less the larger of its padding and the bottom band |
| FreeCell  | The same. With Large cards on, the board sits in its horizontal scroller (padding, and the button strip while it overflows) and is wider than the felt by design, so only its height is checked | The same                                                                    |
| Hearts    | The rotated bounds of the player's fanned hand and of the trick cards on the table                                                                                                              | The measured table (`hearts-table`)                                         |
| Blackjack | The dealer's fan (unless collapsed) and every player fan                                                                                                                                        | The measured felt, inside its border                                        |

**The event.** `cards.offTable`, level `warning`, through `captureThrottledMessage` (fixed message, fingerprint `["cards.offTable"]`). Search: `message:cards.offTable`.

| Field                                                             | Meaning                                                                                                                                                                       |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| tag `game`                                                        | `solitaire` / `freecell` / `hearts` / `blackjack`                                                                                                                             |
| tag `edge`                                                        | The edge that overflows most: `bottom` / `right` / `left` / `top`                                                                                                             |
| tag `deck`                                                        | The active deck's id                                                                                                                                                          |
| tag `largeCards`                                                  | FreeCell's Large cards as drawn (`true` / `false`); `false` elsewhere                                                                                                         |
| tag `platform`                                                    | `ios` / `android`                                                                                                                                                             |
| tag `screenshot`                                                  | Why the event has no screenshot: `store-build` (every store build), `skipped-custom-names` (internal build, Hearts with a seat name the player chose); absent when it has one |
| `overflow`, `overflowBottom/Right/Left/Top`                       | dp past the worst edge, and past each edge (negative: inside)                                                                                                                 |
| `windowWidth/Height`, `feltWidth/Height`, `containerWidth/Height` | The window, the felt (Hearts: the drawn felt) and the container the content was compared with                                                                                 |
| `contentLeft/Top/Right/Bottom`                                    | The content's bounds in the container's coordinates                                                                                                                           |
| `cardWidth/Height`, `step`, `compression`                         | Card size, the face-up (or fan) step, `TableGeometry.compression` or the table's mode                                                                                         |
| `columnLengths`, `handLengths`, `trickLength`, `dealerLength`     | Card counts per tableau column, per hand, in the trick, in the dealer's hand                                                                                                  |
| `fontScale`, `insetsTop/Bottom/Left/Right`, `orientation`         | `PixelRatio.getFontScale()`, the screen's safe-area insets (launch-time ones where the screen has none; −1 = unavailable), portrait or landscape                              |

The layout is pure, so these numbers alone reproduce the board in the web build. No identifiers are sent; the screenshot is the only new kind of data.

**The screenshot** (native only; web never initialises Sentry; **internal builds only**). App.tsx adds `Sentry.screenshotIntegration()` and sets `beforeScreenshot: shouldAttachScreenshot` (`utils/sentryConfig.ts`: true only for `event.message === "cards.offTable"` in an internal build), so no other event ever gets one. **Store builds never attach one** (owner decision, #3653 round 1): they still send the event, with its numbers only, tagged `screenshot: store-build`; store screenshots are to be revisited after a device measurement of their size and cost. App.tsx also sets `screenshot: { maskAllText: false }` (owner decision: ranks and captions readable). **Hearts with names the player chose gets none** (owner decision): when any seat shows a name that is not its default (a renamed seat, or the profile display name on the human seat), HeartsScreen still sends the event, tagged `screenshot: skipped-custom-names`, and `shouldAttachScreenshot` refuses it, so typed names never leave the device in an image. Event processors see the capture's tags before the screenshot integration runs (`@sentry/core` `prepareEvent` applies the scope data first). `attachScreenshot` stays off on purpose: in @sentry/react-native 8.31 it also switches on the native SDKs' own screenshot processors (sentry-android's `ScreenshotEventProcessor`, Cocoa's `SentryScreenshotIntegration`, which also writes one into crash reports), and those attach to native crashes and errors without asking `beforeScreenshot`. The JS integration calls `beforeScreenshot` per event and only for events with an exception, which `captureMessage` has because the SDK's default `attachStacktrace: true` adds a synthetic stack trace. `screenshot` is a separate native option from session replay's masking (the app runs no replay). On Android the JS-requested screenshot is never masked, whatever `screenshot` says; on iOS the screenshot source applies it. The screenshot is captured in the SDK's event processing, before `beforeSend`, so an event the dial then drops still costs one capture on the device (at most once per process), but uploads nothing.

**Volume, caps and dial.** One event is about 3 KB of text. Internal builds also attach one screenshot: a full-resolution native PNG, **not measured, likely 1–2 MB**. The SDK copies it to JS byte by byte over the bridge (Android `RNSentryModuleImpl.captureScreenshot` pushes each byte into a `WritableNativeArray`; iOS `RNSentry.mm` builds an `NSNumber` per byte), so capturing it costs a one-off main/JS-thread pause, possibly mid-game; that is why store builds send none. A healthy release sends close to 0. Internal builds (`IS_INTERNAL_BUILD`) send at most `OFF_TABLE_MAX_EVENTS_INTERNAL` (1) per app process. Store builds send at most `OFF_TABLE_MAX_EVENTS_STORE` (1) per process, and only in an `OFF_TABLE_SAMPLE_RATE` (25%) share of processes, decided once per process on the first overflow (a layout that fits never spends it). `captureThrottledMessage` adds its once-per-session key and the shared hourly budget. Worst case, a layout bug hitting every store player: about 0.25 × processes × 3 KB of text, no attachments. Internal builds: at most one event (≈ 3 KB + 1–2 MB) per process, against Sentry's attachment quota. Dials, no release needed: the server Sentry dial (`utils/sentryDial.ts`, `CLIENT_SENTRY_ENABLED` / `CLIENT_SENTRY_SAMPLE_RATE`) applies in `beforeSend` like every other message; the targeted kill switch for this event alone is a Sentry inbound filter (or rate limit) on the `cards.offTable` message.

**Still to verify on a device** (release builds, iOS and Android): that an internal build's `cards.offTable` event actually carries the `screenshot.png` attachment (the JS screenshot integration only runs for an event with an exception, which `captureMessage` gets only when its synthetic stack trace parses into at least one frame), that a store build's event carries none and is tagged `screenshot: store-build`, the screenshot's real size, and the length of the pause while it is copied.

### Drag debug overlay (#3529)

An internal-build tool for seeing, in one screenshot, how far the ghost is from the finger. It costs nothing when off: `DragDebugOverlay` is not mounted, and the pan worklets do no extra work either way (the overlay derives the finger from `cardX/Y + grab`, which the worklets already write).

**Turning it on.** Settings → "Drag debug overlay" (internal builds only; the row does not exist in a store build, and a stale stored "on" is ignored there). It is on by default in `EXPO_PUBLIC_TEST_HOOKS` builds (Maestro), off otherwise, and the choice is one boolean in AsyncStorage (`drag_debug_overlay`, `drag/dragDebug.ts`).

**While dragging** (drawn in the root `DragGhostHost`, so in the same space as the finger and the ghost):

- Crosshair: the finger (`cardX + grab`, `cardY + grab`).
- Outline (accent): the expected ghost frame, `finger − grab` lifted by `GHOST_LIFT` (what the ghost should cover). If the card sits away from it, the host is shifted inside the RN layout.
- Second outline (error colour): where the #3528 check found the ghost, drawn once the check has run. It is the ghost's page origin as the #3528 check measured it (also for a ghost stuck at the host origin), read from stored check state; it is absent when the check never got a measure.
- Panel (bottom-left, written from a UI-thread frame callback at most every 100 ms, so the last values and a check-state change land even with a still finger; no React render per frame):
  - `finger`, `expected`, `grab`: the numbers behind the crosshair and outline.
  - `check`: the one-per-drag ghost check (#3528): `idle`/`pending` until it runs, then `ok` / `FAIL` / `unmeasured`, with `d(x,y)` the gesture-space delta (the implied finger minus the latest finger) and `dm(x,y)` the measure-space delta.
  - `ghost measured`: the ghost's page origin from the check's measure (`n/a` until the check has one, and when it never gets one).
  - `surface`: the RN surface's offset from RNGH's origin from drag start (positive y = the ghost is drawn that far below the finger); `n/a` without a card measure.
  - `container used` / `card measured`: the container offset used at drag start and the card's own `measure()` origin (`n/a` without one).
  - `card:` / `container:`: where the drag origin came from (`measured`, `gesture`, `cached`).

The overlay never adds a measure: every number is the drag-start diagnostics or the once-per-drag #3528 check value, read from state the pan already stores.

**After a drag** a persistent line stays at the top: `drag-check: ok Δ(1,-2)`, `drag-check: FAIL <render|transformIgnored|measureSpace> Δ(0,118) at=<update|end> m=<measures> t=+<ms>` (for `measureSpace`, Δ is the surface offset; `at` / `m` / `t` are the report's `at`, `measures` and `msSinceStart`, #3896, so a CI log can tell a late-mounted ghost from a real mid-drag offset) or `drag-check: unmeasured`. It has `testID="drag-debug-result"` and the same text as its `accessibilityLabel`. It is fed by the existing end-of-drag / fail hop, so a passing drag adds no hop, and the next drag clears it. Web does not run the check, so no line appears there. Under it, `testID="drag-debug-seq"` reads `drag #N`: the number of results recorded in this app process, so a Maestro flow can tell this drag's result from the previous one's (#3532). A third line, `testID="drag-debug-drop"`, shows how the drag ended: `drop: accepted <zone>`, `drop: snapBack hit=<zone|none> zones=<n> missing=<n> finger=x,y near=<zone>@x,y,wxh` (the nearest legal zone's cached bounds) or `drop: cancelled <reason>`. It is written from DragContext's `endDrag` / `cancelDrag` and DraggableCard's snap-back hop (JS, once per drag, never on the frame path), only while the overlay is on. Under those lines, from the first touch on a card, `testID="drag-debug-touch"` counts what each layer saw in this app process (#3878): `touch down=<n> active=<n> end=<n> js=<n> lag=<ms|none> hold=<ms|none> dur=<ms|none>` (pan began, pan activated, pan ended, drag start handled on JS, the last start's onStart → JS delay, and, for the latest touch, `hold` = onBegin → onStart and `dur` = onStart → onEnd, #4113; the `unmeasured` detail carries the same ` hold= dur=` suffix while the overlay is on; the probe is process-wide and stamps the latest touch, so a second finger mid-drag restarts it). Native only: not rendered on web, where axe flags an unlabelled input and Maestro doesn't run. It is written from the UI thread (the pan worklets, which read the setting as a shared value so it can flip without rebuilding a gesture: one read, and while on one write, per gesture phase; the JS start hop writes `js` and `lag`), so it updates while the JS thread is blocked; see docs/TESTING.md.

---

## 8. Screen Layer

A game screen (`frontend/src/screens/<Game>Screen.tsx`) sits above the five layers and composes them. It wires the engine to the platform: the shell, the session, saving, pausing, the end of the game and the result card. It owns none of the rules, layout maths or drawing. The backend side of the same wiring is [`GAME-CONTRACT.md §2`](GAME-CONTRACT.md#2-frontend-contract).

### What a screen contains

- **Shell.** `GameShell` (`components/shared/GameShell.tsx`) with `gameType="<game>"`, which is required and adds the ⋯ menu's Stats (and Scorecard) items. `gameType={null}` is only for a screen that is not a play screen. Back defaults to the lobby. See [GAME-CONTRACT §2.2](GAME-CONTRACT.md#22-gameshell).
- **Session.** `useGameSync("<game>")` (`game/_shared/useGameSync.ts`) is the only path to `/games`: `markStarted()`, `complete()`, `setProgressSnapshot()`, and `resume()` for restored progress. See [GAME-CONTRACT §2.3](GAME-CONTRACT.md#23-usegamesync).
- **Rank and board.** `useGameLeaderboard("<game>", navigation, partition?)` returns `{ leaderboard, openLeaderboard }`. It wraps `useGameRank` (the rank lookup, called `useLeaderboardSubmit` before #2990) and `useLeaderboardLink` (the opener). Call `leaderboard.lookup(gameId)` once at game over and `leaderboard.reset()` on a new game, and pass `openLeaderboard` to both `GameShell` and the result card. A game with no board (Blackjack, Daily Word) uses none of them.
- **Saving.** The default is the game's storage module (`game/<name>/storage.ts`, built on `_shared/storageSlot`, #2987): the screen loads on mount, calls `resume()` for a saved mid-game (#2654) and saves after each change. Solitaire, FreeCell, Sudoku, Twenty48, Yacht, Sort (plus on background) and Daily Word do exactly that. The exceptions:
  - **Star Swarm** saves only a paused run: on pause, on backgrounding and on leaving the screen (`savePausedRun` → `savePausedState`). Its `game/starswarm/pauseStore.ts` writes AsyncStorage directly, not through `storageSlot`, and carries the engine counters (#2645). A run that is never paused is never saved.
  - **Hearts** saves at trick and hand transitions, on blur and on background, not after every card.
  - **Blackjack** saves from `BlackjackGameContext` (every `apply`), not from its screens.
  - **Mahjong** debounces its saves by `SAVE_DEBOUNCE_MS` in `useMahjongPersistence`, writing at once on leave, New Game and unmount.
  - **Cascade** throttles its saves (`SAVE_THROTTLE_MS` in `game/cascade/useCascadeSave.ts`) and saves whole on a pause.
- **Restore and save hook.** `usePersistedGameState({ load, save, clear })` (`game/_shared/usePersistedGameState.ts`, #3087) owns the game state and returns `{ state, setState, stateRef, loading, hasLoadedRef, clear, reload }`, plus `restoredRef`, which is internal: it carries the handler `useGameRestored` registers, and screens never touch it. It loads once on mount, and a load that lands after unmount sets nothing. It saves nothing until the load has landed, so a state set early can't overwrite the save, and after that it saves every non-null state (a null state is pre-game and saves nothing). `stateRef` follows each committed state (written at layout time, so a handler running before the passive effects flush still reads it), `clear()` deletes the save and ignores a failure, and `reload()` runs the load again for a Retry (`loading` turns true, a load still in flight is dropped, and the restore handler runs again when it lands). A load that rejects ends `loading` and saves nothing for the rest of the session, which protects a save that could not be read; FreeCell would then show an empty board. The storage slots never reject today. **A `load` option must be side-effect-free** (#3127): it returns data and writes nothing (no storage, no refs), because a dropped load (unmount, a later `reload()`, StrictMode's double mount) still runs to the end. Do side effects in the `useGameRestored` handler, which runs only for the load that lands; a load with more to report than the game resolves `new LoadResult(game, info)` and the handler receives `info` as its second argument. The screen's restore work (`resume()`, the guards for a resumed won game, a fresh deal on a clean slot, `usePausableClock`'s `adoptLoaded`) goes in a `useGameRestored(game, handler)` call after it. The handler runs once, when the load lands, with the loaded game or null, and a `setState` there replaces the loaded state in the same batch. That call is a separate hook because the handler uses things the screen builds on the hook's state (the play clock, the deal), and those exist only after the hook. Call the hook before `useCompletionTransition` so that a winning move is saved before the completion clears it. Throttling and debouncing stay outside the hook.
  - **Uses it:** Solitaire, Sudoku and FreeCell, each loading its stats inside `load`, and Daily Word (#3109). Daily Word's `load` fetches today's puzzle (offline, the one fetched ahead, #3230), then that puzzle's saved board: boards are kept one per puzzle (`daily_word_board_<puzzle_id>`, #3230; the old single slot `daily_word_state_v1` is migrated on first load). A saved board for today resumes; otherwise `load` returns today's fresh board. The restore handler, not the load, prunes every other puzzle's board (#3127); it never touches today's key, so the fresh board's save need not wait for it. A failed load (offline with no cached puzzle, past the 3-day offline window, or an error) resolves a null board with the reason in its info, and the restore handler shows the error; its Retry is `reload()`. A finished board it restores is already stored, so its `save` skips that state: a finished puzzle is never re-saved. Play Again clears the old puzzle's board and the next puzzle's board is saved under its own key. The board's shape is unchanged.
  - **Twenty48** (#3109) loads its best score inside `load` and saves every change with the one-shot `events` stripped. A clean slot's fresh game is saved at once, and a restored game is not written back. Its play clock still saves the paused board in the pause event's own handler (`saveOnLeave`), before any render, and the hook saves it again when it commits.
  - **Does not use it:**
    - **Yacht** (`GameScreen`, checked again in #3109) has no mount load: the lobby reads the save (`HomeScreen`'s `startYacht`) and passes the game through the route, so the board is there on the first render. The hook would start it null for a render and add a load the screen doesn't need. Its save is also four values written together (the board, the difficulty, the computer's scorecard from `useYachtCpuOpponent`, and the finished game's id), and two of them live outside the board's state. A finished game is kept saved with its id, so a VS game reopened with only the computer's last turn left still finds its rank; the lobby starts a new game over any other finished save.
    - **Sort** (checked again in #3109). Its save is the player's progress record (`saveProgress`: the unlocked level, plus the level and board in play), not a game state. That record loads with the level definitions in `useSortLevels`, which owns the load error and its Retry. The board in it becomes the screen's state only when the player taps Continue on the level grid, long after the load. The board is saved inside the record only in play, merged with the progress, and a solve writes the record without the board. The hook would own a state that is not on screen until Continue, and its save would have to merge into a record another hook loads.
    - **Mahjong** keeps `useMahjongPersistence` (`game/mahjong/useMahjongPersistence.ts`, #2961), with the owner's agreement (#3109). Its save stores the undo history as deltas (`MahjongUndoEntry`) and reads older snapshot saves through a shim, and it debounces its writes by `SAVE_DEBOUNCE_MS`, writing at once on leave, New Game and unmount. Its end of game uses `useCompletionTransition` all the same.
    - **Hearts**, **Star Swarm**, **Blackjack** and **Cascade** (`useCascadeSave`) save at their own moments, as listed above.
- **Pausing while away.** `usePauseWhileAway` (`hooks/usePauseWhileAway.ts`, #2735 / #2750), directly or through `usePausableClock`: Mahjong, Solitaire, Sudoku, Twenty48 and Cascade. Hearts pauses its play clock through it too (#3087). Its optional `onLeave` callback runs on every leave event (each blur, and each `AppState` change to `background` or `inactive`, with the previous status), even while the player is already away, after `onPause` and never at mount: Hearts saves there on the move to the background, Sort saves its board on each move to `background` or `inactive`, and Star Swarm pauses and saves a live run (a run resumed while the app stayed inactive is paused again by the next event). Yacht keeps its own background listener but shares the hook's `isAwayStatus` check.
- **The app overlay counts as away (#2944).** The header's ⋯ menu, the feedback sheet (from the menu or the "?" button) and the New Game confirmation are native `Modal`s: they neither blur the screen nor change `AppState`, yet the player can't see or play the game behind them. `AppHeader` reports them through `hooks/appOverlay.ts` (`useReportAppOverlay`), and `usePauseWhileAway` treats an open overlay as a third away reason. So every screen on the hook (and on `usePausableClock`) stops its clock while one is open, and `onLeave` gets `{ reason: "overlay" }`: Star Swarm pauses its live run there, and the player resumes from the pause overlay. A screen with its own clock or real-time loop that doesn't use the hook must read `useAppOverlayOpen()` and treat it as away too. `GameResultModal` holds its card while an overlay is open, and presents it `OVERLAY_DISMISS_SETTLE_MS` after the overlay closes: on iOS a second native Modal can't present while another is up or still dismissing.
- **End of game.** `useCompletionTransition(state, isComplete, handlers)` (`game/_shared/useCompletionTransition.ts`, #3087) runs the step from playing to complete, once per game. It fires on each rising edge of `isComplete`, and a null state (pre-game, a cleared board) rearms it. The first edge of a game runs `onComplete`, where the screen ends the session (`complete()`), clears the save (the persisted-state hook's `clear()`, or Mahjong's `discardSave()`), asks for the rank (`lookup()`), works out the best with `bestOf` and saves its stats, in that order. A game the restore loaded already complete is marked with the returned `markRestoredComplete()` (in the `useGameRestored` handler, or Mahjong's mount load): its edge runs `onAlreadyComplete` instead. That records nothing new (no rank, no best, no stats), since its result was counted when it happened. It clears the save, and repeats only what is safe to repeat: `complete()` (a no-op once the session has ended) in FreeCell, Solitaire and Mahjong, the result card in Solitaire, and the idempotent layout unlock in Mahjong. A second edge in one game goes there too. New Game calls the returned `reset()`. The edge is an effect, so it runs after the save of the winning move and after any effect called above it; call `useGameRestored` after it, since the restore handler uses `markRestoredComplete` (the handler is registered at layout time, so its place among the effects changes nothing). The handlers are read at the edge and need no memoising. A plain function in place of the handlers runs on every edge with no once-per-game guard (Sudoku). The "new best" rule is shared: `bestOf(prior, value, lowerIsBetter)` (`game/_shared/bestOf.ts`, #2977). A first result is never a new best.
  - **Uses it:** FreeCell, Solitaire, Mahjong (`onComplete` plus `onAlreadyComplete`) and Sudoku (the plain function: a restored solved puzzle has no session to complete and no usable time, so the same path records nothing for it).
  - **Sort** (#3109) uses the plain function. Its edge is a solved board whose result card is not up (`isComplete && !showWinModal`), which keeps the screen's own timing: it fires on the solve, and again whenever the card is closed while the solved board is still in state (Change Level). That second edge finds the session already closed, so it records no game and asks for no rank. Every solve is scored, replays included, so there is no once-per-game guard. A solve saves progress rather than clearing a save, and Sort never restores a solved board (only an unfinished one is saved), so it has nothing to pass to `markRestoredComplete`.
  - **Twenty48** (#3109) uses it for its game over only: the edge clears the save (`onComplete`, and `onAlreadyComplete` for a game restored already over, marked by `markRestoredComplete()`), and New Game calls `reset()`. Its session is still finished inside the move handler, in the same call as the move that wins or loses: reaching 2048 (with Keep Playing after it) is not a game over, so it can't be this edge, and the loss is finished there too so both ends stay in one place.
  - **Does not use it:**
    - **Hearts** ends on its `game_over` phase and keeps the finished game saved, with its game id, so a reopened card asks for its rank again. It does not clear the save, and its session completion and its game-over sound are separate effects.
    - **Yacht**, **Daily Word**, **Blackjack** and **Star Swarm** keep their own end-of-game flow. #3087 moved only the screens that had the `prevCompleteRef` / `winRecordedRef` edge.
    - **Cascade** keeps its own end-of-game flow (`CascadeScreen`, `useCascadeSession`).
- **Engine events.** `useGameEvents(state.events, handlers)` for one-shot sounds and effects (Yacht, FreeCell, Hearts, Blackjack). Events are one-shot and must not replay on reload: Twenty48 and Blackjack strip them before `saveGame`.
- **Sound players.** Each `useSound` / `useSoundVariants` key is an audio player. Players are shared per distinct asset, and a rarely heard sound (win/lose, a one-off cue) is marked `{ lazy: true }` (`LAZY_SOUND`) so its player is created on first play; frequent sounds stay eager so the first play has no latency. See [PERFORMANCE.md, Audio](PERFORMANCE.md#audio) (#3604).
- **Result.** `GameResultModal` (`components/result/`, #2504, split in #2990), and nothing else: no screen builds its own result screen. Blackjack's Goal Reached screen renders the same `ResultCard` inline. See [GAME-CONTRACT §2.5](GAME-CONTRACT.md#25-result-card-and-leaderboard).
- **Components.** Boards, piles, overlays, pickers and the dev panel live in `components/<game>/` (#2979). Dev panels build on `components/dev/DevPanelShell` (#2978) and only render in dev and internal builds. The screen file defines no board, overlay or panel component of its own (Star Swarm's `StarSwarmGame` is the screen body behind its hydration gate).

Restoring and saving go through `usePersistedGameState`, and the end of the game through `useCompletionTransition`, both described above, for the screens they fit. A screen that repeats a reset block (leaving one game for the next) keeps it in one local function, such as Mahjong's and Hearts' `leaveCurrentGame()` and Sort's `leaveBoard()`.

### No per-frame React state

A screen never calls `setState` once per frame. Per-frame values live in Reanimated shared values (§5) or in refs that a canvas loop reads. Star Swarm's canvas runs the engine in a ref and writes one display list to a shared value per frame (§6), so the screen only re-renders on lifecycle changes (picker, running, paused, over). Cascade's loop does the same with a packed frame buffer and a Picture (`game/cascade/render/`, #2960).

### The screen header

Every game screen starts with a block comment of roughly 10–18 lines. It names the screen, then lists the screen's concerns in order, each with the issues behind it, so a reader knows what the file wires before reading 500+ lines. Mahjong's header (`screens/MahjongScreen.tsx`) is the template (its full text runs longer; the shape is what to copy):

```ts
/**
 * MahjongScreen — Mahjong Solitaire with full lifecycle wiring (#874).
 *
 * Concerns:
 *   1. Game logic — dispatches engine functions (selectTile, shuffleBoard,
 *      undoMove) …; engine is pure and replaces state wholesale.
 *   2. Persistence — AsyncStorage save/resume, debounced (useMahjongPersistence).
 *   3. Instrumentation — useGameSync session started on first tile tap … (#2627).
 *   4. Result (#2510) — the shared GameResultModal …
 *   5. Audio + animations (#914) — … useMahjongFeedback (#2981).
 */
```

Keep it a list of what the screen wires, not a description of the game (that is [`docs/games/<game>.md`](games/), which links back to the screen). Update the header when a concern moves into or out of the file. Cascade's screen header (`CascadeScreen.tsx`) lists its ten concerns.

---

## 9. New-Game Gameplay Checklist

This supplements the backend checklist in [`GAME-CONTRACT.md §3`](GAME-CONTRACT.md#3-new-game-checklist).

### Logic layer

- [ ] `frontend/src/game/<name>/engine.ts` is headless — no React, no AsyncStorage, no animation imports
- [ ] Rule engine is covered by unit tests runnable in Node (no React Native environment needed)
- [ ] `validateMove` and `applyMove` (or equivalent) are pure functions — same input always produces same output
- [ ] Play-affecting randomness uses the seed or the `setRng` slot; any module-level counter is restored when a saved game loads, and reset in tests ([ARCHITECTURE §3.2](ARCHITECTURE.md#32-determinism-rng-and-counters-2985-2999))

### Layout layer

- [ ] A `calculate<Name>Layout()` function exists in `frontend/src/game/<name>/layout.ts`
- [ ] All tile/card/piece dimensions are derived from this function — no pixel constants in child components
- [ ] Minimum readable size is clamped (cards ≥ 36px wide, tiles ≥ 28px wide)
- [ ] Validated on iPhone SE (375pt wide) and at least one tablet size

### Gesture layer

- [ ] Card games: uses shared `DragProvider` + `DraggableCard` + `DropTarget`
- [ ] Tap-only controls use an accessible native activation path; if `GestureDetector` is used for primary input, an equivalent screen-reader activation action is wired explicitly
- [ ] Tap fallback works independently of drag (test with drag disabled)
- [ ] Shared draggable cards expose an accessibility label plus activation action that reaches the same tap/move-validation path
- [ ] Tested on a physical iOS device (not only simulator)

### Animation layer

- [ ] No `setState` called on every gesture frame — position tracked via `useSharedValue`
- [ ] Game state committed in animation completion callback, not before animation starts
- [ ] `useReduceMotion()` path skips intermediate steps but still commits game state
- [ ] Every animation sequence uses `withSequence`/`withDelay` — no `setTimeout` chains

### Rendering layer

- [ ] Pile/tile/piece components are purely presentational (no logic, no gesture detection)
- [ ] If using Skia Canvas: web fallback (`GameCanvas.web.tsx`) exists with identical hit-test logic
- [ ] Overlays (ghost, burst, highlights) rendered as absolute-positioned siblings inside the game root

### Screen layer

- [ ] The screen file opens with a roughly 10–18-line header listing its concerns with issue refs (§8)
- [ ] Everything renders inside `GameShell` with `gameType="<game>"`
- [ ] Boards, piles, overlays and the dev panel live in `components/<game>/`; the screen defines none of its own
- [ ] A game with its own clock pauses it through `usePauseWhileAway` / `usePausableClock`; saved progress restores on mount and calls `resume()` (through `usePersistedGameState` where it fits, §8)
- [ ] Game over fires once per game, through `useCompletionTransition` where it fits (§8); a game restored already complete records nothing; "new best" comes from the shared personal best (`game/_shared/personalBest.ts`, #3757: `judgeResult`/`recordResult`, which apply `bestOf` with the game's metric)
- [ ] No React state is set once per frame

### Reporting

How a finished game reaches the server and the player. The rules are in [`ARCHITECTURE.md §4`](ARCHITECTURE.md#4-persistence-and-offline-contract) and the screens in [`ARCHITECTURE.md §14`](ARCHITECTURE.md#14-result-leaderboard-and-stats-screens); this game's own page goes in [`docs/games/`](games/).

- [ ] The screen records its session through `useGameSync("<game>")` only: `markStarted()` on the player's first real action, `complete()` on game over, `setProgressSnapshot()` so the hook's own abandons carry the result block, and `resume()` when it restores saved progress. No direct `/games` calls and no queue of its own.
- [ ] The outcome comes from `recordedOutcome()` (`game/_shared/recordedOutcome.ts`). `win` / `loss` / `push` only if the game has a winner — its backend module sets `has_winner = True`, which reaches the app as `HAS_WINNER` in `api/vocab.ts`. Every other game records `completed`. The outcome guard (`game/_shared/outcomeGuard.ts`) fails the screen tests if it doesn't.
- [ ] Duration: pass `durationMs` only if the game measures its own active play time (paused while backgrounded or idle); otherwise pass nothing and `useGameSync`'s active-play window fills it in. Never send wall-clock start-to-end time. A screen that shows a picker or a new board before its session opens calls `resetPlayWindow()` when play begins — **only with no session open**, because it drops what the window has counted. Guard it with `if (!syncGetGameId())` (Yacht's `GameScreen`, Star Swarm, Blackjack) or close the session first (FreeCell's New Game, Sort's level select); with a session open, `start()` / `restart()` reset the window themselves.
- [ ] `summary.result` matches the backend module's `result_model`, including any fields the game's daily-challenge goals read (`backend/daily_challenge/definitions.py`).
- [ ] The result card is `GameResultModal` (`components/result/`). For a game with a board, `const { leaderboard, openLeaderboard } = useGameLeaderboard("<game>", navigation)` and `leaderboard.lookup(gameId)` once at game end: the card only reads the rank (`GET /games/{id}/rank`); it submits no score. Pass `submission={toSubmission(leaderboard)}`, and `onViewLeaderboard={openLeaderboard}` so "View leaderboard" appears when the board is openable.
- [ ] Stats entry: every `GameShell` on one of the game's play screens gets `gameType="<game>"`, which adds the ⋯ menu's "Stats" item (and "Scorecard" for a game in `SCORECARD_GAMES`). A screen of the game that is not a play screen — a run history (`BlackjackStatsScreen`), a detail or inspector screen (`MahjongLayoutDetailScreen`, `MahjongLayoutInspectorScreen`), the scorecard (`ScorecardScreen`) — passes `gameType={null}` (ARCHITECTURE §14). Add the game to `SCORECARD_GAMES` (`navigation/scorecards.ts`) only if it has a live in-match view.
