import { Platform } from "react-native";
import { clearPreloadedSource, createAudioPlayer, preload, type AudioPlayer } from "expo-audio";
import { GAME_AUDIO_PLAYER_OPTIONS, retainAudioSession } from "./audioSession";

// Upper bound on how long one seekTo()→play() chain may hold a player's in-flight guard. A
// native seek whose completion handler never fires (iOS AVPlayer item not ready yet, audio
// session interruption) leaves its promise pending forever; without a bound that one stuck
// chain would mute this sound for the rest of the screen's lifetime. Also the age past which a
// play() queued during an iOS preload is dropped rather than played late (#4069).
export const PENDING_PLAY_TIMEOUT_MS = 1000;

/**
 * Shared one-shot players (#3604): one `AudioPlayer` per distinct asset, however many `useSound`
 * slots play it (card-place-1.ogg is the registry value of several keys). A player is created by
 * the first `acquireSound` of its asset and removed by the last `release`; each player holds
 * exactly one `retainAudioSession()` for its lifetime, so a player that is never created (a lazy
 * sound that is never played) never touches the audio session, and one that is destroyed gives it
 * back. Loop sounds are not pooled (`useLoopSound` mutates `loop`).
 *
 * Eager players on iOS are built off the JS thread (#4069). `createAudioPlayer` is a synchronous
 * native constructor on the JS thread, and the first AVPlayer of a process sets up the media
 * stack: on a slow media service that took up to 21 s, freezing the game screen at mount (its
 * save-game load never resolved). So an eager acquire calls expo-audio's async `preload()`,
 * which builds the AVPlayer on Expo's shared module queue (a background queue) and caches it,
 * and creates the player only once that resolves; the constructor then takes the cached
 * AVPlayer instead of building one. A `play()` while the preload is pending does not create the
 * player (that would block the JS thread again): it is queued, latest call wins, and played when
 * the player is created, unless it is older than PENDING_PLAY_TIMEOUT_MS by then. If the preload
 * fails, the first `play()` creates the player synchronously, as a lazy sound does. Android and
 * web keep synchronous creation: their `preload()` only caches the file's bytes (and on Android
 * keeps them after the player is created), so it would not take player construction off the JS
 * thread and would hold a second copy of the audio in memory.
 */
interface PoolEntry {
  /** Null until created: an iOS eager player whose preload is pending or failed (#4069). */
  player: AudioPlayer | null;
  /** iOS eager entries only: true while `preload()` is pending (#4069). */
  preloading: boolean;
  /** True once `preload()` was called for this entry (iOS eager only): release may clear it. */
  preloadStarted: boolean;
  /**
   * The latest play() made while preloading; played on creation unless stale, at the entry's
   * volume then (a later setVolume wins).
   */
  queuedPlay: { fromSeconds: number; at: number } | null;
  releaseSession: () => void;
  refs: number;
  volume: number;
  removed: boolean;
  /** True until the first play of a newly created player, which is already at position 0. */
  fresh: boolean;
  /** Start time of the in-flight seekTo→play chain; null when idle. See PENDING_PLAY_TIMEOUT_MS. */
  pendingSince: number | null;
}

const pool = new Map<number, PoolEntry>();

function createPlayer(source: number, e: PoolEntry): AudioPlayer {
  // keepAudioSessionActive: a one-shot SFX finishing must not deactivate the iOS audio
  // session under the background music (#2923). See audioSession.ts for the trade-off.
  const player = createAudioPlayer(source, GAME_AUDIO_PLAYER_OPTIONS);
  player.volume = e.volume;
  e.player = player;
  return player;
}

/** Drops expo-audio's cached preloaded AVPlayer for `source`, so nothing retains it. */
function dropPreloaded(source: number): void {
  try {
    Promise.resolve(clearPreloadedSource(source)).catch(() => {});
  } catch {
    // audio cleanup, failure is safe
  }
}

function applyVolume(e: PoolEntry, v: number): void {
  if (e.removed || e.volume === v) return;
  e.volume = v;
  if (e.player) e.player.volume = v;
}

/**
 * Starts `e`'s player, creating it synchronously if it does not exist yet (a lazy first play, or
 * an iOS eager player whose preload failed). False when dropped by the in-flight guard.
 */
function startPlayback(source: number, e: PoolEntry, volume: number, fromSeconds: number): boolean {
  const startedAt = Date.now();
  // Guards against a burst of rapid play() calls (e.g. Star Swarm's 4x lightning fire rate,
  // ~14/s) each spawning their own seekTo()→play() promise chain against the one shared
  // player: unbounded pending native-bridge round trips stutter the RAF game loop. One
  // in-flight chain per player; a call that arrives meanwhile is dropped, not queued.
  if (e.pendingSince !== null && startedAt - e.pendingSince < PENDING_PLAY_TIMEOUT_MS) {
    return false;
  }
  e.pendingSince = startedAt;
  // Only the chain that currently holds the guard may release it.
  const done = () => {
    if (e.pendingSince === startedAt) e.pendingSince = null;
  };
  try {
    let player = e.player;
    if (!player) {
      player = createPlayer(source, e);
      e.fresh = true;
    }
    const p = player;
    applyVolume(e, volume);
    const rewind = e.fresh && !(fromSeconds > 0) ? undefined : p.seekTo(fromSeconds);
    e.fresh = false;
    // Await the seek before playing — on web seekTo is async and calling play() while
    // the element is still seeking causes an AbortError that silently drops the sound.
    Promise.resolve(rewind)
      .then(() => {
        // The last hold may have been released while the seek was pending.
        if (!e.removed) return p.play();
      })
      .catch(() => {})
      .finally(done);
  } catch {
    // expo-audio may throw on web if audio context is suspended; fail silently.
    done();
    return false;
  }
  return true;
}

