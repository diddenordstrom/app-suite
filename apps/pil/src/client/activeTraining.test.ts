import { describe, expect, it } from "vitest";
import { isValidFixedTarget } from "@/shared/training";
import { DEFAULT_TRAINING_SETUP, readActiveTraining, readTrainingSetup, saveActiveTraining, saveTrainingSetup, stepFixed } from "./activeTraining";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe("stepFixed", () => {
  it("skips bogey numbers and stays inside 2-170", () => {
    expect(stepFixed(158, 1)).toBe(160);
    expect(stepFixed(160, -1)).toBe(158);
    expect(stepFixed(2, -1)).toBe(2);
    expect(stepFixed(170, 1)).toBe(170);
    for (let n = 2; n < 170; n = stepFixed(n, 1)) expect(isValidFixedTarget(stepFixed(n, 1))).toBe(true);
  });
});

describe("training storage", () => {
  it("round-trips the active session and ignores junk", () => {
    const store = memory();
    expect(readActiveTraining("ABCDE", store)).toBeNull();
    const s = { id: "1", playerId: "p", mode: "clock" as const, options: { ring: "double" as const }, events: [], startedAt: 5 };
    saveActiveTraining("ABCDE", s, store);
    expect(readActiveTraining("ABCDE", store)).toEqual(s);
    store.setItem("pil.training.active.ABCDE", '{"id":1}');
    expect(readActiveTraining("ABCDE", store)).toBeNull();
  });
  it("falls back to defaults for a broken setup", () => {
    const store = memory();
    expect(readTrainingSetup("ABCDE", store)).toEqual(DEFAULT_TRAINING_SETUP);
    saveTrainingSetup("ABCDE", { ...DEFAULT_TRAINING_SETUP, mode: "checkout", range: "fixed", fixed: 168, darts: 9 }, store);
    expect(readTrainingSetup("ABCDE", store)).toMatchObject({ mode: "checkout", range: "fixed", fixed: DEFAULT_TRAINING_SETUP.fixed, darts: 9 });
  });
});
