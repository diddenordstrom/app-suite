import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { SuiteLink, ThemePicker, SegmentedControl } from "@homelab/ui";
import type { GoalPage, Numbers, Profile, ShelfBook } from "@/shared/api";
import { api, forgetAll, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { lang, LANGS, setLang, t, tn } from "../i18n";
import { canUsePasskeys, hasFaceId, savePasskey } from "../passkey";
import { Ask, Bookmarks, ErrorLine, Face, Screen } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { useMyLibrary } from "../ui/library";
import { FourCovers } from "./People";
import { Count } from "./Diary";

export function MePage() {
  const data = useMe().data!;
  const me = data.me!;
  const out = async (path: string) => { await api("POST", path); forgetAll(); location.assign("/"); };
  return (
    <Screen className="gap-8 px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-8">
      <h1 className="display flex items-end gap-3 text-[3.125rem]"><Face person={me} size={52} />{me.name}</h1>
      <Mine />
      <section className="flex flex-col gap-3">
        <h2 className="heading">{t("me.clubs")}</h2>
        {data.clubs.map((c) => <Link key={c.id} to={`/klubb/${c.id}`} className="pill pill-line">{c.name}</Link>)}
        {data.mayStartClub ? <Link to="/ny-klubb" className="quiet">{t("club.new")}</Link> : <p>{t("welcome.outside")}</p>}
      </section>
      <Four id={me.id} />
      <Shelves />
      <Year />
      <section className="flex flex-col gap-3">
        <h2 className="heading">{t("loan.title")}</h2>
        <p>{t("loan.me")}</p>
        <Link to="/hos-mig" className="pill pill-line">{t("loan.title")}</Link>
      </section>
      <Library />
      {data.admin && <section className="flex flex-col gap-3">
        <h2 className="heading">{t("people.title")}</h2>
        <p>{t("people.me")}</p>
        <Link to="/folk" className="pill pill-line">{t("people.title")}</Link>
      </section>}
      {data.authMode !== "demo" && <section className="flex flex-col gap-3">
        <h2 className="heading">Audiobookshelf</h2>
        <p>{t("abs.me")}</p>
        <Link to="/lyssna" className="pill pill-line">{t(data.listens ? "abs.done" : "abs.connect")}</Link>
      </section>}
      <section className="flex flex-col gap-3">
        <h2 className="heading">Goodreads</h2>
        <p>{t("gr.me")}</p>
        <Link to="/goodreads" className="pill pill-line">{t("gr.title")}</Link>
      </section>
      {data.authMode !== "demo" && <>
      <section className="flex flex-col gap-3">
        <h2 className="heading">{t("me.find")}</h2>
        {canUsePasskeys() && <Keys count={data.passkeys} />}
        <SecretLink />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="heading">{t("me.yours")}</h2>
        <a href="/api/me/export" download="hundora.json" className="pill pill-line">{t("me.export")}</a>
        <Ask label={t("me.delete")} title={t("me.delete")} text={t("me.deleteText")} yes={t("me.deleteYes")} onYes={async () => { await api("DELETE", "/me"); forgetAll(); location.assign("/"); }} />
      </section>
      </>}
      <section className="flex flex-col gap-4">
        <h2 className="heading">{t("me.app")}</h2>
        <NameForm name={me.name} />
        <div><span className="mb-1 block font-bold">{t("settings.theme")}</span><ThemePicker className="flex w-full" /></div>
        <div><span className="mb-1 block font-bold">{t("settings.language")}</span><SegmentedControl className="flex w-full" value={lang} onChange={setLang} options={LANGS} aria-label={t("settings.language")} /></div>
        {data.authMode !== "demo" && (data.signedIn
          ? <button type="button" className="quiet" onClick={() => void out("/auth/logout")}>{t("me.adminOut")}</button>
          : <Ask label={t("me.forget")} title={t("me.forget")} text={t("me.forgetText")} yes={t("settings.signOut")} onYes={() => out("/me/forget")} />)}
        <SuiteLink />
      </section>
    </Screen>
  );
}

/** The numbers, and the way to what they count. */
function Mine() {
  const { data } = useQuery<Numbers>("/numbers");
  if (!data) return null;
  const rows = [["/statistik", "stat.title", null], ["/lasmal", "today.goal", null], ["/dagbok", "diary.title", data.times], ["/listor/want", "me.want", data.want], ["/listor", "lists.title", data.lists], ["/hjartan", "liked.title", data.hearts]] as const;
  return (
    <section className="tone-green block-tone flex flex-col gap-4 px-5 pt-5.5 pb-2">
      <Count of={data} />
      <ul>{rows.map(([to, title, n]) => <li key={to} className="border-t-2 border-mint/40"><Link to={to} className="flex min-h-13 items-center justify-between gap-3 text-lg font-bold"><span>{t(title)}</span>{n === null ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="m9 4 8 8-8 8" /></svg> : <span>{n}</span>}</Link></li>)}</ul>
    </section>
  );
}

function Four({ id }: { id: number }) {
  const { data } = useQuery<Profile>(`/people/${id}`);
  if (!data) return null;
  return (
    <section className="flex flex-col gap-3">
      <div><h2 className="heading">{t("four.title")}</h2><p className="mt-1">{t("four.text")}</p></div>
      {data.four.length > 0 && <FourCovers books={data.four} />}
      <Link to="/fyra" className={data.four.length ? "quiet self-start" : "pill pill-line"}>{t(data.four.length ? "four.change" : "four.choose")}</Link>
    </section>
  );
}

function Shelves() {
  const { data } = useQuery<ShelfBook[]>("/shelf");
  if (!data) return null;
  const rows = ([["reading", "me.reading"], ["finished", "me.finished"], ["want", "me.want"], ["given_up", "me.givenUp"]] as const).map(([status, title]) => ({ title: t(title), books: data.filter((b) => b.status === status) })).filter((r) => r.books.length);
  return (
    <section className="flex flex-col gap-5">
      <h2 className="heading">{t("me.shelf")}</h2>
      {!rows.length && <><p>{t("me.empty")}</p><Link to="/sok" className="pill pill-orange">{t("home.find")}</Link></>}
      {rows.map((r) => (
        <div key={r.title}>
          <h3 className="mb-2 font-bold">{r.title} <span className="font-medium text-muted-foreground">{r.books.length}</span></h3>
          <ul className="-mx-5 flex items-end gap-3 overflow-x-auto border-b-10 border-shelf px-5">{r.books.map((b) => (
            <li key={b.book.id} className="w-22 shrink-0"><Link to={`/bok/${b.book.id}`} aria-label={b.book.title} className="block focus-visible:-outline-offset-3">{b.rating !== null && <span className="flex pb-1"><Bookmarks rating={b.rating} /></span>}<Cover book={b.book} className="w-22 rounded-b-none" /></Link></li>))}</ul>
        </div>))}
    </section>
  );
}

function Library() {
  const mine = useMyLibrary();
  return (
    <section className="flex flex-col gap-3">
      <h2 className="heading">{t("lib.title")}</h2>
      <p>{mine ? mine.name : t("lib.me")}</p>
      <Link to="/bibliotek" className="pill pill-line">{t(mine ? "lib.change" : "lib.choose")}</Link>
    </section>
  );
}

function Year() {
  const { data } = useQuery<GoalPage>("/goals");
  if (!data) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="heading">{t("goal.title")}</h2>
      {data.target === null && <p>{t("goal.meNone")}</p>}
      <Link to="/mal" className="pill pill-line">{data.target === null ? t("goal.set") : `${t("goal.ofBooks", { count: data.books.length, target: data.target })} ${t("goal.booksYear", { year: data.year })}`}</Link>
    </section>
  );
}

