/** Somebody's page, and choosing the four books that are on one's own. */
import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { cn, Dialog } from "@homelab/ui";
import { FOUR, type BookBrief, type Person, type Profile, type ShelfBook, type Someone } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { owner, t } from "../i18n";
import { Back, ErrorLine, Face, Fold, Screen, Switch, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { useDrag } from "../ui/drag";
import { moved, placeAt } from "../ui/rank";
import { BookSearch } from "./Search";

export const FourCovers = ({ books }: { books: BookBrief[] }) => (
  <ul className="grid grid-cols-4 gap-2.25">{books.map((b) => <li key={b.id}><Link to={`/bok/${b.id}`} className="block"><Cover book={b} className="w-full" /></Link></li>)}</ul>
);

export function PersonPage() {
  const { id = "" } = useParams();
  const { data, error } = useQuery<Profile>(`/people/${id}`);
  if (!data) return <Waiting error={error} />;
  const { person, mine, four } = data;
  return (
    <Screen>
      <section className="tone-pink block-tone relative flex flex-col gap-4 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-6">
        <Fold size={84} />
        <Back />
        <h1 className="display flex items-end gap-3 pr-16 text-[3.125rem]"><Face person={person} size={52} onPink />{person.name}</h1>
      </section>
      <section className="flex flex-col gap-3.5 px-5 pt-7 pb-8">
        <div><h2 className="heading">{mine ? t("four.title") : t("four.of", { owner: owner(person.name) })}</h2><p className="mt-1">{four.length ? mine ? t("four.text") : t("four.textOf", { name: person.name }) : t("four.none")}</p></div>
        {four.length > 0 && <FourCovers books={four} />}
        {mine && <Link to="/fyra" className="pill pill-line">{t(four.length ? "four.change" : "four.choose")}</Link>}
      </section>
    </Screen>
  );
}

/** Four places. A book is dragged along the row, or tapped for buttons, or moved with the arrow keys. */
export function ChooseFour() {
  const id = useMe().data!.me!.id;
  const { data, error: failed } = useQuery<Profile>(`/people/${id}`);
  const [draft, setDraft] = useState<BookBrief[] | null>(null);
  const [open, setOpen] = useState<number | "new" | null>(null);
  const [held, setHeld] = useState<{ id: number; dx: number } | null>(null);
  const [said, setSaid] = useState("");
  const row = useRef<HTMLUListElement>(null);
  const saving = useRef(0);
  const { run, error } = useAction();
  if (!data) return <Waiting error={failed} />;
  // As it was just put, until the server has it.
  const books = draft ?? data.four;
  const save = (next: BookBrief[]) => {
    setDraft(next);
    const mine = ++saving.current;
    void run(async () => { await api("PUT", "/me/four", { books: next.map((b) => b.id) }); if (mine === saving.current) await refresh(); }).then(() => { if (mine === saving.current) setDraft(null); });
  };
  const move = (book: BookBrief, place: number) => {
    const ids = moved(books.map((b) => b.id), book.id, place);
    setSaid(t("four.moved", { title: book.title, n: ids.indexOf(book.id) + 1 }));
    if (ids.some((x, i) => x !== books[i].id)) save(ids.map((x) => books.find((b) => b.id === x)!));
  };
  const cell = () => (row.current ? (row.current.clientWidth + 9) / FOUR : 90);
  const from = held ? books.findIndex((b) => b.id === held.id) : -1;
  const to = held ? placeAt(from, held.dx, cell(), books.length) : -1;
  /** How far a book has to give way for the one that is held. */
  const shift = (i: number) => (from < 0 || i === from ? 0 : i > from && i <= to ? -cell() : i < from && i >= to ? cell() : 0);
  const tapped = books.find((b) => b.id === open);
  const at = tapped ? books.indexOf(tapped) : -1;
  return (
    <Screen className="gap-5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <div><Back /><h1 className="display mt-2 text-[2.875rem]">{t("four.title")}</h1><p className="mt-3 text-lg leading-snug">{t("four.text")}. {t("four.seen")}</p></div>
      <ul ref={row} className="grid grid-cols-4 gap-2.25">
        {books.map((b, i) => <Placed key={b.id} book={b} place={i} total={books.length} open={open === b.id} dx={held?.id === b.id ? held.dx : null} shift={shift(i)}
          onHold={(dx) => setHeld(dx === null ? null : { id: b.id, dx })} onDrop={(dx) => { setHeld(null); move(b, placeAt(i, dx, cell(), books.length)); }} onOpen={() => setOpen(open === b.id ? null : b.id)} onMove={(p) => move(b, p)} />)}
        {Array.from({ length: FOUR - books.length }, (_, i) => (
          <li key={`empty-${i}`}><button type="button" aria-label={t("four.place", { n: books.length + i + 1 })} aria-expanded={open === "new"} onClick={() => setOpen(open === "new" ? null : "new")} className="flex aspect-[2/3] w-full items-center justify-center rounded-[2px_5px_5px_2px] border-2 border-dashed border-muted-foreground">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M12 4v16M4 12h16" /></svg></button></li>))}
      </ul>
      <p role="status" className="sr-only">{said}</p>
      {books.length > 1 && !tapped && open !== "new" && <p className="text-muted-foreground">{t("four.how")}</p>}
      <ErrorLine>{error}</ErrorLine>
      {tapped && <div className="tone-mist block-tone flex flex-col gap-3 p-4.5">
        <b lang="sv" className="text-xl leading-tight tracking-[-0.02em]">{tapped.title}</b>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="pill pill-line pill-small" disabled={at === 0} onClick={() => move(tapped, at - 1)}>{t("four.left")}</button>
          <button type="button" className="pill pill-line pill-small" disabled={at === books.length - 1} onClick={() => move(tapped, at + 1)}>{t("four.right")}</button>
          <button type="button" className="quiet" onClick={() => { setOpen(null); save(books.filter((b) => b !== tapped)); }}>{t("list.takeAway")}</button>
        </div>
      </div>}
      {open === "new" && books.length < FOUR && <PickOne taken={books.map((b) => b.id)} onPick={(b) => { setOpen(null); save([...books, b]); }} />}
    </Screen>
  );
}

function Placed({ book, place, total, open, dx, shift, onHold, onDrop, onOpen, onMove }: {
  book: BookBrief; place: number; total: number; open: boolean; dx: number | null; shift: number; onHold: (dx: number | null) => void; onDrop: (dx: number) => void; onOpen: () => void; onMove: (place: number) => void;
}) {
  const dragged = useRef(false);
  const drag = useDrag(({ dx: by }) => { if (dragged.current) onDrop(by); else onHold(null); return true; }, ({ dx: by }) => { if (Math.abs(by) > 6) dragged.current = true; if (dragged.current) onHold(by); });
  return (
    <li className={cn(dx !== null && "relative z-10")} style={{ transform: dx !== null ? `translateX(${dx}px) rotate(-3deg)` : shift ? `translateX(${shift}px)` : undefined, transition: dx !== null ? "none" : "transform 200ms" }}>
      <button type="button" aria-label={t("four.book", { title: book.title, n: place + 1, total })} aria-expanded={open} {...drag.handlers}
        onPointerDown={(e) => { dragged.current = false; drag.handlers.onPointerDown(e); }}
        onPointerCancel={() => { drag.handlers.onPointerCancel(); onHold(null); }}
        onClick={() => { if (dragged.current) dragged.current = false; else onOpen(); }}
        onKeyDown={(e) => { dragged.current = false; if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); onMove(place + (e.key === "ArrowLeft" ? -1 : 1)); } }}
        className={cn("block w-full touch-pan-y select-none [&_img]:pointer-events-none", drag.dragging ? "cursor-grabbing" : "cursor-grab", open && "outline-3 outline-offset-2 outline-orange")}><Cover book={book} className="w-full" /></button>
    </li>
  );
}

/** One's own books first, the best ones before the others. */
function PickOne({ taken, onPick }: { taken: number[]; onPick: (b: BookBrief) => void }) {
  const { data } = useQuery<ShelfBook[]>("/shelf");
  const [search, setSearch] = useState(false);
  const { run, error } = useAction();
  const mine = (data ?? []).filter((s) => s.status === "finished" && !taken.includes(s.book.id)).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 12);
  // What is searched for may be new here, so its cover and title are asked for.
  const found = (id: number) => { if (!taken.includes(id)) void run(async () => onPick((await api<{ book: BookBrief }>("GET", `/books/${id}`)).book)); };
  return (
    <section className="flex flex-col gap-4">
      <h2 className="heading">{t("four.which")}</h2>
      {mine.length > 0 && <><b>{t("four.read")}</b><ul className="grid grid-cols-4 gap-2.25">{mine.map(({ book }) => <li key={book.id}><button type="button" aria-label={t("list.addOne", { title: book.title })} onClick={() => onPick(book)} className="block w-full"><Cover book={book} className="w-full" /></button></li>)}</ul></>}
      <ErrorLine>{error}</ErrorLine>
      {search || (data && !mine.length) ? <BookSearch onPick={found} /> : <button type="button" className="pill pill-line" onClick={() => setSearch(true)}>{t("four.another")}</button>}
    </section>
  );
}

/** For the admin: everybody, and the way out for somebody who shouldn't be here. */
export function EverybodyPage() {
  const { data, error } = useQuery<Someone[]>("/people");
  const [who, setWho] = useState<Person | null>(null);
  const [also, setAlso] = useState(false);
  const [said, setSaid] = useState("");
  const { run, busy, error: failed } = useAction();
  if (!data) return <Waiting error={error} />;
  const remove = () => void run(async () => { await api("POST", `/people/${who!.id}/remove`, { everything: also }); setSaid(t("people.gone", { name: who!.name })); setWho(null); await refresh(); });
  return (
    <Screen className="gap-4 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <div><Back /><h1 className="display mt-2 text-[2.875rem]">{t("people.title")}</h1><p className="mt-3">{t("people.text")}</p></div>
      <p role="status" className="font-bold empty:hidden">{said}</p>
      <ul>{data.map(({ person, clubs, me }) => (
        <li key={person.id} className="flex items-center gap-3 border-b-2 border-border py-2.5"><Face person={person} size={38} me={me} /><span className="min-w-0 flex-1"><b className="block">{person.name}</b><span className="text-[0.9375rem] text-muted-foreground">{clubs.length ? clubs.join(", ") : t("people.noClub")}</span></span>
          {!me && <button type="button" className="quiet" aria-label={t("people.remove", { name: person.name })} onClick={() => { setAlso(false); setWho(person); }}>{t("common.remove")}</button>}</li>))}
      </ul>
      <Dialog open={who !== null} onClose={() => setWho(null)} title={who ? t("people.removeTitle", { name: who.name }) : ""}>
        <div className="tone-page flex flex-col gap-3">
          <p>{t("people.removeText")}</p>
          {!also && <p>{t("people.keeps")}</p>}
          <Switch label={t("people.also")} text={t("people.alsoText")} on={also} onFlip={() => setAlso(!also)} />
          <ErrorLine>{failed}</ErrorLine>
          <button type="button" className="pill" disabled={busy} onClick={remove}>{t("people.yes")}</button>
          <button type="button" className="quiet" onClick={() => setWho(null)}>{t("common.cancel")}</button>
        </div>
      </Dialog>
    </Screen>
  );
}
