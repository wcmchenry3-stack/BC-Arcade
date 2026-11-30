// #4069: hook-level check of the iOS async path. expo-audio's preload() is mocked here (not in the
// global jest.setup mock) to resolve asynchronously, as it does on device.
import { renderHook, act } from "@testing-library/react-native";
import React from "react";
import { Platform } from "react-native";
import { createAudioPlayer, preload } from "expo-audio";
import { SoundProvider } from "../SoundContext";
import { useSound } from "../useSound";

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
  preload: jest.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 0))),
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

beforeEach(() => {
  jest.clearAllMocks();
  mockPlayers.length = 0;
  Platform.OS = "ios";
});
afterEach(() => {
  Platform.OS = originalOS;
});

it("an eager useSound on iOS preloads at mount and creates its player only after the preload resolves", async () => {
  const { result, unmount } = await renderHook(() => useSound("beep", REG), { wrapper });
  // Mounted and effects run, but the preload's timer has not fired: nothing created yet.
  expect(preload).toHaveBeenCalledTimes(1);
  expect(createAudioPlayer).not.toHaveBeenCalled();

  await act(async () => {
    await new Promise((r) => setTimeout(r, 5));
  });
  expect(createAudioPlayer).toHaveBeenCalledTimes(1);

  await act(async () => {
    result.current.play();
  });
  expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);

  await unmount();
  expect(mockPlayers[0]!.remove).toHaveBeenCalledTimes(1);
});
