import { useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import { SLIP_MAX, type BookPage, type Slip } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { list, nameIn, nameOf, t } from "../i18n";
import { CloseIcon, ErrorLine, faceColor, Moment, Waiting } from "../ui/kit";
import { useDrag } from "../ui/drag";
import { useMe } from "../me";
import { shouldAskToKeep, type KeepState } from "./Keep";

const CHIPS = ["slip.chip.lost", "slip.chip.hooked", "slip.chip.scared", "slip.chip.wrong", "slip.chip.suspect"] as const;
const SPRING = "transform 350ms cubic-bezier(0.3, 1.35, 0.5, 1)";

/** "Vad tror du nu?": the open book, and a slip to lay on its page. */
export function SlipScreen() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const { data, error } = useQuery<BookPage>(`/books/${id}`);
  if (!data) return <Waiting error={error} />;
  const { book, mine } = data;
  const done = Number(params.get("klar"));
  // After a finished chapter the slip lies at its end; written in between, in the chapter one is reading.
  const pos = done || (book.chapters ? Math.min(book.chapters, (mine?.pos ?? 0) + 1) : mine?.pos ?? 0);
  const from = Number(params.get("fran") ?? pos - 1);
  return <Writing page={data} pos={pos} midway={!done} here={data.slips.filter((s) => !s.mine && !s.folded && s.text !== null && s.pos > from && s.pos <= pos)} />;
}

