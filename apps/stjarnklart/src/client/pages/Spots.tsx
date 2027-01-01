import { type FormEvent, useState } from "react";
import { faintest, lightIndex } from "@/shared/light";
import { darker, MAX_SPOT_NAME, opens, parseCoords, type Spot, type SpotNight } from "@/shared/spots";
import { hereId } from "@/shared/places";
import { TextButton } from "../components/bits";
import { LightBar } from "../components/LightCard";
import { names, roughly, windIn } from "../format";
import { t } from "../i18n";
import { go } from "../nav";
import { removeSpot, saveSpot, useNearby } from "../store";
import { BusyButton, Button, buttonClass, ErrorText, Input, Spinner } from "../ui";

/** The phone's own map app. */
const mapUrl = ({ lat, lon, name }: Spot) => (/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? `https://maps.apple.com/?daddr=${lat},${lon}&q=${encodeURIComponent(name)}` : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`);
const LIGHT_MAP = "https://djlorenz.github.io/astronomy/lp/overlay/dark.html";

function SpotForm({ spot, onDone }: { spot?: Spot; onDone: () => void }) {
  const [name, setName] = useState(spot?.name ?? ""), [where, setWhere] = useState(spot ? `${spot.lat}, ${spot.lon}` : ""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const save = (e: FormEvent) => {
    e.preventDefault();
    const at = parseCoords(where);
    if (!name.trim()) return setError(t("spots.noName"));
    if (!at) return setError(t("spots.noCoords"));
    saveSpot({ id: spot?.id ?? crypto.randomUUID(), name: name.trim(), ...at }); onDone();
  };
  const here = () => {
    if (!("geolocation" in navigator)) return setError(t("settings.hereFailed"));
    setBusy(true); setError(null);
    navigator.geolocation.getCurrentPosition(({ coords: c }) => { setBusy(false); if (hereId(c.latitude, c.longitude)) setWhere(`${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}`); else setError(t("settings.hereFar")); },
      (e) => { setBusy(false); setError(t(e.code === e.PERMISSION_DENIED ? "spots.hereDenied" : "settings.hereFailed")); }, { enableHighAccuracy: true, timeout: 20_000 });
  };
  return (
    <form onSubmit={save} className="mt-3 grid gap-3 rounded-card bg-card p-4">
      <label className="grid gap-1 font-semibold">{t("spots.name")}<Input value={name} maxLength={MAX_SPOT_NAME} placeholder={t("spots.namePlaceholder")} onChange={(e) => setName(e.target.value)} className="font-normal" /></label>
      <label className="grid gap-1 font-semibold">{t("spots.coords")}<Input value={where} placeholder="58.00412, 13.49731" autoComplete="off" onChange={(e) => setWhere(e.target.value)} className="font-normal" /><span className="text-sm font-normal text-muted-foreground">{t("spots.coordsHint")}</span></label>
      <BusyButton type="button" variant="outline" busy={busy} busyLabel={t("settings.hereWait")} onClick={here}>{t("spots.here")}</BusyButton>
      <ErrorText>{error}</ErrorText>
      <div className="grid grid-cols-2 gap-2"><Button type="submit" size="lg">{t("common.save")}</Button><Button type="button" variant="ghost" size="lg" onClick={onDone}>{t("common.cancel")}</Button></div>
    </form>
  );
}

function SpotCard({ s: { spot, ratio, night }, home, found, seated, onSeat }: { s: SpotNight; home: number | null; found: ReadonlySet<string>; seated: boolean; onSeat: () => void }) {
  const [editing, setEditing] = useState(false), [leaving, setLeaving] = useState(false);
  const won = home === null || ratio === null ? null : opens(faintest(home), faintest(ratio)).filter((x) => !found.has(x.id)), clear = night.spells[0];
  if (editing) return <SpotForm spot={spot} onDone={() => setEditing(false)} />;
  return (
    <article className="mt-3 rounded-card bg-card p-4">
      <h2 className="text-xl">{spot.name}</h2>
      <div className="mt-2">{ratio === null ? <p className="text-muted-foreground">{t("spots.unknown")}</p> : <LightBar ratio={ratio} />}</div>
      {won && <p>{won.length ? t("spots.opens", { names: names(won) }) : t("spots.opensNone")}</p>}
      {night.known && <p className="mt-1 text-muted-foreground">{clear ? t("spots.clear", { from: roughly(clear.from), to: roughly(clear.to) }) : t("spots.cloudy")}</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a className={buttonClass("primary")} href={mapUrl(spot)} target="_blank" rel="noopener">{t("spots.way")}</a>
        <Button variant="outline" aria-pressed={seated} onClick={onSeat}>{t(seated ? "spots.leave" : "spots.sit")}</Button>
      </div>
      <div className="mt-1 flex gap-5">
        <TextButton onClick={() => setEditing(true)}>{t("item.change")}</TextButton>
        {leaving ? <TextButton className="text-danger" onClick={() => removeSpot(spot.id)}>{t("spots.removeSure")}</TextButton> : <TextButton onClick={() => setLeaving(true)}>{t("spots.remove")}</TextButton>}
      </div>
    </article>
  );
}

/** Where it gets darker, as directions to look along on a map and not as points: nobody here knows about roads and fences. */
function Darker({ place, home }: { place: string; home: number }) {
  const rings = useNearby(place);
  if (!rings) return <div className="grid h-20 place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  const steps = darker(home, rings);
  return (
    <>
      {steps.length ? <ol>{steps.map((s, i) => (
        <li key={s.km} className="border-b border-border py-3">
          <b className="font-semibold">{t(i ? "near.further" : "near.step", { km: i ? s.km - steps[i - 1]!.km : s.km, wind: windIn(s.az), from: s.km, n: lightIndex(s.ratio) })}</b>
          <span className="block">{s.new.length ? t(i ? "near.also" : "near.opens", { names: names(s.new) }) : t("near.nothing")}</span>
        </li>
      ))}</ol> : <p>{t(rings.length ? (lightIndex(home) <= 2 ? "near.home" : "near.none") : "near.unknown")}</p>}
      <p className="mt-3 text-sm text-muted-foreground">{t("near.about")} <a className="underline underline-offset-4" href={LIGHT_MAP} target="_blank" rel="noopener">{t("near.map")}</a></p>
    </>
  );
}

export function Spots({ all, home, homeId, found, seat, onSeat }: { all: SpotNight[]; /** How bright it is at home. */ home: number | null; homeId: string; found: ReadonlySet<string>; seat: Spot | null; onSeat: (s: Spot | null) => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <TextButton onClick={() => go({ tab: "tonight", item: null })}>{t("item.back")}</TextButton>
      <h1 className="min-h-11 text-3xl md:text-4xl">{t("spots.title")}</h1>
      {!all.length && !adding && <p className="mt-2 text-muted-foreground">{t("spots.empty")}</p>}
      {all.map((s) => <SpotCard key={s.spot.id} s={s} home={home} found={found} seated={seat?.id === s.spot.id} onSeat={() => { onSeat(seat?.id === s.spot.id ? null : s.spot); go({ tab: "tonight", item: null }); }} />)}
      {adding ? <SpotForm onDone={() => setAdding(false)} /> : <Button size="lg" variant={all.length ? "outline" : "primary"} className="mt-4 w-full" onClick={() => setAdding(true)}>{t("spots.add")}</Button>}
      {home !== null && <section className="mt-8"><h2 className="mb-1 text-xl">{t("near.title")}</h2><Darker place={homeId} home={home} /></section>}
    </>
  );
}
