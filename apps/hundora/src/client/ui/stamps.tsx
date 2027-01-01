/** Stamps: setting one or two, making one's own, and how they look on a book. */
import { useState, type FormEvent } from "react";
import { cn, Dialog } from "@homelab/ui";
import { STAMP_MAX, STAMPS, STAMPS_EACH, type BookPage, type OwnStamp, type SetStamp, type Stamp, type StampDrawer } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { t, tn, type MsgKey } from "../i18n";
import { Spoils } from "./closing";
import { ErrorLine } from "./kit";

/** `keep`: made just now, so it goes in the drawer when the book is saved. */
export type Chosen = SetStamp & { keep?: true };
export const stampText = (s: SetStamp) => ("key" in s ? t(`stamp.${s.key}` as MsgKey) : s.text);
const same = (a: SetStamp, b: SetStamp) => stampText(a).toLowerCase() === stampText(b).toLowerCase();
export const sameStamps = (a: SetStamp[], b: SetStamp[]) => a.length === b.length && a.every((s, i) => same(s, b[i]));

/** A round stamp in ink. The words get as big as the longest of them leaves room for. */
export function RoundStamp({ text, size, tilt, color = "currentColor", landing }: { text: string; size: number; tilt: number; color?: string; landing?: boolean }) {
  const longest = Math.max(...text.split(/\s+/).map((w) => w.length));
  const font = Math.max(11, Math.min(size * 0.17, (size * 0.76) / (longest * 0.55)));
  return (
    <span className={cn("block shrink-0 rounded-full border-4 p-[5px]", landing && "landing")} style={{ "--r": `${tilt}deg`, width: size, height: size, borderColor: color, color, transform: `rotate(${tilt}deg)` } as React.CSSProperties}>
      <span className="flex size-full items-center justify-center rounded-full border-[1.5px] border-current px-2 text-center leading-none font-bold tracking-[-0.03em] [overflow-wrap:anywhere]" style={{ fontSize: font }}>{text}</span>
    </span>
  );
}

const PILL = "inline-block rounded-full border-[2.5px] border-current px-2.5 py-0.75 text-[0.9375rem] leading-tight font-bold";
/** The stamps beside somebody's line. `plain`: on a strong colour, where the inks wouldn't be seen. */
export const StampPills = ({ stamps, plain }: { stamps: Stamp[]; plain?: boolean }) => (stamps.length ? (
  <div className="flex flex-wrap gap-2 py-0.5">{stamps.map((s, i) => ("held" in s
    ? <span key={i} className={cn(PILL, "border-dashed text-muted-foreground")} title={tn("stamps.heldText", 1)}>{t("stamps.held")}</span>
    : <span key={i} className={cn(PILL, i ? "rotate-2" : "-rotate-3", !plain && (i ? "text-stamp-green" : "text-stamp-red"))}>{stampText(s)}</span>))}</div>
) : null);

const SIZES = [134, 112, 96];
const TILTS = [-7, 5, -4, 8, -3, 6];
/** What the club stamped a book with, the most used one biggest. */
export const StampCounts = ({ stamps: { counts, held, of } }: { stamps: BookPage["stamps"] }) => (
  <>
    <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 pt-1.5">{counts.slice(0, 6).map(({ stamp, count }, i) => (
      <li key={stampText(stamp)} className="flex flex-col items-center gap-1.5"><RoundStamp text={stampText(stamp)} size={SIZES[i] ?? 96} tilt={TILTS[i]} /><b className="text-[0.9375rem]">{t("stamps.count", { n: count, total: of })}</b></li>))}</ul>
    {held > 0 && <p>{tn("stamps.heldText", held)}</p>}
  </>
);

