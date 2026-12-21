import type { Muscle } from "@/shared/gymmuscles";

/*
 * How the model in this folder is divided (docs/decisions/fartlek-muscle-map.md#the-3d-body): each part is one
 * muscle or one head of it, in the order of the ids baked into parts.webp, and says how its fibres run.
 *
 * Lengths are metres on the model, mirrored in x. A direction is what a fibre does on its way down the body
 * (away from the trunk on a limb): 0 is straight, a positive angle leans away from the frame's zero line towards
 * the outside, a negative one towards the inside.
 */

/** Where a part is measured: across (s) and along (t). `limb` frames go around a limb from their `zero` side. */
export const FRAMES = [
  /** [far end, near end, zero side, radius] */
  { id: "thighFront", limb: [[0.147, 0.5, -0.125], [0.092, 0.88, -0.118], [0, 0, 1], 0.075] },
  { id: "thighBack", limb: [[0.147, 0.5, -0.125], [0.092, 0.88, -0.118], [0, 0, -1], 0.075] },
  { id: "calf", limb: [[0.2, 0.14, -0.134], [0.17, 0.45, -0.146], [0, 0, -1], 0.052] },
  { id: "shin", limb: [[0.2, 0.14, -0.134], [0.17, 0.45, -0.146], [0, 0, 1], 0.052] },
  { id: "shoulder", limb: [[0.35, 1.191, -0.11], [0.2, 1.35, -0.129], [0.7, 0.7, 0], 0.05] },
  { id: "armBack", limb: [[0.35, 1.191, -0.11], [0.2, 1.35, -0.129], [0, 0, -1], 0.045] },
  { id: "armFront", limb: [[0.35, 1.191, -0.11], [0.2, 1.35, -0.129], [0, 0, 1], 0.045] },
  { id: "forearm", limb: [[0.46, 1.09, 0], [0.345, 1.19, -0.115], [0, 0, 1], 0.04] },
  /** Straight across and up. */
  { id: "trunk", limb: null },
  /** Around the trunk from the middle of the front, and up. */
  { id: "around", limb: null },
] as const;
type FrameId = (typeof FRAMES)[number]["id"];

export type Fibres =
  /** Side by side: [angle in degrees, fibres per metre]. */
  | { kind: "flat"; frame: FrameId; angle: number; per: number }
  /** Gathering at a point (the insertion): [s, t], fibres per turn. */
  | { kind: "fan"; frame: FrameId; at: [number, number]; per: number }
  /** Feather-shaped, mirrored in a middle line at s = at[0] + at[1] × t. */
  | { kind: "feather"; frame: FrameId; at: [number, number]; angle: number; per: number };

export const PARTS: { muscle: Muscle | null; fibres: Fibres | null }[] = [
  { muscle: null, fibres: null },
  // Rectus femoris: feathered, down and out from the tendon at its top. The outer head runs down and in; the inner
  // head gathers at the inside of the kneecap, so its lowest fibres lie the flattest.
  { muscle: "quads", fibres: { kind: "feather", frame: "thighFront", at: [0, 0.071], angle: 15, per: 120 } },
  { muscle: "quads", fibres: { kind: "flat", frame: "thighFront", angle: -17, per: 120 } },
  { muscle: "quads", fibres: { kind: "fan", frame: "thighFront", at: [0.035, -0.06], per: 92 } },
  // Biceps femoris towards the outside of the knee, semitendinosus towards the inside.
  { muscle: "hams", fibres: { kind: "flat", frame: "thighBack", angle: 6, per: 115 } },
  { muscle: "hams", fibres: { kind: "flat", frame: "thighBack", angle: -4, per: 115 } },
  // Soleus, then the outer and inner head of gastrocnemius: all down and in towards the Achilles tendon.
  { muscle: "calves", fibres: { kind: "feather", frame: "calf", at: [0.002, 0], angle: -25, per: 130 } },
  { muscle: "calves", fibres: { kind: "feather", frame: "calf", at: [0.002, 0], angle: -17, per: 130 } },
  { muscle: "calves", fibres: { kind: "feather", frame: "calf", at: [0.002, 0], angle: -17, per: 130 } },
  // Outer and long head of triceps, into the flat tendon above the elbow.
  { muscle: "triceps", fibres: { kind: "feather", frame: "armBack", at: [0, 0], angle: -17, per: 128 } },
  { muscle: "triceps", fibres: { kind: "feather", frame: "armBack", at: [0, 0], angle: -17, per: 128 } },
  { muscle: "glutes", fibres: { kind: "flat", frame: "around", angle: -45, per: 95 } },
  { muscle: "abd", fibres: { kind: "fan", frame: "around", at: [0.25, 0.8], per: 120 } },
  { muscle: "add", fibres: { kind: "flat", frame: "thighFront", angle: -14, per: 115 } },
  { muscle: "tib", fibres: { kind: "flat", frame: "shin", angle: -8, per: 128 } },
  { muscle: "abs", fibres: { kind: "flat", frame: "trunk", angle: 0, per: 120 } },
  // External oblique: "hands in your front pockets", down and forward.
  { muscle: "obl", fibres: { kind: "flat", frame: "around", angle: -37, per: 110 } },
  { muscle: "lowback", fibres: { kind: "flat", frame: "trunk", angle: 0, per: 120 } },
  { muscle: "chest", fibres: { kind: "fan", frame: "trunk", at: [0.235, 1.335], per: 136 } },
  // The three parts of the shoulder gather towards one point on the outside of the upper arm.
  { muscle: "fdelt", fibres: { kind: "fan", frame: "shoulder", at: [0, 0.015], per: 95 } },
  { muscle: "sdelt", fibres: { kind: "fan", frame: "shoulder", at: [0, 0.015], per: 95 } },
  { muscle: "rdelt", fibres: { kind: "fan", frame: "shoulder", at: [0, 0.015], per: 95 } },
  { muscle: "biceps", fibres: { kind: "flat", frame: "armFront", angle: 0, per: 128 } },
  { muscle: "fore", fibres: { kind: "flat", frame: "forearm", angle: 6, per: 128 } },
  { muscle: "upback", fibres: { kind: "fan", frame: "trunk", at: [0.25, 1.4], per: 150 } },
  { muscle: "lats", fibres: { kind: "fan", frame: "around", at: [0.277, 1.325], per: 170 } },
];

/** Where the camera stands to see a muscle, in radians from the front (the body's left side is positive). */
export const FACING: Record<Muscle, number> = {
  quads: 0.4, hams: 2.71, glutes: Math.PI, abd: 1.74, add: 0, calves: Math.PI, tib: 0.4, abs: 0, obl: 0.9, lowback: Math.PI,
  chest: 0.3, fdelt: 0.4, sdelt: 1.45, rdelt: 2.7, biceps: 0, triceps: Math.PI, fore: 0, upback: Math.PI, lats: 2.6,
};

/** The layout of body.bin: quantised positions, normals and texture coordinates, then the triangles. */
export const MESH = {
  count: 14517,
  min: [-0.56627, 0, -0.234585], max: [0.56627, 1.7304, 0.234585],
  position: [0, 43551], normal: [87104, 43551], uv: [130656, 29034], index: [188724, 80268],
} as const;
