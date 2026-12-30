/** The end of a book, slow or quick: one puts it on the shelf oneself. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@homelab/ui";
import type { BookPage, Ending } from "@/shared/api";
import { t } from "../i18n";
import { BigSpine, BooksBeside, InTheYear, openedText } from "./closing";
import { heldAt, heldStyle, useDrag, type Held } from "./drag";
import { calm } from "./grip";
import { Face } from "./kit";
import { NextPart } from "./series";

const SPRING = "transform 450ms cubic-bezier(0.3, 1.35, 0.5, 1)";
const LEANS = -9;

export function Shelf({ page, rating, ending, onLeave, title, more }: { page: BookPage; rating: number; ending: Ending | undefined; onLeave: (to: string) => void; title: (s: string) => ReactNode; more: ReactNode }) {
  const { book } = page;
  const DOWN = 252;
  const [placed, setPlaced] = useState(false);
  const [near, setNear] = useState(false);
  // The book is seen landing on the shelf before the whole year's takes its place.
  const [landed, setLanded] = useState(false);
  useEffect(() => { if (!placed) return; const timer = setTimeout(() => setLanded(true), calm() ? 0 : 1100); return () => clearTimeout(timer); }, [placed]);
  const away = (p: { dx: number; dy: number }) => Math.hypot(p.dx, DOWN + p.dy);
  const drag = useDrag((p) => { setNear(false); if (placed || away(p) >= 70) return false; setPlaced(true); return true; }, (p) => setNear(away(p) < 70));
  // The point one holds stays under the finger while the book straightens up.
  const [held, setHeld] = useState<Held | null>(null);
  const grab = useRef<HTMLButtonElement>(null);
  const x = placed ? 0 : drag.dx;
  const y = placed ? 0 : DOWN + drag.dy;
  const tilt = placed ? 0 : LEANS * Math.min(1, Math.hypot(x, y) / DOWN);
  const people = ending?.opened.people ?? [];
  return (
    <>
      <div className="flex flex-1 flex-col gap-4.5">
        <div role="status">{title(t(placed ? "ritual.there" : "ritual.shelve"))}</div>
        {landed && ending?.year ? <InTheYear year={ending.year} /> : <div className="flex min-h-[266px] flex-col justify-end pt-6.5">
          <BooksBeside titles={ending?.shelf ?? []}>
            <div className="relative z-10 h-[206px] w-[54px] shrink-0">
              {!placed && <span aria-hidden className={cn("absolute inset-0 rounded-t-[3px] border-2 border-b-0 border-dashed border-mint", near && "bg-pink")} />}
              <button type="button" aria-label={t("ritual.bookLabel", { title: book.title })} ref={grab} disabled={placed} {...drag.handlers} onPointerDown={(e) => { setHeld(heldAt(grab.current!, e.clientX, e.clientY, LEANS)); drag.handlers.onPointerDown(e); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPlaced(true); } }}
                className={cn("absolute inset-0 touch-none select-none", !placed && (drag.dragging ? "cursor-grabbing" : "cursor-grab"))}
                style={{ ...heldStyle(placed ? null : held, x, y, tilt), transition: drag.dragging ? "none" : SPRING }}><BigSpine title={book.title} rating={rating} /></button>
            </div>
          </BooksBeside>
        </div>}
        {placed && ending?.next && <NextPart next={ending.next} />}
        {placed && !!ending?.opened.count && <div className="flex items-center gap-3"><span className="flex">{people.slice(0, 3).map((p) => <span key={p.id} className="-mr-2 flex"><Face person={p} size={38} /></span>)}</span><p className="ml-2 text-lg leading-tight"><b>{t("log.opened")}</b> {openedText(ending.opened)}</p></div>}
      </div>
      <div className="flex flex-col gap-1">
        {placed ? <>
          <button type="button" className="pill pill-pink" onClick={() => onLeave(`/bok/${book.id}`)}>{t(ending?.opened.count ? "ritual.readEnd" : "log.toBook")}</button>
          {more}
        </> : <>
          <p className="mb-1.5 text-center text-lg">{t("ritual.dragBook")}</p>
          <button type="button" className="quiet" onClick={() => setPlaced(true)}>{t("ritual.shelveIt")}</button>
        </>}
      </div>
    </>
  );
}
