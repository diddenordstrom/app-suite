/** Bars in the ink of the tone they lie on, with the one that matters in orange. The numbers are said in words for those who don't see them. */
import type { ReactNode } from "react";
import { cn } from "@homelab/ui";
import { HUES } from "./cover";

/** The one that stands out, when one does. */
const highest = (values: number[]) => { const most = Math.max(...values); return values.filter((v) => v === most).length === 1 ? values.indexOf(most) : -1; };
const top = (values: number[]) => Math.max(1, ...values);

/** Upright, on a shelf. `numbers` off: for shares, where the text says it. */
export function Columns({ values, labels, said, hot = highest(values), height = 88, numbers = true, gap = 5 }: { values: number[]; labels: string[]; said: string; hot?: number; height?: number; numbers?: boolean; gap?: number }) {
  return (
    <div role="img" aria-label={said}>
      <div className="flex items-end border-b-6 border-tone-ink" style={{ gap, height: height + 26 }}>{values.map((v, i) => (
        <span key={i} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
          {numbers && v > 0 && <b className="text-sm leading-none">{v}</b>}
          <span className={cn("block w-full max-w-7.5 rounded-t-[3px]", v ? (i === hot ? "bg-orange" : "bg-tone-ink") : "bg-tone-ink/20")} style={{ height: v ? Math.max(4, (v / top(values)) * height) : 3 }} />
        </span>))}
      </div>
      <div className="flex pt-1.5 text-[0.8125rem] whitespace-nowrap" style={{ gap }}>{labels.map((l, i) => <span key={i} className="flex min-w-0 flex-1 justify-center">{l}</span>)}</div>
    </div>
  );
}

/** Lying down, one for each name. */
export function Rows({ rows, hot }: { rows: { key: string; name: ReactNode; value: number; text: string }[]; hot?: number }) {
  const most = top(rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-2.75">{rows.map((r, i) => (
      <li key={r.key}><div className="flex items-baseline justify-between gap-3 leading-tight"><b lang="sv" className="min-w-0">{r.name}</b><span className="shrink-0">{r.text}</span></div>
        <span aria-hidden className={cn("mt-1 block h-2.5 rounded-r-[3px]", i === hot ? "bg-orange" : "bg-tone-ink")} style={{ width: `${Math.max(2, (r.value / most) * 100)}%` }} /></li>))}
    </ul>
  );
}

/** Books side by side on a shelf, as wide as they are said to be, and those that were put down beside them. */
export function Spines({ widths, down = 0 }: { widths: number[]; down?: number }) {
  const room = down ? 76 : 100;
  const sum = widths.reduce((a, b) => a + b, 0) || 1;
  return (
    <div aria-hidden className="flex items-end border-b-8 border-tone-ink px-1">
      <span className="flex items-end" style={{ width: `${room}%`, gap: widths.length > 20 ? 1 : 3 }}>{widths.map((w, i) => <span key={i} className="block min-w-px rounded-t-[3px]" style={{ flex: `${w / sum} 1 0`, maxWidth: 46, height: 86 - ((i * 17) % 19), background: HUES[(i * 3) % HUES.length] }} />)}</span>
      {down > 0 && <span className="ml-auto flex w-16 flex-col items-start gap-0.5">{Array.from({ length: Math.min(6, down) }, (_, i) => <span key={i} className="block h-2.75 rounded-xs border-2 border-dashed border-tone-ink" style={{ width: 62 - i * 6 }} />)}</span>}
    </div>
  );
}

const dayOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
/** A year from left to right, with each book as long as it was open. Those open at once lie above each other. */
export function Lanes({ year, spans, labels, said }: { year: number; spans: { from: string; to: string }[]; labels: string[]; said: string }) {
  const [start, end] = [dayOf(`${year}-01-01`), dayOf(`${year + 1}-01-01`)];
  const share = (d: number) => ((d - start) / (end - start)) * 100;
  const lanes: number[] = [];
  const placed = spans.map((s) => {
    const [from, to] = [dayOf(s.from), dayOf(s.to)];
    const free = lanes.findIndex((last) => last < from);
    const lane = free < 0 ? lanes.length : free;
    lanes[lane] = to;
    return { lane, from, days: to - from + 1 };
  });
  const longest = placed.reduce((best, p, i) => (p.days > placed[best].days ? i : best), 0);
  return (
    <div role="img" aria-label={said}>
      <div className="relative border-b-6 border-tone-ink" style={{ height: lanes.length * 19 + 9 }}>{placed.map((p, i) => <span key={i} className={cn("absolute h-4 rounded-[3px]", i === longest && placed.length > 1 ? "bg-orange" : "bg-tone-ink")} style={{ left: `${share(p.from)}%`, width: `max(4px, calc(${share(start + p.days)}% - 1px))`, bottom: p.lane * 19 + 3 }} />)}</div>
      <div className="flex pt-1.5 text-[0.8125rem]">{labels.map((l) => <span key={l} className="flex-1">{l}</span>)}</div>
    </div>
  );
}
