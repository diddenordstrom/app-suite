import { stressCase } from "./stress";
import { suggestBlock, evaluateBlock } from "./blockplan";
import { withProfile } from "./guards";
for (const n of process.argv.slice(2).map(Number)) {
  const c = stressCase(n);
  const s = withProfile({ level: c.profile }, () => suggestBlock(c.seed));
  const ev = withProfile({ level: c.profile }, () => evaluateBlock(c.seed, s.weeks.map((w) => w.items)));
  console.log(`\n${c.note} | days ${c.seed.runDays} long ${c.seed.longRunDay} kmBefore ${c.seed.kmBefore} tol ${c.seed.tolerance.km} longest ${c.seed.longestKm} rung ${c.seed.rung} lighterFirst ${c.seed.lighterFirst} chosen ${s.chosen}`);
  s.weeks.forEach((w, i) => console.log(`  ${w.weekStart} ${w.role} target ${w.targetKm} cap ${w.cap} | ${w.items.map((it) => `${it.date.slice(8)}:${it.type[0]}${it.km}${it.steps && it.type === "threshold" ? JSON.stringify(it.steps.items.filter((x) => x.kind === "repeat").map((x) => [x.times, (x as {work:{min?:number}}).work.min])) : ""}`).join(" ")} | q ${ev.weeks[i].qualityShare} over ${ev.weeks[i].qualityOver} form ${Math.round(ev.weeks[i].lowPct)}`));
}
