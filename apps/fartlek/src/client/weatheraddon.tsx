import { useState } from "react";
import { api, useAction, useApi } from "./http";
import { useFmt } from "./prefs";
import { BusyButton, Card, CardTitle, ErrorText, Stat } from "./ui";
import { CloudIcon, ConnectionRow } from "./connectionrow";
import { lang, locale, t } from "./i18n";
import { compass, type WeatherSample, type WeatherSummary } from "@/shared/weather";

/*
 * The weather add-on (docs/decisions/fartlek-weather.md): its row in Connections and the card on a run.
 */

export interface RunWeather extends WeatherSummary { source: string | null; samples: WeatherSample[] }

const num = (v: number, digits = 0) => v.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });

function useWeatherFmt() {
  const fmt = useFmt();
  const imperial = fmt.units === "imperial";
  return {
    temp: (c: number | null) => (c == null ? "–" : imperial ? `${num(c * 9 / 5 + 32)} °F` : `${num(c)} °C`),
    wind: (ms: number | null) => (ms == null ? "–" : imperial ? `${num(ms * 2.23694)} mph` : `${num(ms)} m/s`),
    rain: (mm: number | null) => (mm == null ? "–" : imperial ? `${num(mm / 25.4, 2)} in` : `${num(mm, 1)} mm`),
  };
}

/** The weather during a run: model values for where it started, sampled every 10 minutes. */
export function WeatherCard({ w }: { w: RunWeather }) {
  const f = useWeatherFmt();
  // Show the change only when it is felt: two degrees or more from start to end.
  const moved = w.tempStart != null && w.tempEnd != null && Math.abs(w.tempEnd - w.tempStart) >= 2;
  const winds = w.samples.map((s) => s.wind).filter((v): v is number => v != null);
  return (
    <Card>
      <CardTitle>{t("weather.title")}</CardTitle>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label={t("weather.temp")} value={moved ? `${f.temp(w.tempStart)} → ${f.temp(w.tempEnd)}` : f.temp(w.temp)}
          sub={w.feels != null ? t("weather.feels", { temp: f.temp(w.feels) }) : undefined} />
        <Stat label={t("weather.dew")} value={f.temp(w.dew)} sub={w.rh != null ? t("weather.rh", { pct: w.rh }) : undefined} />
        <Stat label={t("weather.wind")} value={f.wind(w.wind)}
          sub={[w.dir != null ? t("weather.from", { dir: compass(w.dir, lang) }) : "", w.gustMax != null ? t("weather.gusts", { wind: f.wind(w.gustMax) }) : ""].filter(Boolean).join(" · ") || undefined} />
        <Stat label={t("weather.precip")} value={f.rain(w.precip)} sub={w.cloud != null ? t("weather.cloud", { pct: w.cloud }) : undefined} />
      </div>
      {winds.length > 1 && Math.max(...winds) - Math.min(...winds) >= 2 && (
        <p className="mt-3 text-sm text-muted-foreground">{t("weather.windChange", { from: f.wind(winds[0]), to: f.wind(winds.at(-1)!) })}</p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">{t("weather.note")}</p>
    </Card>
  );
}

interface WeatherInfo { available: boolean; on: boolean; ok: number; pending: number; lastError: string | null }

/** The add-on's row in Connections. Hidden when the server has weather off. */
export function WeatherRow() {
  const info = useApi<WeatherInfo>("/weather");
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const toggle = useAction((on: boolean) => api("/weather", { method: "PUT", body: { on } }), () => { setAdded(null); void info.reload(); });
  const fetchNow = useAction(async () => {
    const r = await api<{ added: number }>("/weather/fetch", { method: "POST" });
    setAdded(r.added);
  }, () => void info.reload());
  const d = info.data;
  if (!d?.available) return null;

  return (
    <ConnectionRow
      id="addon-weather" icon={<CloudIcon />} title={t("weather.addon")}
      badge={d.on ? { tone: "success", label: t("conn.on") } : null}
      summary={!d.on ? t("weather.what") : d.pending ? t("weather.progress", { ok: d.ok, pending: d.pending }) : t("weather.done", { ok: d.ok })}
      action={d.on
        ? d.pending > 0 && <BusyButton variant="outline" className="h-9 text-xs" busy={fetchNow.busy} onClick={() => fetchNow.run()}>{t("weather.fetchNow")}</BusyButton>
        : <BusyButton variant="outline" className="h-9 text-xs" busy={toggle.busy} onClick={() => void toggle.run(true)}>{t("conn.enable")}</BusyButton>}
      open={open} onToggle={() => setOpen((o) => !o)}
      notice={<>
        {added != null && <p className="text-sm text-muted-foreground">{t("weather.added", { count: added })}</p>}
        {d.on && d.lastError && <ErrorText>{t("weather.lastError", { error: d.lastError })}</ErrorText>}
        <ErrorText>{toggle.error ?? fetchNow.error}</ErrorText>
      </>}
    >
      <p className="text-sm text-muted-foreground">{t("weather.about")}</p>
      <p className="text-sm text-muted-foreground">{t("weather.privacy")}</p>
      {d.on && (
        <div className="flex justify-end border-t border-border pt-3">
          <BusyButton variant="ghost" className="text-danger" busy={toggle.busy} onClick={() => void toggle.run(false)}>{t("conn.disable")}</BusyButton>
        </div>
      )}
    </ConnectionRow>
  );
}
