import { useRef, useState, type PointerEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import { SLIP_MAX, type BookPage, type Slip } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { list, nameIn, nameOf, t } from "../i18n";
import { CloseIcon, ErrorLine, faceColor, Moment, Waiting } from "../ui/kit";
import { heldAt, heldStyle, useDrag, type Held } from "../ui/drag";
import { AskNumber } from "../ui/number";
import { clockText, useClock, useToday } from "../ui/today";
import { useMe } from "../me";
import { shouldAskToKeep, type KeepState } from "./Keep";

const CHIPS = ["slip.chip.lost", "slip.chip.hooked", "slip.chip.scared", "slip.chip.wrong", "slip.chip.suspect"] as const;
/** The slip on the page: its share of the book's width, and how it is turned. */
const WIDE = 0.38;
const LEANS = -3;
const CARD = -1.5;
const SPRING = "transform 350ms cubic-bezier(0.3, 1.35, 0.5, 1)";

/** "Vad tror du nu?": the open book, and a slip to lay on its page. */
export function SlipScreen() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const { data, error } = useQuery<BookPage>(`/books/${id}`);
  if (!data) return <Waiting error={error} />;
  const { book, mine } = data;
  const reading = params.get("las") === "1";
  const done = Number(params.get("klar"));
  // After a finished chapter the slip lies at its end; written in between, in the chapter one is reading.
  const pos = done || (book.chapters ? Math.min(book.chapters, (mine?.pos ?? 0) + 1) : mine?.pos ?? 0);
  const from = Number(params.get("fran") ?? pos - 1);
  return <Writing page={data} pos={pos} midway={!done} reading={reading} here={data.slips.filter((s) => !s.mine && !s.folded && s.text !== null && s.pos > from && s.pos <= pos)} />;
}

