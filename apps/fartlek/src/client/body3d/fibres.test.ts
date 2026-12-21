import { describe, expect, it } from "vitest";
import { MUSCLES } from "@/shared/gymmuscles";
import { FRAMES, PARTS } from "./fibres";

describe("the 3D body's parts", () => {
  it("covers every muscle the counting knows, so none is left uncoloured", () => {
    expect(new Set(PARTS.flatMap((p) => p.muscle ?? []))).toEqual(new Set(MUSCLES));
  });
  it("keeps the ids baked into parts.webp, and the limb frames first as the shader expects", () => {
    expect(PARTS).toHaveLength(26);
    expect(PARTS[0]).toEqual({ muscle: null, fibres: null });
    expect(FRAMES.map((f) => !!f.limb)).toEqual([...Array(8).fill(true), false, false]);
  });
});