function Keys({ count }: { count: number }) {
  const { run, busy, error } = useAction();
  return (
    <div className="flex flex-col gap-3">
      <p>{count ? tn("me.keys", count) : t("me.keysNone")}</p>
      <ErrorLine>{error}</ErrorLine>
      <button type="button" className={count ? "pill pill-line" : "pill pill-orange"} disabled={busy} onClick={() => void run(async () => { if (await savePasskey()) await refresh(); })}>{t(hasFaceId ? "keep.face" : "keep.key")}</button>
      {count > 0 && <Ask label={t("me.keyRemove")} title={t("me.keyRemove")} text={t("me.keyRemoveText")} yes={t("me.keyRemove")} onYes={async () => { for (const k of await api<{ id: string }[]>("GET", "/passkeys")) await api("DELETE", `/passkeys/${encodeURIComponent(k.id)}`); await refresh(); }} />}
    </div>
  );
}

function NameForm({ name: now }: { name: string }) {
  const [name, setName] = useState(now);
  const { run, busy, error } = useAction();
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api("PATCH", "/me", { name }); await refresh(); }); };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor="name" className="font-bold">{t("me.name")}</label>
      <input id="name" className="box" value={name} maxLength={30} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
      <ErrorLine>{error}</ErrorLine>
      {name.trim() && name.trim() !== now && <button className="pill tone-page" disabled={busy}>{t("common.save")}</button>}
    </form>
  );
}

export function SecretLink({ open = false }: { open?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { run, error } = useAction();
  const fetchLink = (method: string) => async () => { setUrl((await api<{ url: string }>(method, "/me/link")).url); setCopied(false); };
  useEffect(() => { if (open) void run(async () => { setUrl((await api<{ url: string }>("GET", "/me/link")).url); }); }, [open, run]);
  return (
    <div className="flex flex-col gap-3">
      <p>{t("me.linkText")}</p>
      {url ? <>
        <p className="border-2 border-dashed border-muted-foreground p-4 text-lg font-bold [overflow-wrap:anywhere]">{url}</p>
        <button type="button" className="pill tone-page" onClick={() => void run(async () => { await navigator.clipboard.writeText(url); setCopied(true); })}>{t(copied ? "common.copied" : "common.copy")}</button>
        <Ask label={t("me.linkNew")} title={t("me.linkNew")} text={t("me.linkNewText")} yes={t("me.linkNew")} onYes={fetchLink("POST")} />
      </> : <button type="button" className="pill pill-line" onClick={() => void run(fetchLink("GET"))}>{t("me.linkShow")}</button>}
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}
