/** A list with places. Its owner drags a book by its lines, or taps them, or uses the arrow keys. */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { ListItem, ListPage } from "@/shared/api";
import { api, refresh, useAction } from "../api";
import { nameOf, t } from "../i18n";
import { Cover } from "./Cover";
import { ErrorLine } from "./kit";
import { useDrag } from "./drag";
import { moved, placeAt } from "./rank";

const ROW = 100;

export function Ranking({ list: l, busy, onRemove, onWhy }: { list: ListPage; busy: boolean; onRemove: (i: ListItem) => void; onWhy: (i: ListItem) => void }) {
  const [order, setOrder] = useState<number[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [held, setHeld] = useState<{ id: number; dy: number } | null>(null);
  const [said, setSaid] = useState("");
  const { run, error } = useAction();
  const saving = useRef(0);
  const ids = l.items.map((i) => i.id);
  // The order as it was just put, until the server has it; what has come or gone in the meantime is in it too.
  const now = order ? [...order.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.includes(id))] : ids;
  const from = held ? now.indexOf(held.id) : -1;
  const to = held ? placeAt(from, held.dy, ROW, now.length) : -1;

  const move = (item: ListItem, place: number) => {
    const next = moved(now, item.id, place);
    const n = next.indexOf(item.id);
    setSaid(t("list.moved", { title: item.book.title, n: n + 1 }));
    if (n === now.indexOf(item.id)) return;
    setOrder(next);
    const mine = ++saving.current;
    void run(async () => { await api("PUT", `/lists/${l.id}/order`, { items: next }); if (mine === saving.current) await refresh(); }).then(() => { if (mine === saving.current) setOrder(null); });
  };
  return (
    <>
      {l.mine && l.items.length > 1 && <p className="mb-2.5 text-muted-foreground">{t("list.how")}</p>}
      <ErrorLine>{error}</ErrorLine>
      <p role="status" className="sr-only">{said}</p>
      <ol className="relative" style={{ height: now.length * ROW }}>
        {now.map((id, n) => <li key={n} aria-hidden className={cn("absolute flex items-center font-bold tracking-[-0.06em]", n ? "text-[2.625rem]" : "text-[3.625rem] text-[light-dark(#c2410c,#ff6a2b)]", n >= 9 && "text-[2rem]")} style={{ top: n * ROW, height: ROW - 8 }}>{n + 1}</li>)}
        {/* In the order they were loaded, so that a book that is moved keeps its element, and the focus. */}
        {l.items.map((item) => {
          const at = now.indexOf(item.id);
          const mine = held?.id === item.id;
          const shift = !held || mine ? 0 : at > from && at <= to ? -1 : at < from && at >= to ? 1 : 0;
          return <Row key={item.id} item={item} place={at} total={now.length} owner={l.mine} busy={busy} open={open === item.id}
            y={mine ? at * ROW + held.dy : (at + shift) * ROW} held={mine} onHold={(dy) => setHeld(dy === null ? null : { id: item.id, dy })}
            onDrop={(dy) => { setHeld(null); setOpen(null); move(item, placeAt(at, dy, ROW, now.length)); }}
            onOpen={() => setOpen(open === item.id ? null : item.id)} onMove={(place) => move(item, place)} onRemove={() => onRemove(item)} onWhy={() => { setOpen(null); onWhy(item); }} />;
        })}
      </ol>
    </>
  );
}