/**
 * Builds `e`'s player off the JS thread (iOS, #4069; see PoolEntry). On a preload failure the
 * player stays null and the first play() creates it, as for a lazy sound.
 */
function preloadThenCreate(source: number, e: PoolEntry): void {
  let pending: Promise<void>;
  try {
    // 0: let the system pick the forward buffer, as createAudioPlayer does by default.
    pending = Promise.resolve(preload(source, { preferredForwardBufferDuration: 0 }));
  } catch {
    // preload unavailable: create synchronously, as before #4069. If that throws too, the first
    // play() retries the creation.
    try {
      createPlayer(source, e);
    } catch {
      // left null
    }
    return;
  }
  e.preloadStarted = true;
  e.preloading = true;
  pending.then(
    () => {
      e.preloading = false;
      if (e.removed) {
        // Released while pending. Keep the cached AVPlayer only for a newer entry of the same
        // asset that is still waiting for one (its creation will take it).
        const live = pool.get(source);
        if (!live || live.player) dropPreloaded(source);
        return;
      }
      const queued = e.queuedPlay;
      e.queuedPlay = null;
      try {
        createPlayer(source, e);
      } catch {
        // Leave it null: the first play() retries the creation.
        return;
      }
      // New player, already at position 0: its first play skips the seek, as a lazy one does.
      e.fresh = true;
      if (queued && Date.now() - queued.at < PENDING_PLAY_TIMEOUT_MS) {
        startPlayback(source, e, e.volume, queued.fromSeconds);
      }
    },
    () => {
      // Preload failed: the first play() creates the player synchronously. A play queued
      // meanwhile is dropped rather than creating the player here.
      e.preloading = false;
      e.queuedPlay = null;
    }
  );
}

export interface SoundHold {
  /**
   * Starts playback, from `fromSeconds` into the file (default 0); false when dropped by the
   * in-flight guard or the hold is released. True for a play queued during an iOS preload.
   */
  play: (volume: number, fromSeconds?: number) => boolean;
  stop: () => void;
  setVolume: (volume: number) => void;
  /** Idempotent. The last hold of an asset removes its player and releases the audio session. */
  release: () => void;
}

/**
 * Takes a hold on the shared player for `source`, creating it (and retaining the audio session)
 * if no one holds it yet. `lazy` marks a player created on first play rather than at mount: its
 * first play skips the redundant seekTo(0), saving a native round trip on a not-yet-ready item.
 * An eager player on iOS is created asynchronously, after `preload()` resolves (#4069).
 */
export function acquireSound(source: number, volume: number, lazy: boolean): SoundHold {
  let entry = pool.get(source);
  if (!entry) {
    const created: PoolEntry = {
      player: null,
      preloading: false,
      preloadStarted: false,
      queuedPlay: null,
      releaseSession: () => {},
      refs: 0,
      volume,
      removed: false,
      fresh: lazy,
      pendingSince: null,
    };
    const sync = lazy || Platform.OS !== "ios";
    // Created before the session is retained and the entry pooled, as before #4069: a throwing
    // constructor leaves no entry and no retained session behind.
    if (sync) createPlayer(source, created);
    created.releaseSession = retainAudioSession();
    pool.set(source, created);
    if (!sync) preloadThenCreate(source, created);
    entry = created;
  }
  const e = entry;
  e.refs += 1;
  let released = false;

  return {
    setVolume: (v) => applyVolume(e, v),
    play: (volume, fromSeconds = 0) => {
      if (released || e.removed) return false;
      if (e.preloading) {
        // iOS eager player not created yet (#4069): queue the request, latest wins, instead of
        // creating the player synchronously on the JS thread.
        applyVolume(e, volume);
        e.queuedPlay = { fromSeconds, at: Date.now() };
        return true;
      }
      return startPlayback(source, e, volume, fromSeconds);
    },
    stop: () => {
      if (released || e.removed) return;
      e.queuedPlay = null;
      const player = e.player;
      if (!player) return;
      try {
        player.pause();
        Promise.resolve(player.seekTo(0)).catch(() => {});
      } catch {
        // expo-audio may throw on web; nothing useful to do about it.
      }
    },
    release: () => {
      if (released) return;
      released = true;
      e.refs -= 1;
      if (e.refs > 0) return;
      e.removed = true;
      pool.delete(source);
      e.queuedPlay = null;
      const player = e.player;
      if (player) {
        // pause() first: remove() alone does not stop native playback.
        try {
          player.pause();
        } catch {
          // audio cleanup, failure is safe
        }
        player.remove();
      } else if (e.preloadStarted) {
        // iOS preload pending or failed, no player: drop any cached AVPlayer now. A pending
        // preload also sees `removed` and drops what it caches instead of creating a player.
        dropPreloaded(source);
      }
      e.releaseSession();
      e.pendingSince = null;
    },
  };
}

/**
 * Number of live pooled players.
 * @internal Exported for tests only; no production caller (knip --production, #3126).
 */
export function pooledPlayerCountForTests(): number {
  return pool.size;
}
