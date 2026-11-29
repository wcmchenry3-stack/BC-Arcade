/**
 * #4106: Controls feeds the drag probe from the REAL pan gesture (as Controls.dragRelease.test
 * does), and ShipXDebug shows it as `drag-debug-starswarm` under the unchanged ship-x line.
 */
jest.unmock("react-native-gesture-handler");

import React from "react";
import { act, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { createGestureController } from "react-native-gesture-handler/jest-utils";

import Controls, { STARSWARM_PAN_TEST_ID } from "../Controls";
import ShipXDebug, { DRAG_DEBUG_TEST_ID, SHIP_X_DEBUG_POLL_MS } from "../ShipXDebug";
import type { GameCanvasHandle } from "../GameCanvas";
import { CANVAS_H, CANVAS_W, PLAYER_W } from "../../../game/starswarm/engine";
import type { StarSwarmState } from "../../../game/starswarm/engine";
import {
  __resetDragProbeForTests,
  formatDragProbe,
  probeDragBegin,
  probeDragChange,
  probeDragEnd,
} from "../../../game/starswarm/dragProbe";

const DRAG_Y = CANVAS_H * 0.9;
const ORIGINAL = process.env.EXPO_PUBLIC_TEST_HOOKS;

beforeEach(() => {
  process.env.EXPO_PUBLIC_TEST_HOOKS = "1";
  __resetDragProbeForTests();
});
afterAll(() => {
  if (ORIGINAL === undefined) delete process.env.EXPO_PUBLIC_TEST_HOOKS;
  else process.env.EXPO_PUBLIC_TEST_HOOKS = ORIGINAL;
});

async function setup() {
  const game = { x: CANVAS_W / 2 };
  const handle = {
    setPlayerX: (v: number) => {
      game.x = v;
    },
    getPlayerX: () => game.x,
    getState: () =>
      ({
        phase: "Playing",
        wave: 1,
        canvasW: CANVAS_W,
        player: { x: game.x, width: PLAYER_W },
      }) as unknown as StarSwarmState,
  } as unknown as GameCanvasHandle;
  const ref = { current: handle } as React.RefObject<GameCanvasHandle | null>;
  await render(
    <GestureHandlerRootView>
      <Controls
        canvasRef={ref}
        scale={1}
        isLiveRun
        isPaused={false}
        onPause={jest.fn()}
        onResume={jest.fn()}
        onNewGame={jest.fn()}
      />
    </GestureHandlerRootView>
  );
  return { game, pan: createGestureController(STARSWARM_PAN_TEST_ID) };
}

describe("Controls drag probe", () => {
  it("records every move and the successful end", async () => {
    const { pan } = await setup();
    pan.begin({ y: DRAG_Y, translationX: 0 });
    pan.activate({ y: DRAG_Y, translationX: 0 });
    for (const tx of [10, 20, 30]) pan.update({ y: DRAG_Y, translationX: tx });
    pan.end({ y: DRAG_Y, translationX: 50 });
    expect(formatDragProbe()).toBe("drag #1 a:180 s:1.00 mv:3 lastTx:30 end:50 ok:1 fin:0 x:230");
  });

  it("records a cancelled gesture's end with success false (and no lift applied)", async () => {
    const { pan } = await setup();
    pan.begin({ y: DRAG_Y, translationX: 0 });
    pan.activate({ y: DRAG_Y, translationX: 0 });
    pan.update({ y: DRAG_Y, translationX: 10 });
    pan.cancel({ y: DRAG_Y, translationX: 150 });
    expect(formatDragProbe()).toContain("mv:1 lastTx:10 end:150 ok:0 fin:0 x:190");
  });

  it("flags a gesture finalized without an end (failed before it activated)", async () => {
    const { pan } = await setup();
    pan.begin({ y: DRAG_Y, translationX: 0 });
    pan.fail({ y: DRAG_Y, translationX: 0 });
    expect(formatDragProbe()).toBe("drag #1 a:180 s:1.00 mv:0 lastTx:- end:- ok:- fin:1 x:180");
  });

  it("does not record a touch above the drag zone", async () => {
    const { pan } = await setup();
    pan.begin({ y: 1, translationX: 0 });
    pan.activate({ y: 1, translationX: 0 });
    pan.end({ y: 1, translationX: 120 });
    expect(formatDragProbe()).toBe("drag -");
  });

  it("records nothing in a build without test hooks", async () => {
    process.env.EXPO_PUBLIC_TEST_HOOKS = "0";
    const { pan } = await setup();
    pan.begin({ y: DRAG_Y, translationX: 0 });
    pan.activate({ y: DRAG_Y, translationX: 0 });
    pan.update({ y: DRAG_Y, translationX: 10 });
    pan.end({ y: DRAG_Y, translationX: 50 });
    expect(formatDragProbe()).toBe("drag -");
  });
});

describe("ShipXDebug drag line", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("renders the drag line under the unchanged ship-x line and follows the probe", async () => {
    await render(<ShipXDebug read={() => 343.4} />);
    expect(screen.getByTestId("starswarm-debug-shipx").props.children).toBe("ship-x: 343");
    expect(screen.getByTestId(DRAG_DEBUG_TEST_ID).props.children).toBe("drag -");
    probeDragBegin(180, 2);
    probeDragChange(385);
    probeDragEnd(529, true, 343);
    await act(async () => {
      jest.advanceTimersByTime(SHIP_X_DEBUG_POLL_MS);
    });
    expect(screen.getByTestId(DRAG_DEBUG_TEST_ID).props.children).toBe(
      "drag #1 a:180 s:2.00 mv:1 lastTx:385 end:529 ok:1 fin:0 x:343"
    );
    expect(screen.getByTestId("starswarm-debug-shipx").props.children).toBe("ship-x: 343");
  });
});
