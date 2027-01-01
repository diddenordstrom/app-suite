import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Note } from "@/shared/api";
import { noteTime } from "@/shared/happened";
import { plain } from "@/shared/markdown";
import { newPerson, tagsFor } from "@/shared/people";
import { filterNotes, tagUse } from "@/shared/search";
import { isPerson, tagKey, tagName } from "@/shared/tags";
import { recordingState } from "../components/NoteText";
import { Page } from "../components/Page";
import { Tabs } from "../components/Tabs";
import { dayLabel } from "../format";
import { locale, t } from "../i18n";
import { useStore } from "../store";
import { cn } from "../ui";

const DAY = 86_400_000;
/** How far one scrolls for each note, and how close the lines lie. */
const STEP = 30;
const TIGHT = 7;
/** Notes shown as text at once, at most. */
const OPEN = 5;
/** Where the notes stand from, leaving room for the date before them and the rail after. */
const LEFT = 68;
const RIGHT = 52;
const PAD = 26;
const JUMPS = [["time.week", 7], ["time.month", 30], ["time.quarter", 91], ["time.year", 365]] as const;

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Where the note `d` steps from the middle stands: far apart in the middle, close together away from it. */
function offset(d: number): number {
  const a = Math.abs(d);
  return Math.sign(d) * (a < 1 ? 88 * a : 88 + TIGHT * (a - 1) + 38 * (1 - Math.exp(1.3 - 1.3 * a)));
}
const month = (ts: number) => new Date(ts).toLocaleDateString(locale, { month: "short" }).replace(".", "").slice(0, 3);
const monthKey = (ts: number) => { const d = new Date(ts); return d.getFullYear() * 12 + d.getMonth(); };
/** The note closest to a time; they are the newest first. */
function nearest(notes: readonly Note[], ts: number): number {
  let [lo, hi] = [0, notes.length - 1];
  while (lo < hi) { const mid = (lo + hi) >> 1; if (noteTime(notes[mid]) > ts) lo = mid + 1; else hi = mid; }
  return lo > 0 && Math.abs(noteTime(notes[lo - 1]) - ts) < Math.abs(noteTime(notes[lo]) - ts) ? lo - 1 : lo;
}

/** Kept for when one comes back from a note. */
const last = { tag: "", id: "" };

