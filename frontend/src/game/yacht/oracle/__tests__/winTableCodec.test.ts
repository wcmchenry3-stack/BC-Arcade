/**
 * Win-chance table codec and late-state enumeration (#4126), on synthetic
 * data: the shipped module is covered by winTable.test.ts.
 */

import { keysWithOpenBoxes, lateStateKeys, openBoxes } from "../lateStates";
import { decodeUint16Stream, encodeUint16Stream } from "../tableCodec";
import {
  WIN_PMF_MAX_OPEN,
  WIN_PMF_SCALE,
  WIN_SD_MAX_OPEN,
  WIN_SD_SCALE,
  decodeWinTables,
  encodeWinTables,
  quantisePmf,
  type WinTableModule,
} from "../winTableCodec";
import { INITIAL_KEY, encodeKey, YACHT_FILLED_50, YACHT_OPEN } from "../stateKey";

describe("lateStates", () => {
  it("counts open boxes, Yacht included", () => {
    expect(openBoxes(INITIAL_KEY)).toBe(13);
    expect(openBoxes(encodeKey(0xfff, YACHT_OPEN, 0))).toBe(1);
    expect(openBoxes(encodeKey(0xfff, YACHT_FILLED_50, 0))).toBe(0);
  });

  it("lists each key once, with exactly that many open boxes (solver counts)", () => {
    // The offline solver's per-level state counts for 1..5 open boxes.
    const expected = [781, 6894, 28102, 69449, 115476];
    expected.forEach((n, i) => {
      const keys = keysWithOpenBoxes(i + 1);
      expect(keys.length).toBe(n);
      expect(new Set(keys).size).toBe(n);
      for (const k of keys.filter((_, j) => j % 97 === 0)) expect(openBoxes(k)).toBe(i + 1);
    });
    expect(lateStateKeys(2)).toEqual([...keysWithOpenBoxes(1), ...keysWithOpenBoxes(2)]);
  });
});

describe("Uint16 stream codec", () => {
  it("round-trips arbitrary values exactly, including big jumps", () => {
    const values = [0, 65535, 0, 1, 2, 40000, 39999, 12, 65535, 65534];
    expect([...decodeUint16Stream(encodeUint16Stream(values), values.length)]).toEqual(values);
  });

  it("rejects non-integers and values out of range", () => {
    expect(() => encodeUint16Stream([1.5])).toThrow(/out of Uint16 range/);
    expect(() => encodeUint16Stream([65536])).toThrow(/out of Uint16 range/);
  });
});

describe("quantisePmf", () => {
  it("stores [lowest points, count, masses] with masses summing to the scale", () => {
    const pmf = [0, 0, 0.25, 0.5, 0, 0.25];
    expect(quantisePmf(pmf)).toEqual([2, 4, 256, 511, 0, 256]);
    const q = quantisePmf(pmf);
    expect(q.slice(2).reduce((a, b) => a + b, 0)).toBe(WIN_PMF_SCALE);
  });

  it("drops a tail too small to register", () => {
    const [lo, count] = quantisePmf([0.6, 0.4 - 1e-7, 1e-7]);
    expect([lo, count]).toEqual([0, 2]);
  });
});

describe("win table codec", () => {
  // Synthetic tables: sd = key mod 50 / 4, pmf = point mass at key mod 7.
  const sdOf = (key: number) => (key % 50) / 4;
  const pmfOf = (key: number) => {
    const p = new Array(1 + (key % 7)).fill(0);
    p[key % 7] = 1;
    return p;
  };
  const unreachable = (key: number) => key % 11 === 0;
  const encoded = encodeWinTables(sdOf, pmfOf, (k) => !unreachable(k));
  const mod: WinTableModule = {
    WIN_SD_COUNT: encoded.sdCount,
    WIN_SD_BASE64: encoded.sdBase64,
    WIN_PMF_REF_COUNT: encoded.refCount,
    WIN_PMF_REFS_BASE64: encoded.refsBase64,
    WIN_PMF_LENGTH: encoded.pmfLength,
    WIN_PMF_BASE64: encoded.pmfBase64,
  };
  const tables = decodeWinTables(mod);

  it("returns every reachable key's sd, to 1/WIN_SD_SCALE", () => {
    const keys = lateStateKeys(WIN_SD_MAX_OPEN);
    expect(encoded.sdCount).toBe(keys.length);
    for (const key of keys.filter((k, i) => i % 101 === 0 && !unreachable(k))) {
      expect(tables.sd(key)).toBeCloseTo(Math.round(sdOf(key) * WIN_SD_SCALE) / WIN_SD_SCALE, 9);
    }
  });

  it("returns every reachable late key's distribution, stored once per distinct shape", () => {
    const keys = lateStateKeys(WIN_PMF_MAX_OPEN);
    for (const key of keys.filter((k) => !unreachable(k))) {
      const pmf = tables.pmf(key)!;
      expect(pmf.lo).toBe(key % 7);
      expect([...pmf.p]).toEqual([1]);
    }
    // Seven distinct point masses, each [lo, 1, scale].
    expect(encoded.pmfLength).toBe(7 * 3);
  });

  it("has nothing past the tables' range", () => {
    expect(tables.sd(INITIAL_KEY)).toBeUndefined();
    const threeOpen = keysWithOpenBoxes(3)[0]!;
    expect(tables.pmf(threeOpen)).toBeUndefined();
    expect(tables.sd(threeOpen)).toBeDefined();
  });

  it("rejects a module built for a different key list", () => {
    expect(() => decodeWinTables({ ...mod, WIN_SD_COUNT: mod.WIN_SD_COUNT - 1 })).toThrow(
      /sd values/
    );
  });
});