function Writing({ page, pos, midway, reading, here }: { page: BookPage; pos: number; midway: boolean; reading: boolean; here: Slip[] }) {
  const { book, mine } = page;
  const navigate = useNavigate();
  const [text, setText] = useState("");
  /** `id` is null while it is on its way to the server: it lies there from the moment one lets go. */
  const [laid, setLaid] = useState<{ id: number | null; folded: boolean } | null>(null);
  const [spot, setSpot] = useState({ x: 56, y: 30 });
  const [over, setOver] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const { run, busy, error } = useAction();
  const me = useMe().data!;
  const has = text.trim().length > 0;
  // From the clock, and back to it.
  const back = reading ? "/las" : `/bok/${book.id}`;

  /** Lets the slip lie where its corner is, but on the page, and not on somebody else's. */
  const put = (left: number, top: number) => {
    const r = pageRef.current!.getBoundingClientRect();
    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    setSpot({ x: clamp(((left - r.left) / r.width) * 100, here.length ? 50 : 4, 61), y: clamp(((top - r.top) / r.height) * 100, 8, 54) });
  };
  const lay = () => {
    if (busy) return;
    setLaid({ id: null, folded: false });
    void run(async () => { setLaid(await api<Slip>("POST", `/books/${book.id}/slips`, { text: text.trim(), pos })); void refresh(); }).then((ok) => { if (!ok) setLaid(null); });
  };
  const onPage = (x: number, y: number) => {
    const r = pageRef.current!.getBoundingClientRect();
    return x > r.left - 10 && x < r.right + 10 && y > r.top - 20 && y < r.bottom + 6;
  };
  const card = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const drag = useDrag(({ x, y }) => {
    setOver(false);
    if (!has || busy || !onPage(x, y)) return false;
    const wide = pageRef.current!.clientWidth * WIDE;
    const share = wide / card.current!.offsetWidth;
    put(x - (held?.originX ?? 0) * share, y - (held?.originY ?? 0) * share);
    lay();
    return true;
  }, ({ x, y }) => setOver(has && onPage(x, y)));
  const small = drag.dragging ? Math.max(0.4, 1 - Math.max(0, -drag.dy) / 260) : 1;
  // Once laid it can be moved, or pulled off the page again.
  const [lifted, setLifted] = useState<Held | null>(null);
  const lift = useDrag(({ x, y, dx, dy }) => {
    if (busy || Math.hypot(dx, dy) < 6) return false;
    if (!onPage(x, y)) { takeBack(); return true; }
    const r = pageRef.current!.getBoundingClientRect();
    put(r.left + (spot.x / 100) * r.width + dx, r.top + (spot.y / 100) * r.height + dy);
    return true;
  });
  const lying = {
    ref: paper, ...lift.handlers,
    onPointerDown: (e: PointerEvent<HTMLElement>) => { setLifted(heldAt(paper.current!, e.clientX, e.clientY, LEANS)); lift.handlers.onPointerDown(e); },
    className: cn("absolute z-10 w-[38%] touch-none select-none", lift.dragging ? "cursor-grabbing" : "cursor-grab"),
    style: { left: `${spot.x}%`, top: `${spot.y}%`, ...heldStyle(lifted, lift.dx, lift.dy, LEANS) },
  };
  const fold = (folded: boolean) => void run(async () => { await api("PATCH", `/slips/${laid!.id}`, { folded }); setLaid({ ...laid!, folded }); void refresh(); });
  function takeBack() {
    const was = laid;
    if (!was?.id || busy) return;
    setLaid(null);
    setHeld(null);
    setLifted(null);
    void run(async () => { await api("DELETE", `/slips/${was.id}`); void refresh(); }).then((ok) => { if (!ok) setLaid(was); });
  }

  const place = t(book.chapters ? "slip.chapter" : "slip.percent", { n: pos });
  const names = list([...new Set(here.map((s) => nameIn(s.by)))]);
  const shown = here.slice(0, 2);
  return (
    <Moment tone="tone-apricot" className="gap-3.5">
      <div className="flex min-h-12 items-center justify-between gap-3">{reading && !laid ? <NowAt page={page} pos={pos} place={place} /> : <b>{place}</b>}<Link to={back} replace aria-label={t("common.close")} className="flex size-11 items-center justify-end"><CloseIcon /></Link></div>
      <h1 className="display text-[2.875rem]">{t(!laid ? "slip.title" : laid.folded ? "slip.folded" : "slip.stays")}</h1>
      <div ref={pageRef} className="relative aspect-[330/240] w-full text-dark">
        <OpenBook label={t("slip.book", { n: pos })} />
        {shown.map((s, i) => laid
          ? <div key={s.id} className="absolute left-[5%] w-[41%] px-2.5 py-2" style={{ top: `${9 + i * 37}%`, background: faceColor(s.by), transform: `rotate(${i ? 2 : -3}deg)` }}><p className={cn("line-clamp-4 leading-[1.13] font-medium", s.text!.length > 40 ? "text-[0.75rem]" : "text-[0.9375rem]")}>{s.text}</p><b className="text-[0.8125rem]">{nameOf(s.by)}</b></div>
          : <div key={s.id} role="img" aria-label={t("slip.from", { name: nameIn(s.by) })} className="absolute left-[7%] flex h-[29%] w-[36%] items-center justify-center text-[1.375rem] font-bold" style={{ top: `${15 + i * 35}%`, background: faceColor(s.by), transform: `rotate(${i ? 2 : -3}deg)` }}>{s.by.gone ? "–" : s.by.name[0].toUpperCase()}</div>)}
        {!laid && <div aria-hidden className={cn("absolute top-[29%] left-[55%] flex h-[40%] w-[37%] items-center justify-center border-2 border-dashed border-[#8a6a58] p-2 text-center text-[0.9375rem] leading-[1.15] text-cream-ink", over && "bg-mint")}>{t("slip.here")}</div>}
        {laid && !laid.folded && <div {...lying}><div className="min-h-[5.7rem] bg-pink px-2.5 py-2"><p className="text-[1.0625rem] leading-[1.1] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]" style={{ fontSize: text.length > 45 ? "0.8125rem" : undefined }}>{text}</p></div></div>}
        {laid?.folded && <div {...lying}><svg viewBox="0 0 132 60" role="img" aria-label={t("slip.folded")} className="block w-full"><path d="M0 0h132v60H0z" fill="var(--hot)" /><path d="M0 0h132v24L66 44 0 24z" fill="var(--pink)" /></svg></div>}
      </div>
      {!laid ? <>
        <div className="flex flex-1 flex-col gap-4 pt-1">
          <div ref={card} className="relative z-10 bg-pink text-dark [--ring:var(--dark)]" style={{ ...heldStyle(held, drag.dx, drag.dy, drag.dragging ? CARD + (LEANS - CARD) * ((1 - small) / 0.6) : CARD, small), transition: drag.dragging ? "none" : SPRING }}>
            <button type="button" tabIndex={-1} aria-label={t("slip.dragLabel")} {...drag.handlers} onPointerDown={(e) => { setHeld(heldAt(card.current!, e.clientX, e.clientY, CARD)); drag.handlers.onPointerDown(e); }} className={cn("flex min-h-11.5 w-full touch-none items-center justify-between bg-hot px-4 text-[0.9375rem] font-bold select-none", drag.dragging ? "cursor-grabbing" : "cursor-grab")}>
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
          <p role="status" className="text-lg leading-snug">{laid.folded ? t(mine?.again || mine?.status === "finished" ? "slip.foldedRead" : "slip.foldedText") : names ? t("slip.before", { names }) : t(page.readers.length ? "slip.first" : "slip.alone")} {t("slip.pullOff")}</p>
          <h2 className="subheading mt-2">{t("slip.who")}</h2>
          <div role="group" aria-label={t("slip.who")} className="flex flex-col gap-2">
            {([["slip.friends", false], ["slip.nobody", true]] as const).map(([label, folded]) => (
              <button key={label} type="button" aria-pressed={laid.folded === folded} disabled={busy} onClick={() => { if (laid.folded !== folded) fold(folded); }}
                className={cn("pill min-h-13 justify-start px-4.5 text-left text-base", laid.folded !== folded && "pill-line")}>{t(label)}</button>))}
          </div>
          <ErrorLine>{error}</ErrorLine>
        </div>
        <div className="flex flex-col gap-0.5">
          {shouldAskToKeep(me) && !laid.folded && !reading
            ? <Link to="/spara" replace state={{ to: back, slip: { title: `${t("slip.yours")}, ${place.toLowerCase()}`, text: text.trim() } } satisfies KeepState} className="pill pill-orange">{t("slip.readOn")}</Link>
            : <Link to={back} replace className="pill pill-orange">{t("slip.readOn")}</Link>}
          <button type="button" className="quiet" disabled={busy} onClick={takeBack}>{t("slip.takeBack")}</button>
        </div>
      </>}
    </Moment>
  );
}