/** The whole heap as lines of ink, one for each note. Those in the middle open up and can be read. */
export function TimePage() {
  const { notes, people, unsent, loaded } = useStore();
  const [tag, setTag] = useState(last.tag);
  const tags = useMemo(() => tagUse(notes, Date.now(), () => true).slice(0, 14).map((x) => x.tag), [notes]);
  const shown = useMemo(() => {
    const person = tag && isPerson(tag) ? people.find((p) => tagKey(p.tag) === tagKey(tag)) ?? newPerson(tag, 0) : null;
    return filterNotes(notes, "", tag ? (person ? tagsFor(person) : [tagKey(tag)]) : null);
  }, [notes, people, tag]);
  const strip = useRef<((ts: number) => void) | null>(null);
  const pick = (x: string) => { last.tag = x; setTag(x); };
  const chip = "min-h-12 shrink-0 text-[15px] focus-visible:outline-2 focus-visible:outline-ring";
  // The first jump is always there; the others when there is something that old.
  const oldest = shown.length ? noteTime(shown.at(-1)!) : 0;
  return (
    <Page className="h-dvh min-h-0 overflow-hidden pb-[env(safe-area-inset-bottom)]">
      <Tabs />
      <h1 className="sr-only">{t("time.title")}</h1>
      <div role="group" aria-label={t("heap.tags")} className="-mx-6 flex shrink-0 gap-5 overflow-x-auto px-6 [scrollbar-width:none]">
        <button type="button" aria-pressed={!tag} onClick={() => pick("")} className={cn(chip, tag ? "text-muted-foreground" : "font-semibold text-signature")}>{t("heap.all")}</button>
        {(tag && !tags.some((x) => tagKey(x) === tagKey(tag)) ? [tag, ...tags] : tags).map((x) => { const on = !!tag && tagKey(x) === tagKey(tag); return <button key={x} type="button" aria-pressed={on} onClick={() => pick(on ? "" : x)} className={cn(chip, on ? "font-semibold text-signature" : "text-muted-foreground")}>{isPerson(x) ? tagName(x) : x}</button>; })}
      </div>
      {shown.length > 0 ? <Strip key={tag} notes={shown} unsent={unsent} go={strip} /> : loaded && <p className="flex-1 py-8 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("time.empty")}</p>}
      <div role="group" aria-label={t("time.jump")} className="flex shrink-0 justify-between gap-2 border-t border-foreground text-muted-foreground">
        <button type="button" className={chip} onClick={() => strip.current?.(Infinity)}>{t("note.today")}</button>
        {JUMPS.map(([key, days]) => <button key={key} type="button" className={cn(chip, "disabled:opacity-35")} disabled={oldest > Date.now() - (days - 3) * DAY} onClick={() => strip.current?.(Date.now() - days * DAY)}>{t(key)}</button>)}
      </div>
    </Page>
  );
}

function Strip({ notes, unsent, go }: { notes: Note[]; unsent: ReadonlySet<string>; go: { current: ((ts: number) => void) | null } }) {
  const navigate = useNavigate();
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const texts = useRef<(HTMLButtonElement | null)[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  /** The note in the middle; the text around it is drawn by React, where it stands is not. */
  const [mid, setMid] = useState(() => Math.max(0, notes.findIndex((n) => n.id === last.id)));
  const dragging = useRef(false);
  const top = mid - (OPEN >> 1);

  useEffect(() => {
    const el = scroller.current!;
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // Months along the rail, at the first note of each.
  const marks = useMemo(() => {
    const out: { y: number; label: string }[] = [];
    let was = -1;
    notes.forEach((n, i) => {
      const key = monthKey(noteTime(n));
      if (key === was) return;
      was = key;
      const y = PAD + (notes.length > 1 ? i / (notes.length - 1) : 0) * (size.h - 2 * PAD);
      if (y - (out.at(-1)?.y ?? -99) >= 24) out.push({ y, label: month(noteTime(n)) });
    });
    return out;
  }, [notes, size.h]);

  const drawn = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!size.h) return;
    const [el, cv] = [scroller.current!, canvas.current!];
    const { w, h } = size;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = w * ratio;
    cv.height = h * ratio;
    const g = cv.getContext("2d");
    if (!g) return;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    // A canvas takes colours, not names of them.
    const color = (name: string) => { cv.style.color = `var(--${name})`; return getComputedStyle(cv).color; };
    const ink = { text: color("foreground"), dim: color("muted-foreground"), person: color("signature") };
    const font = getComputedStyle(el).fontFamily;
    const center = h * 0.38;
    const reach = Math.ceil((h - 88) / TIGHT) + 3;
    const draw = () => {
      const f = Math.min(notes.length - 1, Math.max(0, el.scrollTop / STEP));
      const at = Math.round(f);
      g.clearRect(0, 0, w, h);
      let was = -1;
      let labelled = -99;
      for (let i = Math.max(0, at - reach); i <= Math.min(notes.length - 1, at + reach); i++) {
        const n = notes[i];
        const y = center + offset(i - f);
        if (y < -4 || y > h + 4) continue;
        const o = ease((Math.abs(i - f) - 1.15) / 0.6);
        g.globalAlpha = o * (1 - Math.min(1, Math.abs(y - center) / (h * 0.6)) * 0.6);
        g.fillStyle = n.tags.some(isPerson) ? ink.person : ink.text;
        g.fillRect(LEFT, y - 1, Math.min(w - LEFT - RIGHT - 8, 22 + Math.sqrt(n.text.length) * 17), 2);
        const key = monthKey(noteTime(n));
        if (key !== was) {
          was = key;
          if (o > 0.5 && y - labelled > 20 && y > 12) { g.globalAlpha = 1; g.fillStyle = ink.dim; g.font = `500 14px ${font}`; g.fillText(month(noteTime(n)), 0, y + 5); labelled = y; }
        }
      }
      g.globalAlpha = 1;
      for (const b of texts.current) {
        if (!b) continue;
        const d = Number(b.dataset.i) - f;
        const o = 1 - ease((Math.abs(d) - 1) / 0.55);
        b.style.visibility = o > 0.03 ? "visible" : "hidden";
        b.style.opacity = String(o);
        b.style.transform = `translateY(${center + offset(d) - 44}px) scale(${1 - 0.12 * Math.min(1, Math.abs(d))})`;
      }
      const y = PAD + (notes.length > 1 ? f / (notes.length - 1) : 0) * (h - 2 * PAD);
      knob.current!.style.transform = `translateY(${y}px)`;
      if (dragging.current) { bubble.current!.style.transform = `translateY(${Math.max(26, Math.min(h - 26, y))}px) translateY(-50%)`; bubble.current!.textContent = dayLabel(noteTime(notes[at])); }
      last.id = notes[at].id;
      setMid(at);
    };
    drawn.current = draw;
    draw();
    let frame = 0;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; draw(); }); };
    el.addEventListener("scroll", soon, { passive: true });
    const theme = matchMedia("(prefers-color-scheme: dark)");
    const again = () => setSize((s) => ({ ...s }));
    theme.addEventListener("change", again);
    return () => { cancelAnimationFrame(frame); el.removeEventListener("scroll", soon); theme.removeEventListener("change", again); };
  }, [notes, size]);
  // Other notes came to the middle: they have to be put in their places.
  useEffect(() => drawn.current(), [mid]);
  // Back from a note: where one was.
  const started = useRef(false);
  useEffect(() => { if (size.h && !started.current) { started.current = true; scroller.current!.scrollTop = mid * STEP; } }, [size.h, mid]);
  useEffect(() => { go.current = (ts) => scroller.current?.scrollTo({ top: nearest(notes, ts) * STEP, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); return () => { go.current = null; }; }, [go, notes]);

  const drag = (clientY: number) => {
    const el = scroller.current!;
    const y = clientY - el.getBoundingClientRect().top;
    el.scrollTop = Math.max(0, Math.min(1, (y - PAD) / (size.h - 2 * PAD))) * (notes.length - 1) * STEP;
    drawn.current();
  };
  const grab = (on: boolean) => { dragging.current = on; scroller.current!.style.scrollSnapType = on ? "none" : ""; bubble.current!.hidden = !on; };
  /** A tap on a line brings it to the middle. */
  const tap = (clientY: number) => {
    const el = scroller.current!;
    const y = clientY - el.getBoundingClientRect().top - size.h * 0.38;
    const f = el.scrollTop / STEP;
    let best = mid;
    for (let i = Math.max(0, mid - 150); i <= Math.min(notes.length - 1, mid + 150); i++) if (Math.abs(offset(i - f) - y) < Math.abs(offset(best - f) - y)) best = i;
    el.scrollTo({ top: best * STEP, behavior: "smooth" });
  };

  return (
    <div className="relative -mr-6 min-h-0 flex-1 select-none [-webkit-touch-callout:none]">
      <div ref={scroller} tabIndex={0} role="region" aria-label={t("time.title")} onClick={(e) => tap(e.clientY)} className="absolute inset-0 snap-y snap-proximity overflow-y-scroll overscroll-contain [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-scrollbar]:hidden">
        <div className="sticky top-0 overflow-hidden" style={{ height: size.h || "100%" }}>
          <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
          {Array.from({ length: OPEN }, (_, k) => {
            const i = top + k;
            const n = notes[i];
            if (!n) return null;
            const words = plain(n.text.slice(0, 400)).replace(/\n+/g, " ");
            return (
              <button key={n.id} ref={(el) => { texts.current[k] = el; }} type="button" data-i={i} onClick={(e) => { e.stopPropagation(); navigate(`/lapp/${n.id}`); }}
                className="absolute inset-x-0 top-0 flex h-22 origin-left items-center text-left will-change-transform focus-visible:outline-2 focus-visible:outline-ring" style={{ visibility: "hidden", paddingRight: RIGHT }}>
                <span className={cn("shrink-0 text-[15px]", i === mid ? "font-semibold" : "text-muted-foreground")} style={{ width: LEFT }}>{dayLabel(noteTime(n))}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn("line-clamp-2 font-display text-xl leading-6.5 wrap-anywhere", !words && "text-muted-foreground italic")}>{words || recordingState(n, unsent.has(n.id)) || t(n.pictures.length ? "note.picture" : "note.noText")}</span>
                  {n.tags.length > 0 && <span className="mt-0.5 line-clamp-1 text-sm font-medium text-signature">{n.tags.join("  ")}</span>}
                </span>
              </button>
            );
          })}
        </div>
        {/* One stop for each note; thousands of them would cost more than stopping between two does. */}
        {notes.length <= 1500 && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0">{notes.map((n) => <i key={n.id} className="block snap-start" style={{ height: STEP }} />)}</div>}
        <div style={{ height: (notes.length - 1) * STEP }} />
      </div>
      <div aria-hidden="true" className="group absolute inset-y-0 right-0 w-12 cursor-ns-resize touch-none"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); grab(true); drag(e.clientY); }} onPointerMove={(e) => { if (dragging.current) drag(e.clientY); }} onPointerUp={() => grab(false)} onPointerCancel={() => grab(false)}>
        {marks.map((m) => <span key={m.y} className="absolute right-3.5 -translate-y-1/2 text-[13px] text-muted-foreground" style={{ top: m.y }}>{m.label}</span>)}
        <div ref={knob} className="absolute top-0 right-1.5 -mt-5.5 h-11 w-[5px] rounded-full bg-signature group-active:w-2.5" />
      </div>
      <div ref={bubble} hidden className="pointer-events-none absolute top-0 right-15 bg-primary px-4 py-2 font-display text-2xl whitespace-nowrap text-primary-foreground" />
    </div>
  );
}
