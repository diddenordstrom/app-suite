/** "Var finns den?": the club's copies first, then what one's library says about today. */
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { LibraryAnswer, LibraryChoice, LibraryFound, LoanCard, OtherVersion } from "@/shared/api";
import { useAction, useQuery } from "../api";
import { useMe } from "../me";
import { inWords, locale, list, t, tn, upper, type MsgKey } from "../i18n";
import { ErrorLine } from "./kit";
import { holderOf, PersonFace, personName, useQueue } from "./loans";

export const useMyLibrary = () => useQuery<LibraryChoice | null>("/library").data;
/** Undefined while it is asked for. When not even this server answers, it is as if the library had said nothing. */
export function useLibraryAnswer(bookId: number, chosen: boolean) {
  const { data, error } = useQuery<LibraryAnswer | null>(chosen ? `/books/${bookId}/library` : null);
  return data ?? (error ? SILENT : data);
}
const SILENT: LibraryAnswer = { name: "", town: "", at: 0, link: null, direct: false, isbn: null, has: null, found: null };

const Books = () => <svg width="36" height="36" viewBox="0 0 30 30" aria-hidden><path d="M3 4h7v22H3zM12 4h6v22h-6z" fill="currentColor" /><path d="m19.5 6 5.6-1.4L30 24.6l-5.6 1.4z" fill="currentColor" /></svg>;
const Away = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden className="ml-2 shrink-0"><path d="M8 5h11v11M19 5 5 19" /></svg>;

