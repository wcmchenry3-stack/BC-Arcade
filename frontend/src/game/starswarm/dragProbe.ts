/**
 * #4106: what the Star Swarm pan gesture actually received, for the next edge-drag failure.
 *
 * `e2e/maestro/flows/starswarm/edge-drag.yaml` flaked with the ship stopping short after a
 * swipe, and nothing said whether Maestro lost the final moves, whether the lift arrived but
 * `onEnd` reported `success: false`, or whether `onFinalize` ran with no `onEnd`. This keeps the
 * last drag's numbers in one module-level record; ShipXDebug renders them as a second line
 * (testID `drag-debug-starswarm`) that `e2e/maestro/diagnose.py` prints on a failure.
 *
 * Test builds only: every `note*` returns at once unless `areTestHooksEnabled()`. Recording is a
 * few number assignments, with no allocation, logging, setState, network or Sentry, so the
 * gesture path pays nothing. Nothing is stored or sent: 0 bytes per game and per day.
 *
 * Line format (`formatDragProbe`), non-finite or unknown values print `-`:
 *   `drag #3 a:180 s:2.89 mv:12 lastTx:385 end:529 ok:1 fin:0 x:343`
 *   #   drag sequence number (1-based; `drag -` before any drag)
 *   a   ship anchor X (canvas units) at onBegin       s    layout scale
 *   mv  onChange events while the drag was active     lastTx  last onChange translationX
 *   end translationX seen by onEnd (`-` if none)      ok   onEnd success flag (1/0, `-` if none)
 *   fin 1 when onFinalize ran with no onEnd before it x   commanded ship X after the gesture ended
 *
 * `x` is the canvas's commanded X (`getPlayerX`), read after onEnd's release step. Where the drag
 * is ignored (Extraction) it stays where it was. The record is module-level: it outlives the
 * screen, so a new session shows the previous session's last drag until its own first drag.
 */
import { areTestHooksEnabled } from "../_shared/envFlags";

interface DragProbe {
  n: number;
  active: boolean;
  anchorX: number;
  scale: number;
  moves: number;
  lastTx: number;
  ended: boolean;
  endTx: number;
  success: boolean;
  finalizedNoEnd: boolean;
  shipX: number;
}

const probe: DragProbe = {
  n: 0,
  active: false,
  anchorX: NaN,
  scale: NaN,
  moves: 0,
  lastTx: NaN,
  ended: false,
  endTx: NaN,
  success: false,
  finalizedNoEnd: false,
  shipX: NaN,
};

/** A drag was anchored in the drag zone (Controls' onBegin). */
export function probeDragBegin(anchorX: number, scale: number): void {
  if (!areTestHooksEnabled()) return;
  probe.n += 1;
  probe.active = true;
  probe.anchorX = anchorX;
  probe.scale = scale;
  probe.moves = 0;
  probe.lastTx = NaN;
  probe.ended = false;
  probe.endTx = NaN;
  probe.success = false;
  probe.finalizedNoEnd = false;
  probe.shipX = NaN;
}

/** An onChange reached the drag (the drag is active). */
export function probeDragChange(translationX: number): void {
  if (!areTestHooksEnabled() || !probe.active) return;
  probe.moves += 1;
  probe.lastTx = translationX;
}

/** onEnd ran for the active drag; `shipX` is the commanded ship X after the lift was applied. */
export function probeDragEnd(translationX: number, success: boolean, shipX: number): void {
  if (!areTestHooksEnabled() || !probe.active) return;
  probe.ended = true;
  probe.endTx = translationX;
  probe.success = success;
  probe.shipX = shipX;
  probe.active = false;
}

/** onFinalize ran; flags the drag when no onEnd came before it. A no-op after onEnd. */
export function probeDragFinalize(shipX: number): void {
  if (!areTestHooksEnabled() || !probe.active) return;
  probe.finalizedNoEnd = true;
  probe.shipX = shipX;
  probe.active = false;
}

function num(v: number, digits = 0): string {
  return Number.isFinite(v) ? (digits ? v.toFixed(digits) : String(Math.round(v))) : "-";
}

/** The overlay line for the current / last drag (see the file header for the format). */
export function formatDragProbe(): string {
  if (probe.n === 0) return "drag -";
  const end = probe.ended ? num(probe.endTx) : "-";
  const ok = probe.ended ? (probe.success ? "1" : "0") : "-";
  return (
    `drag #${probe.n} a:${num(probe.anchorX)} s:${num(probe.scale, 2)} mv:${probe.moves}` +
    ` lastTx:${num(probe.lastTx)} end:${end} ok:${ok} fin:${probe.finalizedNoEnd ? 1 : 0}` +
    ` x:${num(probe.shipX)}`
  );
}

/** @internal Test-only: forget every drag. */
export function __resetDragProbeForTests(): void {
  probe.n = 0;
  probe.active = false;
  probe.anchorX = NaN;
  probe.scale = NaN;
  probe.moves = 0;
  probe.lastTx = NaN;
  probe.ended = false;
  probe.endTx = NaN;
  probe.success = false;
  probe.finalizedNoEnd = false;
  probe.shipX = NaN;
}
