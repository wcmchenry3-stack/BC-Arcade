// #4069: on iOS an eager pooled player is built off the JS thread. acquireSound calls expo-audio's
// async preload() and only creates the player once it resolves; createAudioPlayer is never called
// synchronously at mount, nor by a play() while the preload is pending.
import { clearPreloadedSource, createAudioPlayer, preload } from "expo-audio";
import { Platform } from "react-native";
import {
  acquireSound,
  PENDING_PLAY_TIMEOUT_MS,
  pooledPlayerCountForTests,
  type SoundHold,
} from "../soundPool";
import * as audioSession from "../audioSession";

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
  jest.useFakeTimers();
  mockPlayers.length = 0;
  preloads = [];
  holds = [];
  audioSession.resetAudioSessionForTests();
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
  jest.useRealTimers();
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
    expect(mockPlayers[0]!.play).not.toHaveBeenCalled();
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

  it("the first play after the preloaded player is created skips the seek (already at 0)", async () => {
    const h = acquire(7);
    preloads[0]!.resolve();
    await flush();
    expect(h.play(1)).toBe(true);
    await flush();
    expect(mockPlayers[0]!.seekTo).not.toHaveBeenCalled();
    expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);
  });
});

describe("play() while the iOS preload is pending (#4069)", () => {
  it("does not create the player; the queued play runs once the preload resolves", async () => {
    const h = acquire(7, 1);
    expect(h.play(0.5)).toBe(true);
    expect(createAudioPlayer).not.toHaveBeenCalled();

    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    const p = mockPlayers[0]!;
    expect(p.volume).toBe(0.5);
    expect(p.seekTo).not.toHaveBeenCalled();
    expect(p.play).toHaveBeenCalledTimes(1);
  });

  it("a setVolume after the queued play wins over the play's volume", async () => {
    const h = acquire(7, 1);
    h.play(0.5);
    h.setVolume(0.8);
    preloads[0]!.resolve();
    await flush();
    const p = mockPlayers[0]!;
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(p.volume).toBe(0.8);
  });

  it("latest request wins: one play, with the last volume and offset", async () => {
    const h = acquire(7, 1);
    h.play(0.3);
    h.play(0.6, 2);
    preloads[0]!.resolve();
    await flush();
    const p = mockPlayers[0]!;
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(p.seekTo).toHaveBeenCalledTimes(1);
    expect(p.seekTo).toHaveBeenCalledWith(2);
    expect(p.volume).toBe(0.6);
  });

  it("drops a queued play older than PENDING_PLAY_TIMEOUT_MS when the player is created", async () => {
    const h = acquire(7);
    h.play(1);
    jest.advanceTimersByTime(PENDING_PLAY_TIMEOUT_MS);
    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(mockPlayers[0]!.play).not.toHaveBeenCalled();
  });

  it("plays a queued request just inside PENDING_PLAY_TIMEOUT_MS", async () => {
    const h = acquire(7);
    h.play(1);
    jest.advanceTimersByTime(PENDING_PLAY_TIMEOUT_MS - 1);
    preloads[0]!.resolve();
    await flush();
    expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);
  });

  it("stop() clears the queued play", async () => {
    const h = acquire(7);
    h.play(1);
    h.stop();
    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(mockPlayers[0]!.play).not.toHaveBeenCalled();
    expect(mockPlayers[0]!.pause).not.toHaveBeenCalled();
  });

  it("release clears the queued play: nothing is created or played", async () => {
    const h = acquire(7);
    h.play(1);
    h.release();
    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).not.toHaveBeenCalled();
  });

  it("a play queued by one hold is cleared by the last release, not by another hold's release", async () => {
    const a = acquire(7);
    acquire(7);
    a.play(1);
    a.release();
    preloads[0]!.resolve();
    await flush();
    expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);
  });
});

