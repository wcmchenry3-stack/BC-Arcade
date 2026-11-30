// #4069: hook-level check of the iOS async path. expo-audio's preload() is mocked here (not in the
// global jest.setup mock) with a promise each test resolves explicitly, so nothing depends on
// event-loop timing.
import { renderHook, act } from "@testing-library/react-native";
import React from "react";
import { Platform } from "react-native";
import { clearPreloadedSource, createAudioPlayer, preload } from "expo-audio";
import { SoundProvider } from "../SoundContext";
import { LAZY_SOUND, useSound } from "../useSound";

const mockPlayers: { play: jest.Mock; remove: jest.Mock }[] = [];

jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn(() => {
    const p = {
      play: jest.fn(() => Promise.resolve()),
      seekTo: jest.fn(() => Promise.resolve()),
      pause: jest.fn(),
      remove: jest.fn(),
      volume: 1,
    };
    mockPlayers.push(p);
    return p;
  }),
  preload: jest.fn(),
  clearPreloadedSource: jest.fn(() => Promise.resolve()),
  setIsAudioActiveAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
}));

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(SoundProvider, null, children);
}

const REG: Record<string, number> = { beep: 41 };
const originalOS = Platform.OS;

// One resolver per preload() call; a preload stays pending until the test resolves it.
let preloadResolvers: (() => void)[] = [];
const resolvePreload = async (i = 0) => {
  await act(async () => {
    preloadResolvers[i]!();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPlayers.length = 0;
  preloadResolvers = [];
  Platform.OS = "ios";
  (preload as jest.Mock).mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        preloadResolvers.push(resolve);
      })
  );
});
afterEach(() => {
  Platform.OS = originalOS;
});

it("an eager useSound on iOS preloads at mount and creates its player only after the preload resolves", async () => {
  const { result, unmount } = await renderHook(() => useSound("beep", REG), { wrapper });
  expect(preload).toHaveBeenCalledTimes(1);
  expect(createAudioPlayer).not.toHaveBeenCalled();

  await resolvePreload();
  expect(createAudioPlayer).toHaveBeenCalledTimes(1);

  await act(async () => {
    result.current.play();
  });
  expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);

  await unmount();
  expect(mockPlayers[0]!.remove).toHaveBeenCalledTimes(1);
});

it("a play() before the preload resolves is played once, after it resolves, with no synchronous create", async () => {
  const { result, unmount } = await renderHook(() => useSound("beep", REG), { wrapper });
  await act(async () => {
    expect(result.current.play()).toBe(true);
  });
  expect(createAudioPlayer).not.toHaveBeenCalled();

  await resolvePreload();
  expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);
  await unmount();
});

it("a never-played lazy useSound neither preloads nor clears a preload", async () => {
  const { unmount } = await renderHook(() => useSound("beep", REG, 1, LAZY_SOUND), { wrapper });
  await unmount();
  expect(preload).not.toHaveBeenCalled();
  expect(clearPreloadedSource).not.toHaveBeenCalled();
});
