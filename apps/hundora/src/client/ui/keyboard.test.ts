import { afterEach, expect, it, vi } from "vitest";
import { keyboardGone } from "./keyboard";

const phone = (height: number) => {
  const view = Object.assign(new EventTarget(), { height, scale: 1 });
  vi.stubGlobal("window", { innerHeight: 852, visualViewport: view });
  return view;
};
const settled = async (p: Promise<void>) => { let is = false; void p.then(() => { is = true; }); await Promise.resolve(); await Promise.resolve(); return is; };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("does not wait without a keyboard", async () => {
  phone(852);
  expect(await settled(keyboardGone())).toBe(true);
});

it("waits until the keyboard is all the way down", async () => {
  const view = phone(528);
  const gone = keyboardGone();
  view.height = 700;
  view.dispatchEvent(new Event("resize"));
  expect(await settled(gone)).toBe(false);
  view.height = 852;
  view.dispatchEvent(new Event("resize"));
  expect(await settled(gone)).toBe(true);
});

it("gives up after a moment, so that nobody is stuck", async () => {
  vi.useFakeTimers();
  phone(528);
  const gone = keyboardGone();
  expect(await settled(gone)).toBe(false);
  vi.advanceTimersByTime(600);
  expect(await settled(gone)).toBe(true);
});
