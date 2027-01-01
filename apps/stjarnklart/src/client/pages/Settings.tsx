import { type ReactNode, useState } from "react";
import { LATEST } from "@/shared/api";
import { hereId, isHere, PLACES, placeOf } from "@/shared/places";
import { pushRequest } from "../api";
import { TextButton } from "../components/bits";
import { setSound, soundOn } from "../chime";
import { goFeed } from "../nav";
import { lang, LANGS, setLang, t } from "../i18n";
import { setPrefs, signOut, useStore } from "../store";
import { Button, BusyButton, ErrorText, PushSettings, SegmentedControl, SuiteLink } from "../ui";

/** The phone's own position, asked for from a tap and rounded before anything is kept or sent. */
function Here() {
  const { place } = useStore().prefs;
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const find = () => {
    setBusy(true); setError(null);
    const done = (why?: "Denied" | "Failed" | "Far") => { setBusy(false); setError(why ? t(`settings.here${why}`) : null); };
    if (!("geolocation" in navigator)) return done("Failed");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const id = hereId(coords.latitude, coords.longitude);
      if (!id) return done("Far");
      setPrefs({ place: id }); done();
    }, (e) => done(e.code === e.PERMISSION_DENIED ? "Denied" : "Failed"), { maximumAge: 10 * 60_000, timeout: 15_000 });
  };
  return (
    <div className="mb-4 space-y-2">
      {isHere(place) && <p className="font-semibold">{t("settings.hereIs", { at: placeOf(place)?.name ?? "" })}</p>}
      <BusyButton variant={isHere(place) ? "outline" : "primary"} size="lg" className="w-full" busy={busy} busyLabel={t("settings.hereWait")} onClick={find}>{t(isHere(place) ? "settings.hereAgain" : "settings.here")}</BusyButton>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** `spots`: the places to go to. Above what loads late, so that a link straight to them lands right. */
export function Settings({ spots }: { spots: ReactNode }) {
  const { user, prefs } = useStore();
  const [sound, setSoundNow] = useState(soundOn), [error, setError] = useState<string | null>(null);
  const chip = (on: boolean) => `min-h-11 rounded-full border px-3.5 focus-visible:outline-2 focus-visible:outline-ring ${on ? "border-signature bg-card font-semibold" : "border-border"}`;
  return (
    <div className="space-y-7">
      <h1 className="min-h-11 text-3xl md:text-4xl">{t("settings.title")}</h1>
      <section>
        <h2 className="text-xl">{t("settings.place")}</h2>
        <p className="mt-1 mb-3 text-muted-foreground">{t("settings.placeText")}</p>
        <Here />
        <p className="mb-2 text-sm text-muted-foreground">{t("settings.orTown")}</p>
        <div role="group" aria-label={t("settings.place")} className="flex flex-wrap gap-1.5">{PLACES.map((p) => <button key={p.id} type="button" aria-pressed={p.id === prefs.place} className={chip(p.id === prefs.place)} onClick={() => setPrefs({ place: p.id })}>{p.name}</button>)}</div>
      </section>
      {spots}
      <PushSettings request={pushRequest} intro={t("settings.push")}>
        <div><p className="mb-1.5 text-sm text-muted-foreground">{t("settings.latest")}</p><SegmentedControl className="flex w-full" aria-label={t("settings.latest")} value={prefs.latest} options={LATEST.map((v) => ({ value: v as string, label: v }))} onChange={(latest) => setPrefs({ latest })} /></div>
      </PushSettings>
      <section>
        <h2 className="text-xl">{t("settings.calendar")}</h2>
        <p className="mt-1 mb-3 text-muted-foreground">{t("settings.calendarText")}</p>
        <Button variant="outline" size="lg" className="w-full" onClick={goFeed}>{t("feed.make")}</Button>
      </section>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); setSoundNow(e.target.checked); }} className="size-5 shrink-0 accent-primary" />{t("settings.sound")}</label>
      <section><h2 className="mb-2 text-xl">{t("settings.language")}</h2><SegmentedControl className="flex w-full" aria-label={t("settings.language")} value={lang} options={LANGS} onChange={setLang} /></section>
      <section>
        <h2 className="text-xl">{t("settings.account")}</h2>
        <p className="mt-1 text-muted-foreground">{t("settings.signedInAs", { name: user?.name ?? user?.email ?? "" })}</p>
        <TextButton onClick={() => { setError(null); signOut().catch(() => setError(t("error.network"))); }}>{t("settings.signOut")}</TextButton>
        <ErrorText>{error}</ErrorText>
      </section>
      <p className="text-sm text-muted-foreground">{t("settings.credits")}</p>
      <div className="flex justify-center"><SuiteLink /></div>
    </div>
  );
}
