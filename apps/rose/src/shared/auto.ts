/** The settings that were made by eye for the places on the wall, worked out for any other. */
import type { Grid } from "./heights";
import type { View } from "./places";

const NICE = [2, 5, 10, 15, 20, 25, 30, 40, 50, 70, 100, 150, 200, 250, 300];

export interface Auto { view: View; /** Metres between low and high in the picture. */ relief: number }
/** Under this a place is mostly blotches in Höjd, and Splatter suits it better. */
export const FLAT = 90;

export function autoView(grid: Grid, scale: number): Auto {
  const heights: number[] = [], reach = 24 * scale;
  for (let j = 0; j < grid.ny; j += 3) for (let i = 0; i < grid.nx; i += 3) {
    const x = (grid.west + i * grid.cell) / reach, y = (grid.south + j * grid.cell) / reach;
    // The middle of the picture, where the paint is; the open sea has no say in it.
    if (x * x + y * y < 0.6 && grid.z[j * grid.nx + i] > 0.5) heights.push(grid.z[j * grid.nx + i]);
  }
  heights.sort((a, b) => a - b);
  const at = (share: number) => heights[Math.floor(share * (heights.length - 1))] ?? 0, low = at(0.03), high = at(0.99), relief = high - low;
  // By how much ground there is, but never so low that a plain around a mountain is painted.
  const over = (share: number, part: number) => Math.max(at(share), low + relief * part);
  const first = over(0.42, 0.14), second = Math.max(over(0.7, 0.36), first + relief * 0.08), third = Math.max(over(0.91, 0.6), second + relief * 0.08);
  const step = NICE.reduce((a, b) => (Math.abs(b - relief / 17) < Math.abs(a - relief / 17) ? b : a));
  return { relief, view: { x: 0, y: 0, scale, soft: scale * 0.4, calm: scale * 0.24, levels: [first, second, third], close: Math.max(relief, 20) * 2.1, step } };
}
