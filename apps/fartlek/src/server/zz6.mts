import { runEdge, RACES, RUNNERS } from "./edgecases";
for (const [k, w, f] of [[0, 40, false], [1, 16, true]] as const) {
  const r = await runEdge(RUNNERS.find((x) => x.name === "beginner-0")!, RACES[k], w, f);
  console.log(k, w, r.flags.map((x) => x.text).join(" | "), "peak", r.peakKm);
}