describe("release while the iOS preload is pending (#4069)", () => {
  it("creates no player and clears the preloaded source", async () => {
    const h = acquire(7);
    h.release();
    expect(pooledPlayerCountForTests()).toBe(0);
    expect(clearPreloadedSource).toHaveBeenCalledWith(7);
    preloads[0]!.resolve();
    await flush();
    expect(createAudioPlayer).not.toHaveBeenCalled();
    // and again once the preload has cached its AVPlayer
    expect(clearPreloadedSource).toHaveBeenCalledTimes(2);
  });

  it("retains the audio session once and releases it exactly once", async () => {
    const releaseFn = jest.fn();
    const retain = jest.spyOn(audioSession, "retainAudioSession").mockReturnValue(releaseFn);
    try {
      const h = acquire(7);
      h.release();
      h.release();
      preloads[0]!.resolve();
      await flush();
      expect(retain).toHaveBeenCalledTimes(1);
      expect(releaseFn).toHaveBeenCalledTimes(1);
    } finally {
      retain.mockRestore();
    }
  });

  it("re-acquired eagerly before the first preload resolves: the new entry keeps the cache", async () => {
    acquire(7).release();
    expect(clearPreloadedSource).toHaveBeenCalledTimes(1);
    acquire(7);
    preloads[0]!.resolve();
    await flush();
    // The first preload's resolution does not clear the cache the pending new entry will take.
    expect(clearPreloadedSource).toHaveBeenCalledTimes(1);
    preloads[1]!.resolve();
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  });

  it("re-acquired lazily before the first preload resolves: the orphaned cache is cleared", async () => {
    acquire(7).release();
    (clearPreloadedSource as jest.Mock).mockClear();
    acquire(7, 1, true); // creates its player synchronously
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    preloads[0]!.resolve();
    await flush();
    expect(clearPreloadedSource).toHaveBeenCalledWith(7);
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  });

  it("a re-acquire whose preload failed and that never plays clears the cache on release", async () => {
    acquire(7).release();
    const b = acquire(7);
    preloads[1]!.reject(new Error("media services reset"));
    await flush();
    (clearPreloadedSource as jest.Mock).mockClear();
    b.release();
    expect(clearPreloadedSource).toHaveBeenCalledWith(7);
    expect(createAudioPlayer).not.toHaveBeenCalled();
  });
});

describe("preload failure (#4069)", () => {
  it("rejection: no unhandled rejection, nothing created until a play creates it synchronously", async () => {
    const h = acquire(7);
    preloads[0]!.reject(new Error("media services reset"));
    await flush();
    expect(createAudioPlayer).not.toHaveBeenCalled();

    expect(h.play(1)).toBe(true);
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    await flush();
    expect(mockPlayers[0]!.seekTo).not.toHaveBeenCalled();
    expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);
  });

  it("a play queued before the rejection is dropped; the next play creates the player", async () => {
    const h = acquire(7);
    h.play(1);
    preloads[0]!.reject(new Error("x"));
    await flush();
    expect(createAudioPlayer).not.toHaveBeenCalled();
    h.play(1);
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  });

  it("preload throwing synchronously falls back to creating the player at acquire", () => {
    (preload as jest.Mock).mockImplementation(() => {
      throw new Error("unavailable");
    });
    acquire(7);
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  });
});

describe("other paths", () => {
  it("release after the preloaded player was created pauses and removes it, no cache clear", async () => {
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

  it("preload unavailable and createAudioPlayer throwing: no throw at acquire, the first play retries", async () => {
    (preload as jest.Mock).mockImplementation(() => {
      throw new Error("unavailable");
    });
    (createAudioPlayer as jest.Mock).mockImplementationOnce(() => {
      throw new Error("boom");
    });
    const h = acquire(7);
    expect(h.play(1)).toBe(true);
    await flush();
    expect(createAudioPlayer).toHaveBeenCalledTimes(2);
    expect(mockPlayers[0]!.play).toHaveBeenCalledTimes(1);
    h.release();
    expect(clearPreloadedSource).not.toHaveBeenCalled();
  });
});

describe.each(["ios", "android", "web"] as const)("%s: no preload, no cache clear", (os) => {
  it("a lazy sound acquired and released without playing never clears a preload", () => {
    Platform.OS = os;
    acquire(7, 1, true).release();
    expect(preload).not.toHaveBeenCalled();
    expect(clearPreloadedSource).not.toHaveBeenCalled();
  });
});

describe.each(["android", "web"] as const)("%s keeps synchronous creation (#4069)", (os) => {
  it("a throwing createAudioPlayer leaves no pooled entry and no retained session", () => {
    Platform.OS = os;
    const retain = jest.spyOn(audioSession, "retainAudioSession");
    (createAudioPlayer as jest.Mock).mockImplementationOnce(() => {
      throw new Error("boom");
    });
    try {
      expect(() => acquireSound(7, 1, false)).toThrow("boom");
      expect(pooledPlayerCountForTests()).toBe(0);
      expect(retain).not.toHaveBeenCalled();
    } finally {
      retain.mockRestore();
    }
  });

  it("creates the player at acquire, never preloads, never clears a preload", () => {
    Platform.OS = os;
    acquire(7).release();
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(preload).not.toHaveBeenCalled();
    expect(clearPreloadedSource).not.toHaveBeenCalled();
  });
});
