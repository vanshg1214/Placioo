/**
 * Decides when AR may place a product, from what the phone sees each frame.
 * Pure (no camera, no 3D), so every rule can be tested.
 *
 * A product is only allowed onto a surface that is:
 *  - level (walls and slopes are refused),
 *  - the floor, not a table: near the lowest level surface seen so far, and
 *    clearly below the phone,
 *  - properly tracked: seen from different positions, with a height that has
 *    stopped changing. Placing earlier is what makes products slide afterwards.
 */

export interface SurfaceSample {
  /** Milliseconds; only differences matter. */
  time: number;
  /** Where the centre of the screen meets a surface, or null when nothing is found there. */
  hit: { y: number; /** How upright the surface's normal is: 1 = level, 0 = wall. */ up: number } | null;
  /** Where the phone is, in metres. */
  phone: readonly [number, number, number];
}

export type FloorState =
  | "searching" // no surface yet
  | "wall" // pointing at something that isn't level
  | "not-floor" // level, but too high: a table, bed or shelf
  | "settling" // the floor, but not tracked well enough yet
  | "ready";

export const FLOOR_RULES = {
  /** cos of about 10°: tracking noise tilts a real floor by a few degrees at most. */
  minUp: 0.985,
  /** A phone is held at least this far above the floor, even by someone sitting down. */
  minPhoneHeight: 0.7,
  /** Surfaces this far above the lowest one are furniture; less is noise or a rug. */
  levelTolerance: 0.12,
  /** How long the height must hold still, and by how much it may vary. */
  settleMs: 900,
  heightSpread: 0.02,
  minSamples: 10,
  /** How far apart the phone's viewpoints must be before depth can be trusted. */
  minTravel: 0.12,
  /** A gap in sight of the floor longer than this starts the wait again. */
  maxGapMs: 600,
} as const;

export class FloorFinder {
  private lowest = Infinity;
  private window: Array<{ time: number; y: number }> = [];
  private min: [number, number, number] | null = null;
  private max: [number, number, number] | null = null;

  /** Feed one frame; returns whether the product may be placed right now. */
  update({ time, hit, phone }: SurfaceSample): FloorState {
    this.min = this.min ? [Math.min(this.min[0], phone[0]), Math.min(this.min[1], phone[1]), Math.min(this.min[2], phone[2])] : [...phone];
    this.max = this.max ? [Math.max(this.max[0], phone[0]), Math.max(this.max[1], phone[1]), Math.max(this.max[2], phone[2])] : [...phone];

    if (!hit) return this.lost(time, "searching");
    if (hit.up < FLOOR_RULES.minUp) return this.lost(time, "wall");
    if (phone[1] - hit.y < FLOOR_RULES.minPhoneHeight || hit.y > this.lowest + FLOOR_RULES.levelTolerance) {
      this.window = [];
      return "not-floor";
    }
    // A clearly lower surface means what was measured before wasn't the floor.
    if (hit.y < this.lowest - FLOOR_RULES.levelTolerance) this.window = [];
    this.lowest = Math.min(this.lowest, hit.y);

    const last = this.window.at(-1);
    if (last && time - last.time > FLOOR_RULES.maxGapMs) this.window = [];
    this.window.push({ time, y: hit.y });

    // Keep just enough history to span the settling time.
    // Keep the last settleMs of readings, but never fewer than minSamples: a slow phone (8 frames a second) would
    // otherwise never hold enough of them to lock on.
    while (this.window.length > FLOOR_RULES.minSamples && time - this.window[1].time >= FLOOR_RULES.settleMs) this.window.shift();
    const heights = this.window.map((sample) => sample.y);
    const steady =
      time - this.window[0].time >= FLOOR_RULES.settleMs &&
      this.window.length >= FLOOR_RULES.minSamples &&
      Math.max(...heights) - Math.min(...heights) <= FLOOR_RULES.heightSpread;

    return steady && this.travel() >= FLOOR_RULES.minTravel ? "ready" : "settling";
  }

  /** Start over, e.g. after the phone lost track of the room. */
  reset(): void {
    this.lowest = Infinity;
    this.window = [];
    this.min = null;
    this.max = null;
  }

  private lost(time: number, state: FloorState): FloorState {
    const last = this.window.at(-1);
    if (last && time - last.time > FLOOR_RULES.maxGapMs) this.window = [];
    return state;
  }

  private travel(): number {
    if (!this.min || !this.max) return 0;
    return Math.hypot(this.max[0] - this.min[0], this.max[1] - this.min[1], this.max[2] - this.min[2]);
  }
}

/** What to tell the visitor in each state. */
export const FLOOR_HINTS: Record<FloorState, string> = {
  searching: "Point your phone at the floor and move it slowly from side to side",
  wall: "That isn't flat. Point your phone down at the floor",
  "not-floor": "That looks like furniture. Point your phone at the floor",
  settling: "Floor found. Keep moving slowly while it locks on",
  ready: "Ready. Tap “Place here”",
};