/** While the clock runs the bookmark is where it was before, and a slip laid there would be shown too early. So it can be moved here. */
function NowAt({ page: { book, mine }, pos, place }: { page: BookPage; pos: number; place: string }) {
  const { data } = useToday();
  const seconds = useClock(data);
  const [open, setOpen] = useState(false);
  const { run, error } = useAction();
  const at = data?.open?.place;
  const paged = at?.byPage && at.pages !== null && at.page !== null ? { page: at.page, pages: at.pages } : null;
  const full = book.chapters ?? 100;
  const save = (n: number) => void run(async () => {
    await (paged ? api("POST", `/books/${book.id}/page`, { page: n }) : api("POST", `/books/${book.id}/progress`, { pos: book.chapters ? n - 1 : n }));
    await refresh();
  });
  if (mine?.status !== "reading") return <b>{place}</b>;
  return (
    <div className="flex flex-col">
      <span className="flex items-baseline gap-3"><b>{paged ? t("slip.page", { n: paged.page }) : place}</b><button type="button" className="quiet -my-2.5" onClick={() => setOpen(true)}>{t("slip.where")}</button></span>
      {data?.open && <span className="text-[0.9375rem] tabular-nums">{data.open.since === null ? t("slip.clockPaused") : t("slip.clock", { time: clockText(data.seconds + seconds) })}</span>}
      <ErrorLine>{error}</ErrorLine>
      <AskNumber open={open} title={t(paged ? "slip.wherePage" : book.chapters ? "slip.whereChapter" : "slip.wherePercent")} start={paged ? paged.page : pos} least={paged || book.chapters ? 1 : 0} most={paged ? paged.pages - 1 : book.chapters ? full : full - 1} onClose={() => setOpen(false)} onSave={save} />
    </div>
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