function Row({ item, place, total, owner, busy, open, y, held, onHold, onDrop, onOpen, onMove, onRemove, onWhy }: {
  item: ListItem; place: number; total: number; owner: boolean; busy: boolean; open: boolean; y: number; held: boolean;
  onHold: (dy: number | null) => void; onDrop: (dy: number) => void; onOpen: () => void; onMove: (place: number) => void; onRemove: () => void; onWhy: () => void;
}) {
  const { book } = item;
  /** The page may scroll under the finger, so the way is counted from where on the page it began. */
  const start = useRef(0);
  const last = useRef(0);
  const dragged = useRef(false);
  const edge = useRef(0);
  const way = (dy: number) => dy + scrollY - start.current;
  const drag = useDrag(
    ({ dy }) => { edge.current = 0; onHold(null); if (dragged.current) onDrop(way(dy)); return true; },
    ({ y: at, dy }) => {
      last.current = dy;
      if (Math.abs(dy) > 6) dragged.current = true;
      edge.current = at < 90 ? -1 : at > innerHeight - 130 ? 1 : 0;
      if (dragged.current) onHold(way(dy));
    },
  );
  // Near the edge of the screen the page follows along, for lists longer than it.
  useEffect(() => {
    if (!held) return;
    const timer = setInterval(() => { if (edge.current) { scrollBy(0, edge.current * 9); onHold(last.current + scrollY - start.current); } }, 16);
    return () => clearInterval(timer);
  });
  /** The reason, and who wrote it when it is somebody else. */
  const said = [item.whyHeld ? t("verdicts.held") : item.why, !item.mine && item.by && nameOf(item.by)].filter(Boolean).join(" · ");
  const small = "min-h-11 rounded-full border-2 border-current px-2.5 text-[0.9375rem] font-bold disabled:opacity-40";
  const quiet = "min-h-10 whitespace-nowrap text-[0.9375rem] font-bold underline underline-offset-3";
  return (
    <li aria-setsize={total} aria-posinset={place + 1} className={cn("absolute top-0 right-0 left-13.5 grid items-center gap-3.5", owner ? "grid-cols-[54px_minmax(0,1fr)_46px]" : "grid-cols-[54px_minmax(0,1fr)]", open && "max-[374px]:grid-cols-[minmax(0,1fr)_46px]", (held || open) && "bg-muted", held && "z-10")}
      style={{ height: ROW - 8, transform: `translateY(${y}px)${held ? " rotate(-1.5deg)" : ""}`, transition: held ? "none" : "transform 250ms" }}>
      <Link to={`/bok/${book.id}`} tabIndex={-1} aria-hidden className={cn(open && "max-[374px]:hidden")}><Cover book={book} className="w-13.5" /></Link>
      {open ? <div className="flex flex-col">
        <div className="flex gap-1.5">
          <button type="button" className={small} disabled={place === 0} onClick={() => onMove(0)}>{t("list.top")}</button>
          <button type="button" className={small} disabled={place === 0} onClick={() => onMove(place - 1)}>{t("list.up")}</button>
          <button type="button" className={small} disabled={place === total - 1} onClick={() => onMove(place + 1)}>{t("list.down")}</button>
        </div>
        <div className="flex gap-x-4">{item.mine && <button type="button" className={quiet} onClick={onWhy}>{t(item.why ? "list.whyChange" : "list.whyWrite")}</button>}<button type="button" className={quiet} disabled={busy} onClick={onRemove}>{t("list.takeAway")}</button></div>
      </div> : <div className="min-w-0">
        <Link to={`/bok/${book.id}`} lang="sv" className="line-clamp-2 text-[1.1875rem] leading-[1.08] font-bold tracking-[-0.025em]">{book.title}</Link>
        {said && <p className="mt-0.5 line-clamp-2 text-[0.9375rem] leading-tight text-muted-foreground">{said}</p>}
        {!owner && item.mine && <button type="button" className={quiet} disabled={busy} onClick={onRemove}>{t("list.takeAway")}</button>}
      </div>}
      {owner && <button type="button" aria-label={t("list.move", { title: book.title, n: place + 1, total })} aria-expanded={open} {...drag.handlers}
        onPointerDown={(e) => { start.current = scrollY; last.current = 0; dragged.current = false; drag.handlers.onPointerDown(e); }}
        onPointerCancel={() => { edge.current = 0; drag.handlers.onPointerCancel(); onHold(null); }}
        onClick={() => { if (dragged.current) dragged.current = false; else onOpen(); }}
        onKeyDown={(e) => { dragged.current = false; if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); onMove(place + (e.key === "ArrowUp" ? -1 : 1)); } }}
        className={cn("flex h-17.5 w-11.5 touch-none items-center justify-center select-none", held ? "cursor-grabbing" : "cursor-grab")}>
        <svg width="24" height="14" viewBox="0 0 24 14" aria-hidden><path d="M0 2h24M0 12h24" stroke="currentColor" strokeWidth="2.6" /></svg>
      </button>}
    </li>
  );
}
