/** #4106: the drag probe records only in test builds and formats the last drag's pan events. */
import {
  __resetDragProbeForTests,
  formatDragProbe,
  probeDragBegin,
  probeDragChange,
  probeDragEnd,
  probeDragFinalize,
} from "../dragProbe";

const ORIGINAL = process.env.EXPO_PUBLIC_TEST_HOOKS;

beforeEach(() => {
  process.env.EXPO_PUBLIC_TEST_HOOKS = "1";
  __resetDragProbeForTests();
});
afterAll(() => {
  if (ORIGINAL === undefined) delete process.env.EXPO_PUBLIC_TEST_HOOKS;
  else process.env.EXPO_PUBLIC_TEST_HOOKS = ORIGINAL;
});

describe("dragProbe", () => {
  it("prints `drag -` before any drag", () => {
    expect(formatDragProbe()).toBe("drag -");
  });

  it("formats every field of a finished drag", () => {
    probeDragBegin(180, 2.894);
    probeDragChange(100);
    probeDragChange(385);
    probeDragEnd(529, true, 343);
    expect(formatDragProbe()).toBe("drag #1 a:180 s:2.89 mv:2 lastTx:385 end:529 ok:1 fin:0 x:343");
  });

  it("counts the drag sequence and resets the per-drag fields", () => {
    probeDragBegin(180, 1);
    probeDragChange(5);
    probeDragEnd(5, true, 185);
    probeDragBegin(200, 1);
    expect(formatDragProbe()).toBe("drag #2 a:200 s:1.00 mv:0 lastTx:- end:- ok:- fin:0 x:-");
  });

  it("shows a drag with no onEnd yet as active", () => {
    probeDragBegin(180, 1);
    probeDragChange(12);
    expect(formatDragProbe()).toContain("mv:1 lastTx:12 end:- ok:- fin:0");
  });

  it("records an onEnd with success false", () => {
    probeDragBegin(180, 1);
    probeDragEnd(40, false, 180);
    expect(formatDragProbe()).toContain("end:40 ok:0 fin:0 x:180");
  });

  it("flags onFinalize with no onEnd, and not after one", () => {
    probeDragBegin(180, 1);
    probeDragFinalize(190);
    expect(formatDragProbe()).toContain("end:- ok:- fin:1 x:190");
    probeDragBegin(180, 1);
    probeDragEnd(40, true, 220);
    probeDragFinalize(999);
    expect(formatDragProbe()).toContain("ok:1 fin:0 x:220");
  });

  it("ignores events with no drag in progress", () => {
    probeDragChange(5);
    probeDragEnd(5, true, 1);
    probeDragFinalize(1);
    expect(formatDragProbe()).toBe("drag -");
  });

  it("prints non-finite numbers as `-`", () => {
    probeDragBegin(NaN, Infinity);
    probeDragChange(NaN);
    probeDragEnd(-Infinity, true, NaN);
    expect(formatDragProbe()).toBe("drag #1 a:- s:- mv:1 lastTx:- end:- ok:1 fin:0 x:-");
  });

  it("records nothing when test hooks are disabled", () => {
    process.env.EXPO_PUBLIC_TEST_HOOKS = "0";
    probeDragBegin(180, 1);
    probeDragChange(5);
    probeDragEnd(5, true, 185);
    probeDragFinalize(185);
    expect(formatDragProbe()).toBe("drag -");
  });
});
