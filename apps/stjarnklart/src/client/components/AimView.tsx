import { useCallback, useEffect, useRef, useState } from "react";
import { altAz, bodies, type Bodies, ground, moonFrom } from "@/shared/ephemeris";
import { type Item, ITEMS, where } from "@/shared/items";
import { bestTonight, type Night } from "@/shared/night";
import type { Place } from "@/shared/places";
import { clamp, D, type Vec } from "@/shared/vec";
import { chime, wakeSound } from "../chime";
import { clock, inside as small, text } from "../format";
import { hintsFor } from "../hints";
import { t } from "../i18n";
import { type AimScene, drawAim, inside } from "../sky/aimdraw";
import { type Aim, type Compass, createCompass, type Turned } from "../sky/compass";
import { isIphone } from "./PhoneRed";

/** It has to be held this long, in seconds: long enough to have looked, short enough for cold hands. */
const HOLD = 6;
/** What the compass was found to be wrong by is good for the evening. */
const EVENING_MS = 8 * 3600_000;
let evening: { fix: number; tuned: boolean; at: number } | null = null;

type Stage = "wait" | "ask" | "flat" | "early" | "tune" | "tuning" | "hunt" | "won";
interface Known { name: string; az: number }
type Permission = { requestPermission?: () => Promise<string> };
/** Straight up is no direction to set a compass by. */
const SET = { low: 5, high: 70 };