function headline({ found, has }: LibraryAnswer): string {
  if (!found) return t(has === false ? "lib.hasNot" : "lib.silent");
  const all = found.in + found.out + found.away + found.stays;
  if (!all) return t("lib.otherOnly");
  if (found.in) return t(found.more ? "lib.inLeast" : "lib.in", { n: found.in });
  if (found.out === all && !found.more) return all === 1 ? t("lib.oneOut") : t("lib.allOut", { n: all });
  return t("lib.noneIn");
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => <li className="flex items-baseline justify-between gap-3 border-t-[1.5px] border-current/40 py-2.5"><span>{label}</span><b className="shrink-0">{children}</b></li>;
const howMany = (x: { in: number; out: number }) => [x.in > 0 && t("lib.nIn", { n: x.in }), x.out > 0 && tn("lib.nOut", x.out)].filter(Boolean).join(", ") || t("lib.noneIn").toLowerCase();

function Shelves({ found }: { found: LibraryFound }) {
  return (
    <ul>
      {found.languages.length > 1 && found.languages.map((l) => <Row key={l.language} label={t(`lib.${l.language}` as MsgKey)}>{howMany(l)}</Row>)}
      {found.places.map((p) => <Row key={p.place} label={p.place || t("lib.noPlace")}>{t("lib.nIn", { n: p.in })}</Row>)}
      {found.stays > 0 && <Row label={t("lib.stays")}>{found.stays}</Row>}
      {found.out > 0 && found.in > 0 && <Row label={t("lib.out")}>{found.out}</Row>}
    </ul>
  );
}

/** What the library says, with the way there. Everything about loans happens at the library. */
export function LibraryCard({ answer, title }: { answer: LibraryAnswer; title: string }) {
  const { found, link, direct, isbn } = answer;
  const [open, setOpen] = useState(false);
  const some = !!found?.in;
  const shelves = !!found && found.in + found.stays > 0;
  return (
    <article className={cn("block-tone flex flex-col gap-3 px-4.5 pt-4", shelves ? "pb-2" : "pb-4.5", some ? "tone-mint" : "tone-mist")}>
      <div className="flex items-center gap-3.25"><span className="flex w-11 shrink-0 justify-center"><Books /></span><div className="leading-tight"><b className="text-[1.4375rem] leading-tight tracking-[-0.03em]">{headline(answer)}</b><p>{answer.name}</p></div></div>
      {found && !shelves && found.languages.length > 1 && <Shelves found={found} />}
      {link && <a href={link} target="_blank" rel="noreferrer noopener" className="pill">{t(!direct ? "lib.site" : some ? "lib.reserve" : found?.out ? "lib.queue" : "lib.look")}<Away /><span className="sr-only">, {t("reviews.newTab")}</span></a>}
      {link && !direct && answer.has !== false && <TakeAlong text={isbn ?? title} isbn={!!isbn} />}
      {shelves && <div>{open && <Shelves found={found} />}<button type="button" aria-expanded={open} className="quiet" onClick={() => setOpen(!open)}>{t(open ? "lib.hideShelves" : "lib.shelves")}</button></div>}
    </article>
  );
}

/** What to look for, when the library's page can't be opened at the book. */
function TakeAlong({ text, isbn }: { text: string; isbn: boolean }) {
  const [copied, setCopied] = useState(false);
  const { run } = useAction();
  return (
    <p className="flex flex-wrap items-center gap-x-3"><span>{t("lib.lookFor")} <b className="select-all">{isbn ? `ISBN ${text}` : text}</b></span>
      <button type="button" className="quiet" onClick={() => void run(async () => { await navigator.clipboard.writeText(text); setCopied(true); })}>{t(copied ? "common.copied" : "common.copy")}</button></p>
  );
}

const names = new Intl.DisplayNames([locale], { type: "language", fallback: "none" });
/** Libris' codes are three letters, and a few of them aren't those that the phone knows. */
const languageName = (code: string) => { try { return names.of(code) ?? null; } catch { return null; } };

function Version({ v, too }: { v: OtherVersion; too: boolean }) {
  const [open, setOpen] = useState(false);
  const languages = v.kind === "easy" && v.languages.join() === "swe" ? [] : v.languages.map(languageName).filter((n) => n !== null);
  const about = [v.editions > 1 && t("lib.editions", { n: inWords(v.editions) }), v.pages && t("lib.pages", { n: v.pages }), v.by && t("lib.by", { name: v.by }), languages.length > 0 && t("lib.inLang", { languages: list(languages) })].filter(Boolean).join(", ");
  return (
    <div className="border-2 border-dashed border-muted-foreground px-4.5 pt-3 pb-1.5">
      <b className="block">{t(`lib.v.${v.kind}` as MsgKey, { too: too ? t("lib.too") : "" })}</b>
      {open && <p className="mt-1">{about && `${upper(about)}. `}{v.in ? `${upper(howMany(v))}.` : t("lib.noneOfThem")}</p>}
      <button type="button" aria-expanded={open} className="quiet" onClick={() => setOpen(!open)}>{t(open ? "lib.hideIt" : "lib.showIt")}</button>
    </div>
  );
}

const checked = (at: number) => { const n = Math.floor((Date.now() - at) / 60_000); return n < 1 ? t("lib.now") : tn("lib.ago", n); };

/** A copy in the club, as a card of its own. */
function InClub({ card }: { card: LoanCard }) {
  const me = useMe().data!.me!.id;
  const { put, busy, error } = useQueue(card);
  const at = holderOf(card);
  const waits = card.queue.some((p) => p.id === me);
  const others = card.queue.filter((p) => p.id !== me);
  const line = [others[0] && t("loan.next", { name: others[0].name }), waits && (others.length ? t("loan.thenYou") : null)].filter(Boolean).join(", ") || (waits ? t("loan.waiting") : t("loan.noNext"));
  return (
    <article className="tone-pink block-tone flex flex-col gap-3 px-4.5 py-4">
      <Link to={`/lanekort/${card.id}`} className="flex items-center gap-3.25"><PersonFace person={at} size={44} /><span className="leading-tight"><b className="block text-[1.4375rem] tracking-[-0.03em]">{card.here ? t("loan.atMe") : t("loan.at2", { name: personName(at) })}</b>{line}</span></Link>
      <ErrorLine>{error}</ErrorLine>
      {card.mayQueue && !card.own ? <button type="button" className="pill" disabled={busy} onClick={() => put(true)}>{t("loan.want")}</button> : <Link to={`/lanekort/${card.id}`} className="pill pill-line">{t("loan.see")}</Link>}
    </article>
  );
}

/** Everything about where a book is. Nothing at all for somebody with neither a library nor a club that lends. */
export function WhereIsIt({ bookId, title, loans, bare }: { bookId: number; title: string; loans: LoanCard[]; /** Without the heading, and what one doesn't have. */ bare?: boolean }) {
  const mine = useMyLibrary();
  const answer = useLibraryAnswer(bookId, !!mine);
  const clubs = useMe().data!.clubs.length > 0;
  if (!loans.length && !mine) return null;
  const main = answer?.found ? answer.found.in + answer.found.out + answer.found.away + answer.found.stays > 0 : false;
  return (
    <section className={cn("flex flex-col gap-3.5 px-5", bare ? "pt-5" : "pt-8")}>
      {!bare && <h2 className="heading">{t("lib.where")}</h2>}
      {loans.map((l) => <InClub key={l.id} card={l} />)}
      {mine && (answer ? <LibraryCard answer={answer} title={title} /> : <p role="status" className="tone-mist block-tone flex items-center gap-3.25 px-4.5 py-4"><span className="flex w-11 shrink-0 justify-center"><Books /></span>{t("lib.asking")}</p>)}
      {!bare && !loans.length && clubs && <><p>{t("loan.nowhere")}.</p><Link to={`/hos-mig/ny?bok=${bookId}`} className="pill pill-line">{t("lib.haveHere")}</Link></>}
      {answer?.found?.versions.map((v) => <Version key={v.kind} v={v} too={main} />)}
      {answer?.found && <p className="text-[0.9375rem] text-muted-foreground">{checked(answer.at)}</p>}
    </section>
  );
}