/** What is chosen, what there is to choose from, and whether one is being made. */
export function useStamps(first: SetStamp[]) {
  const { data } = useQuery<StampDrawer>("/stamps");
  const [value, setValue] = useState<Chosen[]>(first);
  const [made, setMade] = useState<Chosen[]>([]);
  const [full, setFull] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const mine = data?.mine ?? [];
  const words: SetStamp[] = STAMPS.map((key) => ({ key }));
  const friends: SetStamp[] = (data?.friends ?? []).map((text) => ({ text, spoils: false }));
  // An old word, or a friend's from before, is offered on the book that has it.
  const offered = [...made, ...mine, ...words, ...friends].filter((s, i, all) => all.findIndex((o) => same(o, s)) === i);
  const own = [...first.filter((s) => !offered.some((o) => same(o, s))), ...offered];
  return {
    value, full, draft, setDraft, mine, all: own,
    has: (s: SetStamp) => value.some((v) => same(v, s)),
    toggle: (s: Chosen) => {
      if (value.some((v) => same(v, s))) { setValue(value.filter((v) => !same(v, s))); setFull(false); }
      else if (value.length >= STAMPS_EACH) setFull(true);
      else { setValue([...value, s]); setFull(false); }
    },
    startMaking: () => { if (value.length >= STAMPS_EACH) setFull(true); else { setDraft(""); setFull(false); } },
    /** A word that is there already is that one, with what is known of it. */
    make: (s: OwnStamp) => {
      setDraft(null);
      if (!s.text) return;
      const old = own.find((o) => same(o, s));
      const it: Chosen = old && "key" in old ? old : { ...s, keep: true };
      if (it.keep) setMade([it, ...made.filter((m) => !same(m, it))]);
      if (!value.some((v) => same(v, it))) setValue([...value, it]);
    },
  };
}
type Stamps = ReturnType<typeof useStamps>;

const CHIP = "flex min-h-11 items-center rounded-full border-2 border-tone-ink px-3.25 text-left font-bold";
export function StampChips({ s }: { s: Stamps }) {
  const [tidying, setTidying] = useState(false);
  const { run, busy, error } = useAction();
  return (
    <div className="flex flex-col gap-2.5">
      <p aria-live="polite">{t(s.full ? "stamps.full" : s.value.length ? "stamps.again" : "stamps.pick")}</p>
      <div role="group" aria-label={t("stamps.label")} className="flex flex-wrap gap-x-1.75 gap-y-2">
        {s.all.map((x) => <button key={stampText(x)} type="button" aria-pressed={s.has(x)} onClick={() => s.toggle(x)} className={cn(CHIP, s.has(x) && "bg-tone-ink text-[var(--tone-on)]")}>{stampText(x)}</button>)}
        <button type="button" onClick={s.startMaking} className={cn(CHIP, "gap-1.5 border-dashed")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M12 4v16M4 12h16" /></svg>{t("stamps.make")}</button>
      </div>
      {s.mine.length > 0 && <button type="button" className="quiet self-start" onClick={() => setTidying(true)}>{t("stamps.drawer")}</button>}
      <Dialog open={tidying} onClose={() => setTidying(false)} title={t("stamps.drawer")}>
        <p>{t("stamps.drawerText")}</p>
        <ErrorLine>{error}</ErrorLine>
        <ul>{s.mine.map((x) => (
          <li key={x.text} className="flex min-h-13 items-center justify-between gap-3 border-b-2 border-border"><b>{x.text}</b><button type="button" className="quiet" disabled={busy} aria-label={t("stamps.throw", { text: x.text })} onClick={() => void run(async () => { await api("DELETE", `/stamps/${encodeURIComponent(x.text)}`); await refresh(); })}>{t("common.remove")}</button></li>))}</ul>
      </Dialog>
    </div>
  );
}

/** One's own words on a stamp. They are free text, so they can be folded for the others like a line. */
export function MakeStamp({ s }: { s: Stamps }) {
  const text = s.draft ?? "";
  const [spoils, setSpoils] = useState(false);
  const submit = (e: FormEvent) => { e.preventDefault(); s.make({ text: text.trim().replace(/\s+/g, " "), spoils }); };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="own-stamp" className="font-bold">{t("stamps.what")}</label>
        <input id="own-stamp" autoFocus value={text} maxLength={STAMP_MAX} placeholder={t("stamps.example")} autoComplete="off" onChange={(e) => s.setDraft(e.target.value)} className="field min-h-13 border-b-3 border-tone-ink [--field:1.6875rem]" />
        <div className="flex justify-between gap-3 text-[0.9375rem]"><span>{t("stamps.kept")}. {!spoils && t("stamps.shared")}</span><span className="shrink-0">{t("log.left", { n: STAMP_MAX - text.length })}</span></div>
      </div>
      <Spoils on={spoils} onFlip={() => setSpoils(!spoils)} />
      <div className="flex flex-col gap-0.5"><button className="pill" disabled={!text.trim()}>{t("stamps.set")}</button><button type="button" className="quiet" onClick={() => s.setDraft(null)}>{t("stamps.undo")}</button></div>
    </form>
  );
}