/** Finding something by pointing the phone at it. `onFound` lights it; `onClose(true)` goes on to see it in the sky. */
export function AimView({ x, night, place, found, hint, onHint, onFound, onClose }: {
  x: Item; night: Night; place: Place; found: ReadonlySet<string>; hint: number; onHint: () => void; onFound: () => void; onClose: (see: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), compass = useRef<Compass | null>(null), dialog = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>("wait"), [known, setKnown] = useState<Known | null>(null);
  /** Practice: at the time it is best, and nothing is lit. By hand: no sensor, so it is dragged. */
  const [practice, setPractice] = useState(false), [byHand, setByHand] = useState<"denied" | "none" | null>(null);
  const [tuned, setTuned] = useState(false);
  const drag = useRef({ az: 180, alt: 24, from: null as [number, number] | null });
  const best = bestTonight(x, night), name = text(x).name;
  const when = practice ? night.steps[best?.step ?? 20]!.t : null;

  const live = useRef({ stage, practice, byHand, tuned, hint, when, found, held: 0, won: 0, was: false });
  useEffect(() => { Object.assign(live.current, { stage, practice, byHand, tuned, hint, when, found }); });
  const win = useRef(() => {});
  useEffect(() => {
    win.current = () => {
      live.current.won = performance.now(); setStage("won"); chime();
      try { navigator.vibrate?.([40, 60, 120]); } catch { /* not on this phone */ }
      if (practice) return;
      const c = compass.current;
      // A small thing in the ring says a little about how wrong the compass is, too.
      if (c && (x.kind === "planet" || x.kind === "star")) { const now = Date.now(); c.set(altAz(where(x, bodies(now))!, ground(now, place))[1], 0.4); evening = { fix: c.fix(), tuned, at: now }; }
      onFound();
    };
  });

  const begin = useCallback(() => {
    const c = createCompass(place.east);
    if (evening && Date.now() - evening.at < EVENING_MS) { c.start(evening.fix); setTuned(evening.tuned); } else evening = null;
    compass.current = c; setStage("wait");
  }, [place.east]);
  const hand = useCallback((why: "denied" | "none") => { compass.current = null; setByHand(why); setPractice(true); setStage("hunt"); }, []);

  useEffect(() => { dialog.current?.focus(); const ask = (window.DeviceOrientationEvent as Permission | undefined)?.requestPermission; if (ask) setStage("ask"); else begin(); }, [begin]);
  const allow = () => {
    wakeSound();
    // First thing in the tap: an iPhone only asks from one.
    (window.DeviceOrientationEvent as Permission).requestPermission!().then((a) => (a === "granted" ? begin() : hand("denied")), () => hand("denied"));
  };

  /** What is up now that one may know by sight, to set the compass by. */
  const landmarks = useCallback((): Known[] => {
    const now = Date.now(), g = ground(now, place), b = bodies(now), out: Known[] = [];
    const add = (n: string, v: Vec) => { const [alt, az] = altAz(v, g); if (alt > SET.low && alt < SET.high && out.length < 4) out.push({ name: n, az }); };
    add(t("moon"), moonFrom(b, g));
    for (const y of ITEMS) if (y !== x && (y.id === "Polaris" || (found.has(y.id) && (y.kind === "planet" || y.kind === "star")))) add(text(y).name, where(y, b)!);
    return out;
  }, [place, found, x]);
  const ready = useCallback(() => {
    const now = Date.now(), g = ground(now, place), b = bodies(now);
    if (altAz(b.sun, g)[0] > -3 || altAz(where(x, b)!, g)[0] < 3) setStage("early");
    else setStage(evening || !landmarks().length ? "hunt" : "tune");
  }, [place, x, landmarks]);

  // The sensor, and what the first readings say about it.
  useEffect(() => {
    if (byHand || stage === "ask") return;
    const feel = (e: Event) => compass.current?.feel(e as unknown as Turned);
    addEventListener("deviceorientationabsolute", feel); addEventListener("deviceorientation", feel);
    return () => { removeEventListener("deviceorientationabsolute", feel); removeEventListener("deviceorientation", feel); };
  }, [byHand, stage]);
  useEffect(() => {
    if (stage !== "wait" && stage !== "flat") return;
    const since = performance.now();
    const h = setInterval(() => {
      const c = compass.current;
      if (c?.knows()) ready();
      else if (stage === "wait" && c?.aim()) setStage("flat");
      else if (stage === "wait" && performance.now() - since > 1600) hand("none");
    }, 100);
    return () => clearInterval(h);
  }, [stage, ready, hand]);

  // The screen must not go out while one looks at the sky and not at it.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, on = true;
    const hold = () => { if (!document.hidden) navigator.wakeLock?.request("screen").then((l) => { if (on) lock = l; else void l.release(); }, () => {}); };
    hold(); document.addEventListener("visibilitychange", hold);
    return () => { on = false; document.removeEventListener("visibilitychange", hold); void lock?.release().catch(() => {}); };
  }, []);

  useEffect(() => {
    const el = canvas.current!, x2 = el.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, frame = 0, was = performance.now(), sky: { t: number; b: Bodies } | null = null;
    const fit = new ResizeObserver(() => { const r = el.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; el.width = W * k; el.height = H * k; x2.setTransform(k, 0, 0, k, 0, 0); x2.fillRect(0, 0, W, H); });
    fit.observe(el);
    const turn = (now: number) => {
      frame = requestAnimationFrame(turn);
      const dt = Math.min(0.1, (now - was) / 1000), s = live.current; was = now;
      if (s.stage !== "hunt" && s.stage !== "tuning" && s.stage !== "won") { x2.fillStyle = "#000"; x2.fillRect(0, 0, W, H); return; }
      const at = s.when ?? Date.now(), a = drag.current, c = Math.cos(a.alt * D), z = a.az * D;
      const aim: Aim | null = s.byHand ? { forward: [c * Math.sin(z), c * Math.cos(z), Math.sin(a.alt * D)], up: [-Math.sin(a.alt * D) * Math.sin(z), -Math.sin(a.alt * D) * Math.cos(z), c] } : (compass.current?.aim() ?? null);
      if (!aim || !W) return;
      if (!sky || Math.abs(sky.t - at) > 20_000) sky = { t: at, b: bodies(at) };
      const scene: AimScene = { item: x, aim, ground: ground(at, place), bodies: sky.b, found: s.found, hint: s.hint, tuned: s.tuned || !!s.byHand, held: s.held / HOLD, stage: s.stage, since: now - s.won, still };
      if (s.stage === "hunt") {
        const is = inside(scene);
        if (is && !s.was) try { navigator.vibrate?.(20); } catch { /* not on this phone */ }
        s.was = is; s.held = clamp(s.held + (is ? dt : -dt * 1.5), 0, HOLD); scene.held = s.held / HOLD;
        if (s.held >= HOLD) { s.stage = "won"; win.current(); }
      }
      drawAim(x2, W, H, scene);
    };
    frame = requestAnimationFrame(turn);
    return () => { cancelAnimationFrame(frame); fit.disconnect(); };
  }, [x, place]);

  const point = (e: React.PointerEvent) => {
    const a = drag.current;
    if (!a.from || !byHand) return;
    a.az -= (e.clientX - a.from[0]) * 0.09; a.alt = clamp(a.alt + (e.clientY - a.from[1]) * 0.09, -5, 86); a.from = [e.clientX, e.clientY];
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose(false);
    const step = ({ ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, 3], ArrowDown: [0, -3] } as Record<string, [number, number]>)[e.key];
    if (step && byHand) { e.preventDefault(); drag.current.az += step[0]; drag.current.alt = clamp(drag.current.alt + step[1], -5, 86); }
  };

  /** Where it stands at the moment that counts, which is not where it stands when it is best. */
  const now = (() => { const at = when ?? Date.now(); const [alt, az] = altAz(where(x, bodies(at))!, ground(at, place)); return { alt, az }; })();
  const said = stage === "hunt" && hint > 0 ? (hint > 2 && x.kind === "planet" ? t("aim.arrow") : hintsFor(x, now)[hint - 1]!) : stage === "ask" && isIphone() ? t("aim.tip") : stage === "early" ? t("aim.practiceText") : null;
  const tune = (k: Known) => { setKnown(k); setStage("tuning"); };
  const set = () => { const c = compass.current; if (c && known) { c.set(known.az); evening = { fix: c.fix(), tuned: true, at: Date.now() }; setTuned(true); } setStage("hunt"); };
  const skipTune = () => { evening = { fix: compass.current?.fix() ?? 0, tuned: false, at: Date.now() }; setStage("hunt"); };
  const [title, lead] = {
    wait: [t("aim.wait"), t("aim.waitText")], ask: [t("aim.ask"), t("aim.askText")], flat: [t("aim.flat"), t("aim.flatText")],
    early: [now.alt < 3 ? t("aim.down", { name }) : t("aim.light"), best ? t("aim.cloudy", { at: clock(night.steps[best.step]!.t) }) : t("aim.notTonight")],
    tune: [t("aim.tune"), t("aim.tuneText")], tuning: [t("aim.tuning", { name: small(known?.name ?? "") }), t("aim.tuningText")],
    hunt: [t("aim.find", { name }), byHand ? t(`aim.${byHand}`) : t(practice ? "aim.findPractice" : "aim.findText")],
    won: practice ? [t("aim.there", { name }), t("aim.thereText")] : [t("item.lit", { name }), text(x).what],
  }[stage] as [string, string];

  const button = "min-h-12 rounded-full border border-[#8a2214] bg-[#160300] px-5 font-semibold text-[#ff6a55] focus-visible:outline-2 focus-visible:outline-[#ff4a35]";
  const strong = "min-h-12 rounded-full bg-[#8f1c10] px-5 font-semibold text-[#ffb0a4] focus-visible:outline-2 focus-visible:outline-[#ff4a35]";
  return (
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={keys}
      className="fixed inset-0 z-50 flex touch-none flex-col justify-between bg-black px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[#ff4a35] outline-none select-none">
      <canvas ref={canvas} className="absolute inset-0 size-full" onPointerDown={(e) => { drag.current.from = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={point} onPointerUp={() => { drag.current.from = null; }} onPointerCancel={() => { drag.current.from = null; }} />
      <div className="pointer-events-none relative" aria-live="polite"><h1 className="text-3xl">{title}</h1><p className="mt-1.5 max-w-md text-[#e03f2c]">{lead}</p></div>
      <div className="pointer-events-none relative">
        {said && <p className="mb-3 max-w-md text-[#e03f2c]" aria-live="polite">{said}</p>}
        <div className="flex flex-wrap gap-2.5 *:pointer-events-auto">
          {stage === "ask" && <button type="button" className={strong} onClick={allow}>{t("aim.askYes")}</button>}
          {stage === "flat" && <button type="button" className={button} onClick={ready}>{t("aim.skip")}</button>}
          {stage === "early" && <button type="button" className={strong} onClick={() => { setPractice(true); setStage("hunt"); }}>{t("aim.practice")}</button>}
          {stage === "tune" && <>{landmarks().map((k) => <button key={k.name} type="button" className={button} onClick={() => tune(k)}>{k.name}</button>)}<button type="button" className={button} onClick={skipTune}>{t("aim.skip")}</button></>}
          {stage === "tuning" && <button type="button" className={strong} onClick={set}>{t("aim.tuned")}</button>}
          {stage === "hunt" && hint < 3 && <button type="button" className={button} onClick={onHint}>{t(hint ? "item.more" : "aim.hint")}</button>}
          {stage === "won" ? <button type="button" className={strong} onClick={() => onClose(!practice)}>{t(practice ? "aim.done" : "aim.see")}</button> : <button type="button" className={button} onClick={() => onClose(false)}>{t("aim.close")}</button>}
        </div>
      </div>
    </div>
  );
}
