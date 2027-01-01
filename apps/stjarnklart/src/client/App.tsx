import { useEffect, useMemo, useRef, useState } from "react";
import { altAz } from "@/shared/ephemeris";
import { type Item, itemOf, way, where } from "@/shared/items";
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
import { Picture } from "./components/Picture";
import { RedChip } from "./components/RedChip";
import { TabBar } from "./components/TabBar";
import { wakeSound } from "./chime";
import { text } from "./format";
import { t } from "./i18n";
import { go, type Tab, useWhere } from "./nav";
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
  const [step, setStep] = useState(() => stepNow(night));
  const [only, setOnly] = useState(false), [aiming, setAiming] = useState(false), [goal, setGoal] = useState<Goal | null>(null);
  const [hints, setHints] = useState<Record<string, number>>({}), [lit, setLit] = useState<{ id: string; at: number } | null>(null);
  const x = itemOf(item) ?? null, hint = x ? (hints[x.id] ?? 0) : 0, shown = hint > 2;
  const panel = useRef<HTMLDivElement>(null);

  // Something chosen: the sky goes to the hour when it is best. It only turns towards it if that gives nothing away.
  const passAt = pass?.from.t ?? null;
  const open = !!x && (found.has(x.id) || shown);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
    const y = itemOf(item), b = y && bestTonight(y, night);
    if (y?.id === "ISS" && passAt !== null) {
      const p = tonight.find((q) => q.from.t === passAt)!;
      setStep(Math.round((p.top.t - night.steps[0]!.t) / 900_000)); setGoal({ az: p.top.az, alt: clamp(p.top.alt - 5, 16, 66) });
      return;
    }
    if (!y || !b) return;
    setStep(b.step);
    if (open) setGoal(goalFor(y, night, b.step));
  }, [item, open, night, passAt, tonight]);
  useEffect(() => { if (!x) setLit(null); }, [x]);

  const better = x && !seat ? nights.filter((s) => s.ratio !== null && opens(limit, faintest(s.ratio)).includes(x)).sort((a, b) => a.ratio! - b.ratio!)[0]?.spot.name ?? null : null;
  useEffect(() => { panel.current?.scrollTo(0, 0); }, [tab]);
  const light = (y: Item) => { setLit({ id: y.id, at: performance.now() }); wakeSound(); };
  const more = () => { if (x) setHints((h) => ({ ...h, [x.id]: Math.min(3, (h[x.id] ?? 0) + 1) })); };
  const aim = () => { wakeSound(); if (!isRed()) setRed(true); setAiming(true); };
  // On a phone the sky and the pages take a screen each; where there is room they stand side by side.
  const onSky = tab === "sky", read = !onSky && x;
  const Tabs = (["tonight", "all", "settings"] as Tab[]).map((k) => (
    <button key={k} type="button" aria-current={tab === k && !x ? "page" : undefined} onClick={() => go({ tab: k, item: null })} className={`min-h-12 border-b-[3px] text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring ${tab === k && !x ? "border-signature" : "border-transparent text-muted-foreground"}`}>{t(`tab.${k}`)}</button>
  ));
  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_auto]">
      <div className={`grid min-h-0 ${only ? "" : "md:grid-cols-[minmax(0,1fr)_430px]"}`}>
        <SkyPane night={night} step={step} onStep={setStep} found={found} chosen={x} shown={shown} lit={lit} goal={goal} pass={x?.id === "ISS" ? pass : null} onPick={(y) => go({ tab: matchMedia("(min-width: 768px)").matches ? tab : "sky", item: y.id })} only={only} onOnly={setOnly} hidden={!onSky}>
          {onSky && x && (
            <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-card bg-background p-3 md:hidden">
              <Picture x={x} lit={found.has(x.id)} className="size-14" />
              <b className="font-display text-xl leading-tight font-normal">{lit?.id === x.id ? t("item.lit", { name: text(x).name }) : text(x).name}</b>
              <button type="button" onClick={() => go({ tab: "all", item: x.id })} className="min-h-11 rounded-full bg-card px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">{t("item.read")}</button>
            </div>
          )}
        </SkyPane>
        <main ref={panel} hidden={only} className={`page overflow-y-auto px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-18 md:px-6.5 md:pt-5 ${onSky ? "max-md:hidden" : ""}`}>
          <nav className="mb-4 hidden gap-5 border-b border-border md:flex">{Tabs}</nav>
          <div className="mx-auto max-w-xl">
            {!read && <RedChip className="float-right ml-3" />}
            {offline && <p role="status" className="mb-3 rounded-card bg-card px-3.5 py-2.5 text-sm">{t("error.offline")}</p>}
            {x ? <ItemPage key={x.id} x={x} night={night} place={place} finds={finds} found={found} hint={hint} onHint={more} tle={tle} limit={limit} better={better} fresh={lit?.id === x.id} onFound={() => light(x)} onAim={aim} />
              : tab === "all" ? <Collection found={found} /> : tab === "settings" ? <Settings spots={<Spots all={nights} home={homeRatio} homeId={home.id} found={found} seat={seat} onSeat={sit} />} /> : <Tonight night={night} place={place} clouds={clouds} loading={loading} found={found} station={station} rare={rare} ratio={ratio} spots={nights} seat={seat} onHome={() => sit(null)} />}
          </div>
        </main>
      </div>
      <TabBar tab={tab} />
      {aiming && x && <AimView x={x} night={night} place={place} found={found} hint={hint} onHint={more} onFound={() => saveFind({ id: x.id, date: local(Date.now()).date, place: "", note: "" })} onClose={(see) => { setAiming(false); if (see) { light(x); go({ tab: "sky", item: x.id }); } }} />}
    </div>
  );
}
