import { useEffect, useMemo, useRef, useState } from "react";
import { altAz } from "@/shared/ephemeris";
import { type Item, ITEMS, itemOf, way, where } from "@/shared/items";
import { faintest } from "@/shared/light";
import { bestTonight, createNight, local, type Night, nightOf } from "@/shared/night";
import { opens } from "@/shared/spots";
import { DEFAULT_PLACE, hereId, placeOf } from "@/shared/places";
import { rareTonight, sunEclipse } from "@/shared/rare";
import { passes } from "@/shared/station";
import { clamp, dot, norm, sum, turnTo, type Vec } from "@/shared/vec";
import { loginHref } from "./api";
import { AimView } from "./components/AimView";
import { type Goal, SkyPane } from "./components/SkyPane";
import { SkyCard } from "./components/SkyCard";
import type { Star } from "./sky/stars";
import { RedChip } from "./components/RedChip";
import { TabBar } from "./components/TabBar";
import { wakeSound } from "./chime";
import { t } from "./i18n";
import { go, type Tab, useWhere } from "./nav";
import { Ahead, Events } from "./pages/Events";
import { yearOf } from "@/shared/events";
import { Collection } from "./pages/Collection";
import { ItemPage } from "./pages/ItemPage";
import { Spots } from "./pages/Spots";
import { Settings } from "./pages/Settings";
import { Tonight } from "./pages/Tonight";
import { isRed, setRed } from "./red";
import { saveFind, start, useAurora, useClouds, useLight, useSeat, useSpotNights, useStation, useStore } from "./store";
import { buttonClass, Logo, Spinner } from "./ui";

/** Told this many days ahead, so there is time to buy glasses. */
const SUN_DAYS = 14;

/** Now if it is dark, else nine in the evening. */
function stepNow(night: Night): number {
  const i = Math.round((Date.now() - night.steps[0]!.t) / 900_000);
  return night.steps[i] && night.steps[i].sun < -8 ? i : 20;
}
/** Turned so that a thing and the way to it are both in sight. */
function goalFor(x: Item, night: Night, step: number): Goal | null {
  const s = night.steps[step]!, v = where(x, s.bodies);
  if (!v) return null;
  const [alt, az] = altAz(v, s.ground), all = [v, ...way(x)], [mAlt, mAz] = altAz(norm(sum(...all.map((u): [Vec, number] => [u, 1]))), s.ground);
  if (alt < 0) return null;
  const far = all.some((u) => dot(u, v) < 0.75), k = far ? 0.4 : 1;
  return { az: (az + turnTo(az, mAz) * k + 360) % 360, alt: clamp(alt + (mAlt - alt) * k - 5, 16, 66) };
}

/** The date the night began, and a new one when it has turned. */
function useTonight(): string {
  const [date, setDate] = useState(() => nightOf(Date.now()));
  useEffect(() => { const look = () => setDate(nightOf(Date.now())), h = setInterval(look, 60_000); document.addEventListener("visibilitychange", look); return () => { clearInterval(h); document.removeEventListener("visibilitychange", look); }; }, []);
  return date;
}

export function App() {
  const { user } = useStore();
  useEffect(() => start(), []);
  if (user === undefined) return <div className="grid h-full place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  if (!user) return (
    <main className="mx-auto flex h-full max-w-md flex-col justify-center gap-6 px-6">
      <Logo className="size-20" />
      <h1 className="text-5xl">Stjärnklart</h1>
      <p className="text-lg text-muted-foreground">{t("signin.lead")}</p>
      <a href={loginHref()} className={buttonClass("primary", "lg")}>{t("signin.button")}</a>
    </main>
  );
  return <Inside />;
}