function Writing({ page, pos, midway, here }: { page: BookPage; pos: number; midway: boolean; here: Slip[] }) {
  const { book, mine } = page;
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [laid, setLaid] = useState<Slip | null>(null);
  const [spot, setSpot] = useState({ x: 56, y: 30 });
  const [over, setOver] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const { run, busy, error } = useAction();
  const me = useMe().data!;
  const has = text.trim().length > 0;
  const back = `/bok/${book.id}`;

  const lay = (x?: number, y?: number) => {
    const r = pageRef.current!.getBoundingClientRect();
    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    if (x !== undefined && y !== undefined) setSpot({ x: clamp(((x - r.left - 66) / r.width) * 100, 52, 59), y: clamp(((y - r.top - 20) / r.height) * 100, 9, 48) });
    void run(async () => { setLaid(await api<Slip>("POST", `/books/${book.id}/slips`, { text: text.trim(), pos })); void refresh(); });
  };
  const onPage = (x: number, y: number) => {
    const r = pageRef.current!.getBoundingClientRect();
    return x > r.left - 10 && x < r.right + 10 && y > r.top - 20 && y < r.bottom + 6;
  };
  const drag = useDrag(({ x, y }) => { setOver(false); if (!has || busy || !onPage(x, y)) return false; lay(x, y); return true; }, ({ x, y }) => setOver(has && onPage(x, y)));
  const fold = (folded: boolean) => void run(async () => { await api("PATCH", `/slips/${laid!.id}`, { folded }); setLaid({ ...laid!, folded }); void refresh(); });
  const takeBack = () => void run(async () => { await api("DELETE", `/slips/${laid!.id}`); setLaid(null); void refresh(); });

  const place = t(book.chapters ? "slip.chapter" : "slip.percent", { n: pos });
  const names = list([...new Set(here.map((s) => nameIn(s.by)))]);
  const shown = here.slice(0, 2);
  return (
    <Moment tone="tone-apricot" className="gap-3.5">
      <div className="flex min-h-12 items-center justify-between"><b>{place}</b><Link to={back} replace aria-label={t("common.close")} className="flex size-11 items-center justify-end"><CloseIcon /></Link></div>
      <h1 className="display text-[2.875rem]">{t(!laid ? "slip.title" : laid.folded ? "slip.folded" : "slip.stays")}</h1>
      <div ref={pageRef} className="relative aspect-[330/240] w-full text-dark">
        <OpenBook label={t("slip.book", { n: pos })} />
        {shown.map((s, i) => laid
          ? <div key={s.id} className="absolute left-[5%] w-[41%] px-2.5 py-2" style={{ top: `${9 + i * 37}%`, background: faceColor(s.by), transform: `rotate(${i ? 2 : -3}deg)` }}><p className={cn("line-clamp-4 leading-[1.13] font-medium", s.text!.length > 40 ? "text-[0.75rem]" : "text-[0.9375rem]")}>{s.text}</p><b className="text-[0.8125rem]">{nameOf(s.by)}</b></div>
          : <div key={s.id} role="img" aria-label={t("slip.from", { name: nameIn(s.by) })} className="absolute left-[7%] flex h-[29%] w-[36%] items-center justify-center text-[1.375rem] font-bold" style={{ top: `${15 + i * 35}%`, background: faceColor(s.by), transform: `rotate(${i ? 2 : -3}deg)` }}>{s.by.gone ? "–" : s.by.name[0].toUpperCase()}</div>)}
        {!laid && <div aria-hidden className={cn("absolute top-[29%] left-[55%] flex h-[40%] w-[37%] items-center justify-center border-2 border-dashed border-[#8a6a58] p-2 text-center text-[0.9375rem] leading-[1.15] text-cream-ink", over && "bg-mint")}>{t("slip.here")}</div>}
        {laid && !laid.folded && <div className="absolute min-h-[38%] w-[38%] -rotate-3 bg-pink px-2.5 py-2" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}><p className="text-[1.0625rem] leading-[1.1] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]" style={{ fontSize: text.length > 45 ? "0.8125rem" : undefined }}>{text}</p></div>}
        {laid?.folded && <svg viewBox="0 0 132 60" role="img" aria-label={t("slip.folded")} className="absolute w-[38%] -rotate-3" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}><path d="M0 0h132v60H0z" fill="var(--hot)" /><path d="M0 0h132v24L66 44 0 24z" fill="var(--pink)" /></svg>}
      </div>
      {!laid ? <>
        <div className="flex flex-1 flex-col gap-4 pt-1">
          <div className="relative z-10 bg-pink text-dark [--ring:var(--dark)]" style={{ transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(${drag.dragging ? -5 : -1.5}deg) scale(${drag.dragging ? Math.max(0.4, 1 - Math.max(0, -drag.dy) / 260) : 1})`, transition: drag.dragging ? "none" : SPRING }}>
            <button type="button" tabIndex={-1} aria-label={t("slip.dragLabel")} {...drag.handlers} className={cn("flex min-h-11.5 w-full touch-none items-center justify-between bg-hot px-4 text-[0.9375rem] font-bold select-none", drag.dragging ? "cursor-grabbing" : "cursor-grab")}>
              <span>{t(has ? "slip.drag" : "slip.yours")}</span>
              <svg width="26" height="12" viewBox="0 0 26 12" aria-hidden><path d="M0 2h26M0 10h26" stroke="currentColor" strokeWidth="2.4" /></svg>
            </button>
            <div className="px-4 pt-3 pb-2"><textarea ref={field} aria-label={t("slip.yours")} value={text} maxLength={SLIP_MAX} rows={text.length > 44 ? 4 : 2} onChange={(e) => setText(e.target.value.replace(/\n/g, " "))} placeholder={t("slip.placeholder")} className="field [--field:1.625rem]" /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            {CHIPS.map((c) => <button key={c} type="button" className="chip" onClick={() => {
              if (c === "slip.chip.suspect") { setText(`${t(c)} `); field.current?.focus(); } else setText(`${t(c)}.`);
            }}>{t(c)}{c === "slip.chip.suspect" && " …"}</button>)}
          </div>
          <ErrorLine>{error}</ErrorLine>
        </div>
        <div className="flex min-h-11 justify-between gap-3">
          {has && <button type="button" className="quiet" disabled={busy} onClick={() => lay()}>{t("slip.layIt")}</button>}
          <button type="button" className="quiet ml-auto" onClick={() => navigate(back, { replace: true })}>{t(midway ? "common.cancel" : "slip.skip")}</button>
        </div>
      </> : <>
        <div className="flex flex-1 flex-col gap-3 pt-2">
          <p role="status" className="text-lg leading-snug">{laid.folded ? t(mine?.again || mine?.status === "finished" ? "slip.foldedRead" : "slip.foldedText") : names ? t("slip.before", { names }) : t(page.readers.length ? "slip.first" : "slip.alone")}</p>
          <h2 className="subheading mt-2">{t("slip.who")}</h2>
          <div role="group" aria-label={t("slip.who")} className="flex flex-col gap-2">
            {([["slip.friends", false], ["slip.nobody", true]] as const).map(([label, folded]) => (
              <button key={label} type="button" aria-pressed={laid.folded === folded} disabled={busy} onClick={() => { if (laid.folded !== folded) fold(folded); }}
                className={cn("pill min-h-13 justify-start px-4.5 text-left text-base", laid.folded !== folded && "pill-line")}>{t(label)}</button>))}
          </div>
          <ErrorLine>{error}</ErrorLine>
        </div>
        <div className="flex flex-col gap-0.5">
          {shouldAskToKeep(me) && !laid.folded
            ? <Link to="/spara" replace state={{ to: back, slip: { title: `${t("slip.yours")}, ${place.toLowerCase()}`, text: text.trim() } } satisfies KeepState} className="pill pill-orange">{t("slip.readOn")}</Link>
            : <Link to={back} replace className="pill pill-orange">{t("slip.readOn")}</Link>}
          <button type="button" className="quiet" disabled={busy} onClick={takeBack}>{t("slip.takeBack")}</button>
        </div>
      </>}
    </Moment>
  );
}

function OpenBook({ label }: { label: string }) {
  return (
    <svg viewBox="0 0 330 240" role="img" aria-label={label} className="absolute inset-0 size-full">
      <path d="M8 26h314v202H8z" fill="var(--orange)" /><path d="M16 18c50-10 110-8 149 10v190c-39-18-99-20-149-10z" fill="#fff6ee" /><path d="M314 18c-50-10-110-8-149 10v190c39-18 99-20 149-10z" fill="#ffe9dc" />
      <path d="M165 28v190" stroke="#d9b9a6" strokeWidth="2" />
      <path fill="#cdbbaf" d="M36 48h106v5H36zM36 64h98v5H36zM36 80h110v5H36zM36 96h84v5H36zM36 120h108v5H36zM36 136h92v5H36zM36 152h104v5H36zM36 168h60v5H36zM188 40h106v5H188zM188 54h90v5H188zM188 184h60v5h-60z" />
    </svg>
  );
}
