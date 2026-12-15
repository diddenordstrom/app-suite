import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./http";
import { Button } from "./ui";
import { ConnectionRow, HeartIcon } from "./connectionrow";
import { fmtDay } from "./bits";
import { t } from "./i18n";
import { readHealthExport, type AppleWorkout } from "../shared/applehealth";
import type { ReadAt } from "../shared/zipread";

type Result = { ok: true; status: "added" | "detail" | "exists" | "upgraded"; id: string; date: string } | { ok: false; error: string };
type Phase = { stage: "scan" | "routes"; share: number } | { stage: "send"; n: number; total: number };
interface Summary { found: number; added: Extract<Result, { ok: true }>[]; upgraded: number; exists: number; failed: string[]; days: number }

const SINCE = { "90": 90, "365": 365, all: null } as const;
type Since = keyof typeof SINCE;

/** Workouts sent per request: a run with its route is some 100 kB as JSON. */
const BATCH = 10;
/** Days of resting heart rate and sleep per request. */
const DAY_BATCH = 400;

const NAMED = ["Running", "Walking", "Hiking", "Cycling", "Swimming", "TraditionalStrengthTraining", "FunctionalStrengthTraining", "Yoga", "Rowing", "Elliptical", "CrossCountrySkiing"];
const nameOf = (w: AppleWorkout) => t(`apple.type.${NAMED.includes(w.type) ? w.type : "Other"}` as Parameters<typeof t>[0]);

/**
 * Apple Health's export read here on the device; only the workouts are sent, a batch at a time
 * (docs/decisions/fartlek-apple-health.md). The export can be gigabytes, so it is read in pieces.
 */
export function AppleHealthRow() {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [since, setSince] = useState<Since>("365");
  const [phase, setPhase] = useState<Phase | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(file: File) {
    setSummary(null); setError(null);
    try {
      const read: ReadAt = async (offset, len) => new Uint8Array(await file.slice(offset, offset + len).arrayBuffer());
      const days = SINCE[since];
      const sinceMs = days == null ? 0 : Date.now() - days * 86400000;
      const { workouts, days: recovery } = await readHealthExport(read, file.size, { sinceMs, onProgress: (p) => setPhase(p) });
      const out: Summary = { found: workouts.length, added: [], upgraded: 0, exists: 0, failed: [], days: 0 };
      for (let i = 0; i < workouts.length; i += BATCH) {
        setPhase({ stage: "send", n: Math.min(workouts.length, i + BATCH), total: workouts.length });
        const batch = workouts.slice(i, i + BATCH).map((w) => ({ ...w, name: nameOf(w) }));
        const { results } = await api<{ results: Result[] }>("/activities/apple", { body: { workouts: batch } });
        for (const r of results) {
          if (!r.ok) out.failed.push(r.error);
          else if (r.status === "exists") out.exists++;
          else if (r.status === "upgraded") out.upgraded++;
          else out.added.push(r);
        }
        setSummary({ ...out });
      }
      for (let i = 0; i < recovery.length; i += DAY_BATCH) {
        const { days: n } = await api<{ days: number }>("/wellness/apple", { body: { days: recovery.slice(i, i + DAY_BATCH) } });
        out.days += n;
      }
      setSummary(out);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPhase(null);
      if (input.current) input.current.value = "";
    }
  }

  const label = !phase ? t("apple.choose")
    : phase.stage === "send" ? t("apple.sending", { n: phase.n, total: phase.total })
    : t(phase.stage === "scan" ? "apple.reading" : "apple.routes", { pct: Math.round(phase.share * 100) });

  return (
    <ConnectionRow
      id="addon-apple" icon={<HeartIcon />} title={t("apple.title")} summary={t("apple.what")}
      action={<>
        <Button variant="outline" className="h-9 text-xs" disabled={!!phase} onClick={() => input.current?.click()}>
          {phase ? `${label}…` : label}
        </Button>
        <input ref={input} type="file" accept=".zip,application/zip" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(f); }} />
      </>}
      open={open} onToggle={() => setOpen((o) => !o)}
      notice={(summary || error) && (
        <div className="space-y-1 text-sm" aria-live="polite">
          {error && <p className="text-danger">{t("apple.failed", { error })}</p>}
          {summary && <p>{t("apple.summary", { found: summary.found, added: summary.added.length, exists: summary.exists })}</p>}
          {summary && summary.upgraded > 0 && <p>{t("apple.upgraded", { n: summary.upgraded })}</p>}
          {summary && summary.days > 0 && <p>{t("apple.days", { n: summary.days })}</p>}
          {summary && summary.failed.length > 0 && <p className="text-danger">{t("apple.someFailed", { n: summary.failed.length, error: summary.failed[0]! })}</p>}
          {summary && summary.added.length > 0 && (
            <ul className="space-y-0.5">
              {summary.added.slice(-8).reverse().map((r) => (
                <li key={r.id} className="text-muted-foreground">
                  {fmtDay(r.date)} · <Link className="underline" to={`/activities/${encodeURIComponent(r.id)}`}>{t("upload.open")}</Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    >
      <p className="text-sm text-muted-foreground">{t("apple.how")}</p>
      <label className="flex items-center gap-2 text-sm">
        <span>{t("apple.since")}</span>
        <select value={since} onChange={(e) => setSince(e.target.value as Since)} disabled={!!phase}
          className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <option value="90">{t("apple.since90")}</option>
          <option value="365">{t("apple.since365")}</option>
          <option value="all">{t("apple.sinceAll")}</option>
        </select>
      </label>
      <p className="text-sm text-muted-foreground">{t("apple.privacy")}</p>
    </ConnectionRow>
  );
}
