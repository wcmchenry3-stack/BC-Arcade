// #4069: on iOS an eager pooled player is built off the JS thread. acquireSound calls expo-audio's
// async preload() and only creates the player once it resolves; createAudioPlayer is never called
// synchronously at mount.
import { clearPreloadedSource, createAudioPlayer, preload } from "expo-audio";
import { Platform } from "react-native";
import { acquireSound, pooledPlayerCountForTests, type SoundHold } from "../soundPool";
import { resetAudioSessionForTests } from "../audioSession";

interface MockPlayer {
  source: number;
  play: jest.Mock;
  seekTo: jest.Mock;
  pause: jest.Mock;
  remove: jest.Mock;
  volume: number;
}
const mockPlayers: MockPlayer[] = [];

jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn((source: number) => {
    const p = {
      source,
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

// One controllable promise per preload() call.
interface Deferred {
  resolve: () => void;
  reject: (e: unknown) => void;
}
let preloads: Deferred[] = [];

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

const originalOS = Platform.OS;
let holds: SoundHold[] = [];
const acquire = (source: number, volume = 1, lazy = false) => {
  const h = acquireSound(source, volume, lazy);
  holds.push(h);
  return h;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPlayers.length = 0;
  preloads = [];
  holds = [];
  resetAudioSessionForTests();
  Platform.OS = "ios";
  (preload as jest.Mock).mockImplementation(
    () =>
      new Promise<void>((resolve, reject) => {
        preloads.push({ resolve, reject });
      })
  );
});

afterEach(() => {
  holds.forEach((h) => h.release());
  Platform.OS = originalOS;
});

describe("iOS eager acquire preloads off the JS thread (#4069)", () => {
  it("calls preload, not createAudioPlayer, synchronously; creates the player once preload resolves", async () => {
    acquire(7, 0.4);
    expect(preload).toHaveBeenCalledTimes(1);
    expect((preload as jest.Mock).mock.calls[0][0]).toBe(7);
    expect(createAudioPlayer).not.toHaveBeenCalled();

    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(mockPlayers[0]!.source).toBe(7);
    expect(mockPlayers[0]!.volume).toBe(0.4);
    expect(clearPreloadedSource).not.toHaveBeenCalled();
  });

  it("a second hold on the same asset shares the pending entry: one preload, one player", async () => {
    acquire(7);
    acquire(7);
    expect(preload).toHaveBeenCalledTimes(1);
    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(pooledPlayerCountForTests()).toBe(1);
  });

  it("applies a volume set while pending to the player it creates", async () => {
    const h = acquire(7, 1);
    h.setVolume(0.25);
    preloads[0]!.resolve();
    await flush();
    expect(mockPlayers[0]!.volume).toBe(0.25);
  });

  it("stop() while pending is a no-op and creates nothing", () => {
    const h = acquire(7);
    h.stop();
    expect(createAudioPlayer).not.toHaveBeenCalled();
  });

  it("release while pending: no player is created and the preloaded source is cleared", async () => {
    const h = acquire(7);
    h.release();
    expect(pooledPlayerCountForTests()).toBe(0);
    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).not.toHaveBeenCalled();
    expect(clearPreloadedSource).toHaveBeenCalledWith(7);
  });

  it("release then re-acquire while the first preload is pending: the cache is left for the new entry", async () => {
    acquire(7).release();
    acquire(7);
    preloads[0]!.resolve();
    preloads[1]!.resolve();
    await flush();
    expect(clearPreloadedSource).not.toHaveBeenCalled();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  });

  it("play before preload resolves creates the player then (lazy path), skips the seek, and plays", async () => {
    const h = acquire(7, 0.5);
    expect(h.play(0.5)).toBe(true);
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    await flush();
    const p = mockPlayers[0]!;
    expect(p.seekTo).not.toHaveBeenCalled();
    expect(p.play).toHaveBeenCalledTimes(1);

    // The preload resolving later neither creates a second player nor leaves its cache behind.
    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(clearPreloadedSource).toHaveBeenCalledWith(7);
  });

  it("play before ready with an offset still seeks", async () => {
    const h = acquire(7);
    h.play(1, 2);
    await flush();
    expect(mockPlayers[0]!.seekTo).toHaveBeenCalledWith(2);
  });

  it("preload rejection: no unhandled rejection, nothing created until the first play creates it", async () => {
    const h = acquire(7);
    preloads[0]!.reject(new Error("media services reset"));
    await flush();
    expect(createAudioPlayer).not.toHaveBeenCalled();

    expect(h.play(1)).toBe(true);
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);
  });

  it("preload throwing synchronously falls back to creating the player at acquire", () => {
    (preload as jest.Mock).mockImplementation(() => {
      throw new Error("unavailable");
    });
    acquire(7);
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  });

  it("release after the preloaded player was created pauses and removes it", async () => {
    const h = acquire(7);
    preloads[0]!.resolve();
    await flush();
    h.release();
    expect(mockPlayers[0]!.pause).toHaveBeenCalled();
    expect(mockPlayers[0]!.remove).toHaveBeenCalled();
    expect(clearPreloadedSource).not.toHaveBeenCalled();
  });

  it("a lazy acquire (created on first play) is still synchronous and does not preload", () => {
    acquire(7, 1, true);
    expect(preload).not.toHaveBeenCalled();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  });
});

describe.each(["android", "web"] as const)("%s keeps synchronous creation (#4069)", (os) => {
  it("creates the player at acquire and never preloads", () => {
    Platform.OS = os;
    acquire(7);
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(preload).not.toHaveBeenCalled();
  });
});