function Inside() {
  const { finds, prefs, spots, offline } = useStore(), { tab, item } = useWhere(), date = useTonight();
  const [seat, sit] = useSeat(spots, date), home = placeOf(prefs.place) ?? placeOf(DEFAULT_PLACE)!;
  // Out at a place of one's own: the sky, the clouds and the light are reckoned from there.
  const place = (seat && placeOf(hereId(seat.lat, seat.lon))) ?? home;
  const { clouds, loading } = useClouds(place.id, true);
  const night = useMemo(() => createNight(date, place, clouds), [date, place, clouds]);
  const found = useMemo(() => new Set(Object.keys(finds)), [finds]);
  const ratio = useLight(place.id), limit = ratio === null ? null : faintest(ratio);
  const homeRatio = useLight(home.id), nights = useSpotNights(spots, date);
  const tle = useStation(), tonight = useMemo(() => (tle ? passes(tle, place, night.steps[0]!.t, night.steps.at(-1)!.t) : []), [tle, place, night.steps]);
  const station = tonight.filter((p) => p.to.t > Date.now()), pass = station[0] ?? null;
  const kp = useAurora(), rare = useMemo(() => {
    // An eclipse of the sun is in the middle of the day, and takes some getting ready for.
    const sun = sunEclipse(Date.now(), SUN_DAYS, place);
    return [...(sun ? [sun] : []), ...rareTonight(night, place, kp).filter((r) => r.to > Date.now())];
  }, [night, place, kp]);
  const year = useMemo(() => yearOf(date, home), [date, home]), events = useMemo(() => year.filter((e) => prefs.events.includes(e.kind)), [year, prefs.events]);
  const [step, setStep] = useState(() => stepNow(night));
  const stepRef = useRef(step), /** What was pressed on the sky itself. */ pressed = useRef<string | null>(null);
  useEffect(() => { stepRef.current = step; }, [step]);
  const [only, setOnly] = useState(false), [aiming, setAiming] = useState(false), [goal, setGoal] = useState<Goal | null>(() => {
    // It begins where something is lit, and as near the south as can be.
    const s = night.steps[stepNow(night)]!, up = ITEMS.filter((y) => found.has(y.id) && y.kind === "constellation").map((y) => altAz(where(y, s.bodies)!, s.ground)).filter(([alt]) => alt > 18).sort((a, b) => Math.abs(turnTo(180, a[1])) - Math.abs(turnTo(180, b[1])))[0];
    return up ? { az: up[1], alt: clamp(up[0] - 4, 16, 60) } : null;
  });
  const [hints, setHints] = useState<Record<string, number>>({}), [lit, setLit] = useState<{ id: string; at: number } | null>(null);
  const x = itemOf(item) ?? null, hint = x ? (hints[x.id] ?? 0) : 0, shown = hint > 2;
  const [star, setStar] = useState<Star | null>(null);
  const wide = () => matchMedia("(min-width: 768px)").matches;
  useEffect(() => { setStar(null); }, [tab]);
  useEffect(() => { if (item) setStar(null); }, [item]);
  const panel = useRef<HTMLDivElement>(null);

  // Something chosen: the sky goes to the hour when it is best. It only turns towards it if that gives nothing away.
  const passAt = pass?.from.t ?? null;
  const open = !!x && (found.has(x.id) || shown);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
    if (!item) pressed.current = null;
    const y = itemOf(item), b = y && bestTonight(y, night);
    if (y?.id === "ISS" && passAt !== null) {
      const p = tonight.find((q) => q.from.t === passAt)!;
      setStep(Math.round((p.top.t - night.steps[0]!.t) / 900_000)); setGoal({ az: p.top.az, alt: clamp(p.top.alt - 5, 16, 66) });
      return;
    }
    if (!y || !b) return;
    // Pressed on the sky itself: it stands still, and only turns so that the words do not cover it.
    const now = night.steps[stepRef.current]!, v = where(y, now.bodies), stay = pressed.current === item && v && now.sun < -8 && altAz(v, now.ground)[0] > 10;
    const at = stay ? stepRef.current : b.step;
    setStep(at);
    if (open) { const to = goalFor(y, night, at); setGoal(to && stay ? { ...to, alt: clamp(to.alt - 4, 12, 66) } : to); }
  }, [item, open, night, passAt, tonight]);
  useEffect(() => { if (!x) setLit(null); }, [x]);

  const better = x && !seat ? nights.filter((s) => s.ratio !== null && opens(limit, faintest(s.ratio)).includes(x)).sort((a, b) => a.ratio! - b.ratio!)[0]?.spot.name ?? null : null;
  useEffect(() => { panel.current?.scrollTo(0, 0); }, [tab]);
  const light = (y: Item) => { setLit({ id: y.id, at: performance.now() }); wakeSound(); };
  const more = () => { if (x) setHints((h) => ({ ...h, [x.id]: Math.min(3, (h[x.id] ?? 0) + 1) })); };
  const aim = () => { wakeSound(); if (!isRed()) setRed(true); setAiming(true); };
  // On a phone the sky and the pages take a screen each; where there is room they stand side by side.
  const onSky = tab === "sky", read = !onSky && x;
  const Tabs = (["tonight", "all", "settings"] as Exclude<Tab, "events">[]).map((k) => (
    <button key={k} type="button" aria-current={tab === k && !x ? "page" : undefined} onClick={() => go({ tab: k, item: null })} className={`min-h-12 border-b-[3px] text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring ${(tab === k || (tab === "events" && k === "tonight")) && !x ? "border-signature" : "border-transparent text-muted-foreground"}`}>{t(`tab.${k}`)}</button>
  ));
  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_auto]">
      <div className={`grid min-h-0 ${only ? "" : "md:grid-cols-[minmax(0,1fr)_430px]"}`}>
        <SkyPane night={night} step={step} onStep={setStep} found={found} chosen={x} shown={shown} lit={lit} goal={goal} pass={x?.id === "ISS" ? pass : null} star={star} onPick={(y) => {
          if (!y) { setStar(null); if (x && !wide()) go({ item: null }); return; }
          if ("tint" in y) { const [alt, az] = altAz(y.v, night.steps[step]!.ground); if (x) go({ item: null }); setStar(y); setGoal({ az, alt: clamp(alt - 9, 8, 74) }); return; }
          pressed.current = y.id;
          go({ tab: wide() ? tab : "sky", item: y.id });
        }} only={only} onOnly={setOnly} hidden={!onSky}>
          {star || (onSky && x) ? (
            <div className={star ? "" : "md:hidden"}><SkyCard x={star ? null : x} star={star} find={x && !star ? finds[x.id] : undefined} fresh={!!x && lit?.id === x.id} onRead={() => go({ tab: "all", item: x!.id })} onClose={() => { setStar(null); go({ item: null }); }} onGuess={() => go({ tab: "all", item: null })} /></div>
          ) : found.size === 0 && (
            <div className="mb-[28vh] text-center"><h2 className="text-3xl">{t("sky.empty")}</h2><p className="mt-2 text-muted-foreground">{t("sky.emptyText")}</p></div>
          )}
        </SkyPane>
        <main ref={panel} hidden={only} className={`page overflow-y-auto px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-18 md:px-6.5 md:pt-5 ${onSky ? "max-md:hidden" : ""}`}>
          <nav className="mb-4 hidden gap-5 border-b border-border md:flex">{Tabs}</nav>
          <div className="mx-auto max-w-xl">
            {!read && <RedChip className="float-right ml-3" />}
            {offline && <p role="status" className="mb-3 rounded-card bg-card px-3.5 py-2.5 text-sm">{t("error.offline")}</p>}
            {x ? <ItemPage key={x.id} x={x} night={night} place={place} finds={finds} found={found} hint={hint} onHint={more} tle={tle} limit={limit} better={better} fresh={lit?.id === x.id} onFound={() => light(x)} onAim={aim} />
              : tab === "events" ? <Events events={events} kinds={prefs.events} today={date} /> : tab === "all" ? <Collection found={found} /> : tab === "settings" ? <Settings spots={<Spots all={nights} home={homeRatio} homeId={home.id} found={found} seat={seat} onSeat={sit} />} /> : <Tonight ahead={<Ahead events={events} today={date} />} night={night} place={place} clouds={clouds} loading={loading} found={found} station={station} rare={rare} ratio={ratio} spots={nights} seat={seat} onHome={() => sit(null)} />}
          </div>
        </main>
      </div>
      <TabBar tab={tab} />
      {aiming && x && <AimView x={x} night={night} place={place} found={found} hint={hint} onHint={more} onFound={() => saveFind({ id: x.id, date: local(Date.now()).date, place: "", note: "" })} onClose={(see) => { setAiming(false); if (see) { light(x); go({ tab: "sky", item: x.id }); } }} />}
    </div>
  );
}
