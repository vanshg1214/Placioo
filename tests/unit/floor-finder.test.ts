import { describe, expect, it } from "vitest";

import { FloorFinder, type FloorState, type SurfaceSample } from "@/lib/ar/floor-finder";

/** Plays `frames` frames at 30 fps, sweeping the phone sideways, and returns the last state. */
function play(
  finder: FloorFinder,
  frames: number,
  { from = 0, y = 0, up = 1, height = 1.4, sweep = 0.01, noise = 0.002, hit = true }: Partial<Record<"from" | "y" | "up" | "height" | "sweep" | "noise", number>> & { hit?: boolean } = {},
): FloorState {
  let state: FloorState = "searching";
  for (let i = 0; i < frames; i += 1) {
    const n = from + i;
    const sample: SurfaceSample = { time: n * 33, hit: hit ? { y: y + (n % 2 ? noise : -noise), up } : null, phone: [n * sweep, height, 0] };
    state = finder.update(sample);
  }
  return state;
}

describe("finding the floor before placing a product", () => {
  it("waits until the floor has been steady for a while, then allows placing", () => {
    const finder = new FloorFinder();
    expect(play(finder, 10)).toBe("settling");
    expect(play(finder, 30, { from: 10 })).toBe("ready");
  });

  it("still locks on when a slow phone manages only 8 frames a second", () => {
    const finder = new FloorFinder();
    let state: FloorState = "searching";
    for (let n = 0; n < 24; n += 1) state = finder.update({ time: n * 125, hit: { y: n % 2 ? 0.002 : -0.002, up: 1 }, phone: [n * 0.03, 1.4, 0] });
    expect(state).toBe("ready");
  });

  it("isn't ready while the phone hasn't moved, because depth can't be trusted yet", () => {
    expect(play(new FloorFinder(), 200, { sweep: 0 })).toBe("settling");
  });

  it("isn't ready while the measured height still jumps around", () => {
    expect(play(new FloorFinder(), 200, { noise: 0.03 })).toBe("settling");
  });

  it("refuses walls, slopes and empty space", () => {
    expect(play(new FloorFinder(), 100, { up: 0 })).toBe("wall");
    expect(play(new FloorFinder(), 100, { up: 0.94 })).toBe("wall"); // about 20 degrees
    expect(play(new FloorFinder(), 100, { hit: false })).toBe("searching");
  });

  it("refuses a table, seen before or after the floor", () => {
    expect(play(new FloorFinder(), 100, { y: 0.75, height: 1.4 })).toBe("not-floor"); // too close under the phone

    const finder = new FloorFinder();
    expect(play(finder, 60, { y: 0 })).toBe("ready");
    expect(play(finder, 60, { from: 60, y: 0.45 })).toBe("not-floor"); // a coffee table
    expect(play(finder, 10, { from: 120, y: 0 })).toBe("settling"); // back on the floor: settle again
    expect(play(finder, 40, { from: 130, y: 0 })).toBe("ready");
  });

  it("starts again when a lower surface shows up, since that is the real floor", () => {
    const finder = new FloorFinder();
    expect(play(finder, 60, { y: 0.4 })).toBe("ready"); // a low bench, the only thing seen so far
    expect(play(finder, 5, { from: 60, y: 0 })).toBe("settling");
    expect(play(finder, 40, { from: 65, y: 0 })).toBe("ready");
    expect(play(finder, 40, { from: 105, y: 0.4 })).toBe("not-floor");
  });

  it("forgives a flicker but not a real gap, and forgets everything on reset", () => {
    const finder = new FloorFinder();
    play(finder, 60);
    play(finder, 3, { from: 60, hit: false });
    expect(play(finder, 1, { from: 63 })).toBe("ready");
    play(finder, 30, { from: 64, hit: false });
    expect(play(finder, 1, { from: 94 })).toBe("settling");
    finder.reset();
    expect(play(finder, 10, { from: 95 })).toBe("settling");
  });
});
