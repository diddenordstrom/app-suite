import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { LibraryChoice } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { t } from "../i18n";
import { Back, ErrorLine, Moment, Waiting } from "../ui/kit";

/** Which library is one's own. Told to nobody, and there is none from the start. */
export function LibraryPage() {
  const { data, error } = useQuery<LibraryChoice | null>("/library");
  if (data === undefined) return <Waiting error={error} />;
  return <Choose now={data} />;
}

function Choose({ now }: { now: LibraryChoice | null }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<LibraryChoice[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [id, setId] = useState(now?.id ?? null);
  const { run, busy, error } = useAction();
  const navigate = useNavigate();
  const asked = q.trim();
  useEffect(() => {
    if (asked.length < 2) { setFound(null); setLooking(false); return; }
    let live = true;
    setLooking(true);
    const timer = setTimeout(() => {
      api<LibraryChoice[]>("GET", `/libraries?q=${encodeURIComponent(asked)}`).then((r) => { if (live) { setFound(r); setFailed(null); setLooking(false); } }, (e: Error) => { if (live) { setFailed(e.message); setLooking(false); } });
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [asked]);
  const save = (to: string | null) => run(async () => { await api("PUT", "/library", { id: to }); await refresh(); }).then((ok) => { if (ok) navigate(-1); });
  const rows = found ?? (now ? [now] : []);
  return (
    <Moment tone="tone-mint" className="gap-4.5">
      <Back />
      <h1 className="display text-[3.125rem]">{t("lib.which")}</h1>
      <p className="text-[1.0625rem] leading-snug">{t("lib.whichText")}</p>
      <form className="flex flex-1 flex-col gap-4.5" onSubmit={(e: FormEvent) => { e.preventDefault(); if (id && id !== now?.id) void save(id); }}>
        <label className="flex min-h-13.5 items-center gap-2.5 border-b-3 border-tone-ink"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden className="shrink-0"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5" /></svg><span className="sr-only">{t("lib.search")}</span>
          <input type="search" value={q} placeholder={t("lib.search")} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" autoComplete="off" autoCorrect="off" className="field min-h-12 [--field:1.375rem]" /></label>
        <div role="group" aria-label={t("lib.libraries")} className="flex flex-col gap-2.5">
          {rows.map((l) => { const on = id === l.id; return (
            <button key={l.id} type="button" aria-pressed={on} onClick={() => setId(l.id)} className={cn("grid min-h-19 grid-cols-[minmax(0,1fr)_30px] items-center gap-3 rounded-[20px] border-2 border-tone-ink px-4.5 py-3 text-left", on && "bg-tone-ink text-[var(--tone-on)]")}>
              <span className="leading-tight"><b className="block text-lg leading-tight">{l.name}</b><span className="text-[0.9375rem]">{[l.town, found && t(l.shows ? "lib.shows" : "lib.onlyLink")].filter(Boolean).join(". ")}</span></span>
              {on && <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="m4 13 5 5L20 6" /></svg>}
            </button>); })}
        </div>
        <p role="status">{looking && !found ? t("lib.looking") : found && !found.length ? t("lib.none") : ""}</p>
        <ErrorLine>{failed ?? error}</ErrorLine>
        <p className="mt-auto text-[0.9375rem] leading-snug">{t("lib.noCard")}</p>
        <div className="flex flex-col gap-1"><button className="pill" disabled={busy || !id || id === now?.id}>{t("common.save")}</button>{now && <button type="button" className="quiet" disabled={busy} onClick={() => void save(null)}>{t("lib.remove")}</button>}</div>
      </form>
    </Moment>
  );
}
