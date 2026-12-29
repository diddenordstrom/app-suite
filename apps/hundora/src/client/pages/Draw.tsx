/** Drawing a book: a hand of cards face down, one is pulled up, and it says what to read. */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { BookBrief, ListPage } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { t, tn } from "../i18n";
import { Back, ErrorLine, Moment, Waiting } from "../ui/kit";
import { AboutBook, useAbout } from "../ui/about";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";
import { HAND, redrawsLeft, shuffled } from "../ui/deck";
import { useDrag } from "../ui/drag";
import { partText, placeIn, useSeries } from "../ui/series";

export function DrawPage() {
  const { data, error } = useQuery<ListPage>("/lists/want");
  if (!data) return <Waiting error={error} />;
  const books = data.items.map((i) => i.book);
  return books.length < 2
    ? <Moment tone="tone-pink"><Back /><h1 className="display text-[3.125rem]">{t("draw.title")}</h1><p className="text-lg">{t("draw.few")}</p><Link to="/sok" className="pill">{t("home.find")}</Link></Moment>
    : <Table books={books} />;
}

function Table({ books }: { books: BookBrief[] }) {
  // Shuffled once: which card is which is settled before anybody touches them.
  const [deck, setDeck] = useState(() => shuffled(books));
  const [drawn, setDrawn] = useState(0);
  const [book, setBook] = useState<BookBrief | null>(null);
  const hand = deck.slice(0, HAND);
  const draw = (b: BookBrief) => { setBook(b); setDrawn(drawn + 1); setDeck(deck.filter((x) => x.id !== b.id)); };
  if (book) return <Drawn key={book.id} book={book} left={redrawsLeft(books.length, drawn)} onAgain={() => { setDeck(shuffled(deck)); setBook(null); }} />;
  return (
    <Moment tone="tone-pink">
      <Back />
      <h1 className="display text-[3.125rem]">{t("draw.title")}</h1>
      <p className="text-lg leading-snug">{t("draw.text", { count: deck.length })}</p>
      <ul className="relative mx-auto mt-auto mb-10 h-88 w-full max-w-90">
        {hand.map((b, i) => <Card key={b.id} n={i + 1} total={hand.length} turn={i - (hand.length - 1) / 2} onDraw={() => draw(b)} />)}
      </ul>
    </Moment>
  );
}

const BACKS = ["var(--orange)", "var(--green)", "var(--dark)"];
/** Pulled up far enough it is drawn, else it slides back into the hand. */
const FAR = 70;
function Card({ n, total, turn, onDraw }: { n: number; total: number; turn: number; onDraw: () => void }) {
  const moved = useRef(false);
  const drag = useDrag(({ dy }) => { if (dy < -FAR) onDraw(); return true; }, ({ dx, dy }) => { if (Math.hypot(dx, dy) > 6) moved.current = true; });
  const step = Math.min(46, 200 / Math.max(1, total - 1));
  return (
    <li className="absolute bottom-0 left-1/2 -ml-18.5 w-37" style={{ zIndex: drag.dragging ? 20 : n, transformOrigin: "50% 130%", transform: `translate(${turn * step * 0.55 + drag.dx}px, ${drag.dy}px) rotate(${drag.dragging ? 0 : turn * 7}deg)`, transition: drag.dragging ? "none" : "transform 260ms cubic-bezier(0.3, 1.2, 0.5, 1)" }}>
      <button type="button" aria-label={t("draw.card", { n, total })} {...drag.handlers} onPointerDown={(e) => { moved.current = false; drag.handlers.onPointerDown(e); }} onClick={() => { if (!moved.current) onDraw(); }}
        onKeyDown={() => { moved.current = false; }} className={cn("block aspect-[2/3] w-full touch-none rounded-[2px_7px_7px_2px] border-2 border-white/70 select-none [--ring:var(--tone-ink)]", drag.dragging ? "cursor-grabbing" : "cursor-grab")} style={{ background: BACKS[n % 3] }}>
        <svg viewBox="0 0 100 150" aria-hidden className="block size-full"><path d="M62 0h38v38z" fill="var(--tone)" /><path d="M62 0v38h38z" fill="var(--apricot)" /><path d="M36 58h28v52l-14-11-14 11z" fill="var(--pink)" /></svg>
      </button>
    </li>
  );
}

function Drawn({ book, left, onAgain }: { book: BookBrief; left: number; onAgain: () => void }) {
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const about = useAbout(book.id);
  const place = placeIn(useSeries(book.id), book.id);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { scrollTo(0, 0); top.current?.focus({ preventScroll: true }); }, []);
  const read = () => void run(async () => { await api("PUT", `/books/${book.id}/reading`, { status: "reading" }); await refresh(); navigate(`/bok/${book.id}`, { replace: true }); });
  return (
    <Moment tone="tone-pink">
      <p className="pt-3 text-center text-lg font-bold">{t("draw.got")}</p>
      <div className="mx-auto w-46"><div className="turned"><Cover book={book} className="w-full" /></div></div>
      <div className="text-center">
        <h1 ref={top} tabIndex={-1} lang="sv" className="display outline-none" style={{ fontSize: titleSize(book.title, 46) }}>{book.title}</h1>
        <p className="mt-2">{book.author}{book.year ? `, ${book.year}` : ""}</p>
        {place && <p className="mt-0.5 text-[0.9375rem]">{partText(place)}</p>}
      </div>
      <div className="-mx-5"><AboutBook bookId={book.id} about={about} /></div>
      <div className="mt-auto flex flex-col gap-1">
        <ErrorLine>{error}</ErrorLine>
        {left === 0 && <p className="pb-2 text-center font-bold">{t("draw.last")}</p>}
        <button type="button" className="pill" disabled={busy} onClick={read}>{t("draw.yes")}</button>
        {left > 0 && <button type="button" className="quiet" disabled={busy} onClick={onAgain}>{tn("draw.again", left)}</button>}
        <button type="button" className="quiet" disabled={busy} onClick={() => navigate(-1)}>{t("draw.no")}</button>
      </div>
    </Moment>
  );
}
