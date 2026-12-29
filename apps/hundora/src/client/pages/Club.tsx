import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Dialog } from "@homelab/ui";
import type { Club, Lists, Meeting as MeetingInfo } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { dayMonth, list, month, t, tn, todayIso, weekday } from "../i18n";
import { Ask, Back, ErrorLine, Face, Faces, Fold, Moment, Screen, share, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";
import { ListCard } from "./Lists";
import { Together as Goal } from "./Goal";

export function ClubPage() {
  const { id = "" } = useParams();
  const { data: club, error } = useQuery<Club>(`/clubs/${id}`);
  const me = useMe().data!.me!;
  if (!club) return <Waiting error={error} />;
  return (
    <Screen>
      <section className="tone-green block-tone relative flex flex-col gap-4 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-6">
        <Fold size={84} />
        <Back />
        <h1 lang="sv" className="display beside-fold" style={{ fontSize: titleSize(club.name, 54) }}>{club.name}</h1>
        <div className="flex items-center justify-between gap-3.5"><Faces people={club.members} /><InviteButton club={club} /></div>
      </section>
      {club.pick && <Together club={club} me={me.id} />}
      <Meeting club={club} me={me.id} />
      <Turns club={club} me={me.id} />
      <ClubLists id={club.id} />
      <Year club={club} />
      <section className="px-5 pt-7.5"><h2 className="heading">{t("talk.title")}</h2><Link to="/snacket" className="pill pill-line mt-3">{t("talk.see")}</Link></section>
      <Upkeep club={club} me={me.id} />
    </Screen>
  );
}

function InviteButton({ club }: { club: Club }) {
  const [copied, setCopied] = useState(false);
  const { run, error } = useAction();
  if (copied) return <span role="status" className="pill pill-pink pill-small">{t("club.copied")}</span>;
  return (
    <span className="flex flex-col items-end gap-1">
      <button type="button" className="pill pill-line pill-small" onClick={() => void run(async () => {
        if (await share(club.inviteUrl, t("club.inviteText", { club: club.name }))) { setCopied(true); setTimeout(() => setCopied(false), 4000); }
      })}>{t("club.invite")}</button>
      {/* Where copying isn't allowed the link itself is still there to take. */}
      {error && <input readOnly value={club.inviteUrl} aria-label={t("settings.inviteLink")} onFocus={(e) => e.target.select()} className="box" />}
    </span>
  );
}

/** The month's book and how far everybody has come in it. */
function Together({ club, me }: { club: Club; me: number }) {
  const { pick, progress, meeting } = club;
  const { book } = pick!;
  const readTo = meeting?.readTo ?? null;
  const full = book.chapters ? Math.max(1, Math.min(book.chapters, Math.ceil(Math.max(readTo ?? 0, ...progress.map((p) => p.pos), 5) * 1.08))) : 100;
  const share = (n: number) => Math.min(1, n / full);
  return (
    <section className="tone-pink block-tone flex flex-col gap-4.5 px-5 pt-6 pb-6.5">
      <Link to={`/bok/${book.id}`} className="grid grid-cols-[92px_minmax(0,1fr)] items-end gap-4"><Cover book={book} className="w-[92px]" /><div><b>{t("club.monthBook")}</b><p className="mt-1.5 text-3xl leading-[0.98] font-bold tracking-[-0.04em]">{book.title}</p></div></Link>
      <div className="relative flex flex-col gap-2">
        {readTo !== null && <b className="mr-9 ml-[42px] flex text-[0.9375rem]"><span className="text-right" style={{ width: `max(${share(readTo) * 100}%, 8.5rem)` }}>{t("club.toMeeting", { n: book.chapters ? readTo : `${readTo} %` })}</span></b>}
        {progress.map(({ person, pos, done }) => { const mine = person.id === me; return (
          <div key={person.id} className="grid grid-cols-[32px_minmax(0,1fr)_26px] items-center gap-2.5">
            <Face person={person} me={mine} onPink /><span className="sr-only">{mine ? t("club.you") : person.name}</span>
            <div aria-hidden className="h-4 bg-[light-dark(#ffe3ec,#6a344f)]">{pos > 0 && <div className="flap h-4" style={{ width: `${share(pos) * 100}%`, minWidth: 12, background: mine ? "var(--orange)" : "light-dark(#0c231b, #d98aac)" }} />}</div>
            <b className="text-right">{done ? <svg width="16" height="20" viewBox="0 0 9 17" role="img" aria-label={t("book.read")} className="ml-auto"><path d="M0 0h9v17l-4.5-3.6L0 17z" fill="currentColor" /></svg> : pos}</b>
          </div>); })}
        {readTo !== null && <div aria-hidden className="absolute top-6 bottom-0 border-l-2 border-dashed border-tone-ink" style={{ left: `calc(42px + (100% - 78px) * ${share(readTo)})` }} />}
      </div>
      <Link to={`/klubb/${club.id}/bok/${pick!.month}`} className="flex min-h-11 items-center text-[0.9375rem]"><span>{t("ways.count", { n: club.got, total: club.members.length })}. <b className="underline underline-offset-3">{t("ways.how")}</b></span></Link>
    </section>
  );
}

function Meeting({ club, me }: { club: Club; me: number }) {
  const m = club.meeting;
  const [setting, setSetting] = useState(false);
  const { run, busy, error } = useAction();
  const coming = m?.coming.some((p) => p.id === me) ?? false;
  const answer = () => void run(async () => { await api("PUT", `/clubs/${club.id}/meeting/${m!.id}/coming`, { coming: !coming }); await refresh(); });
  const chapters = !!club.pick?.book.chapters;
  return (
    <section className="flex flex-col gap-3 px-5 pt-7">
      <h2 className="heading">{t("club.next")}</h2>
      {m ? <>
        <div className="tone-mist block-tone grid grid-cols-[66px_minmax(0,1fr)] items-center gap-4 px-4.5 py-4">
          <div className="text-center"><div className="text-[2.875rem] leading-[0.9] font-bold tracking-[-0.05em]">{Number(m.date.slice(8))}</div><b>{month(m.date.slice(0, 7))}</b></div>
          <div><b className="text-xl leading-tight tracking-[-0.02em]">{[weekday(m.date), m.place && m.place.charAt(0).toLowerCase() + m.place.slice(1)].filter(Boolean).join(", ")}</b>
            <p className="mt-1">{m.readTo !== null && <>{t(chapters ? "meet.readToText" : "meet.readToTextPercent", { n: m.readTo })} </>}{m.coming.length ? tn("meet.coming", m.coming.length, { names: list(m.coming.map((p) => (p.id === me ? t("club.you") : p.name))) }) : t("meet.nobody")}</p></div>
        </div>
        <ErrorLine>{error}</ErrorLine>
        {!coming && <button type="button" className="pill tone-page" disabled={busy} onClick={answer}>{t("meet.come")}</button>}
        <div className="flex flex-wrap justify-center gap-x-5.5">{coming && <button type="button" className="quiet" disabled={busy} onClick={answer}>{t("meet.dont")}</button>}<button type="button" className="quiet" onClick={() => setSetting(true)}>{t("meet.change")}</button></div>
      </> : <><p>{t("meet.none")}</p><button type="button" className="pill pill-line" onClick={() => setSetting(true)}>{t("meet.set")}</button></>}
      <Dialog open={setting} onClose={() => setSetting(false)} title={t(m ? "club.next" : "meet.set")}>{setting && <SetMeeting club={club} now={m} chapters={chapters} onDone={() => setSetting(false)} />}</Dialog>
    </section>
  );
}

function SetMeeting({ club, now, chapters, onDone }: { club: Club; now: MeetingInfo | null; chapters: boolean; onDone: () => void }) {
  const [date, setDate] = useState(now?.date ?? "");
  const [place, setPlace] = useState(now?.place ?? "");
  const [readTo, setReadTo] = useState(now?.readTo ? String(now.readTo) : "");
  const { run, busy, error } = useAction();
  const save = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api("PUT", `/clubs/${club.id}/meeting`, { date, place, readTo: Number(readTo) || null }); await refresh(); }).then((ok) => { if (ok) onDone(); }); };
  return (
    <form onSubmit={save} className="tone-page flex flex-col gap-3">
      <label className="flex flex-col gap-1 font-bold">{t("meet.day")}<input type="date" required className="box" min={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      {date && <p className="-mt-1">{weekday(date)} {dayMonth(date)}</p>}
      <label className="flex flex-col gap-1 font-bold">{t("meet.place")}<input className="box" value={place} maxLength={60} placeholder={t("meet.placeExample")} onChange={(e) => setPlace(e.target.value)} /></label>
      {club.pick && <label className="flex flex-col gap-1 font-bold">{t(chapters ? "meet.readTo" : "meet.readToPercent")}<input className="box" inputMode="numeric" value={readTo} onChange={(e) => setReadTo(e.target.value.replace(/\D/g, "").slice(0, 3))} /></label>}
      <ErrorLine>{error}</ErrorLine>
      <button className="pill" disabled={busy || !date}>{t("common.save")}</button>
      {now && <Ask label={t("meet.cancel")} title={t("meet.cancel")} text={t("meet.cancelText")} yes={t("meet.cancel")} onYes={async () => { await api("DELETE", `/clubs/${club.id}/meeting`); await refresh(); onDone(); }} />}
    </form>
  );
}

function Turns({ club, me }: { club: Club; me: number }) {
  return (
    <section className="px-5 pt-7.5">
      <h2 className="heading">{t("club.whose")}</h2>
      <ul className="mt-2">
        {club.turns.map((turn, i) => {
          const mine = turn.person.id === me;
          const choose = mine || club.host;
          const note = turn.book ? t("club.chose", { title: turn.book.title }) : i === 0 ? t(mine ? "club.youNext" : "club.thinking") : mine ? t("club.youLater") : null;
          return (
            <li key={turn.person.id} className="grid grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-3 border-b-2 border-border py-2.5">
              <Face person={turn.person} size={38} me={mine} />
              <div><Link to={`/lasare/${turn.person.id}`} className="font-bold">{mine ? t("club.you") : turn.person.name}</Link>{note && <><br />{turn.book ? <Link to={`/klubb/${club.id}/bok/${turn.month}`} className="text-muted-foreground underline decoration-dotted underline-offset-3">{note}</Link> : <span className="text-muted-foreground">{note}</span>}</>}{choose && (mine || i === 0) && <><br /><Link to={`/klubb/${club.id}/valj/${turn.month}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-3">{t(turn.book ? "pick.change" : "pick.choose")}</Link></>}</div>
              <span>{month(turn.month)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What the club is going for together, and the shelves its members show. */
function Year({ club }: { club: Club }) {
  return (
    <section className="flex flex-col gap-3 px-5 pt-7.5">
      <h2 className="heading">{t(club.shelves.length ? "goal.clubShelves" : "goal.title")}</h2>
      {club.shelves.length > 0 && <ul>{club.shelves.map((s) => (
        <li key={s.person.id} className="border-b-2 border-border"><Link to={`/hylla/${s.person.id}/${s.year}`} className="flex min-h-13 items-center gap-3"><Face person={s.person} /><b className="flex-1">{s.person.name}</b><span>{t("goal.ofBooks", { count: s.count, target: s.target })}</span></Link></li>))}</ul>}
      <Goal club={club} goal={club.goal} year={Number(todayIso().slice(0, 4))} members={club.members.length} open />
    </section>
  );
}

/** "Nästa bok?" and what else the club sees. */
function ClubLists({ id }: { id: number }) {
  const here = useQuery<Lists>("/lists").data?.clubs.filter((l) => l.club?.id === id) ?? [];
  if (!here.length) return null;
  return <section className="flex flex-col gap-3.5 px-5 pt-7.5"><h2 className="heading">{t("lists.title")}</h2>{here.map((l) => <ListCard key={l.id} list={l} inClub />)}</section>;
}

function Upkeep({ club, me }: { club: Club; me: number }) {
  const navigate = useNavigate();
  const [people, setPeople] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(club.name);
  const { run, busy, error } = useAction();
  const change = (method: string, path: string, body?: unknown) => async () => { await api(method, `/clubs/${club.id}${path}`, body); await refresh(); };
  return (
    <section className="flex flex-wrap justify-center gap-x-5.5 gap-y-1 px-5 pt-5 pb-7">
      <Ask label={t("club.newLink")} title={t("club.newLink")} text={t("club.newLinkText")} yes={t("club.newLinkYes")} onYes={change("POST", "/link")} />
      <button type="button" className="quiet" onClick={() => setNaming(true)}>{t("club.rename")}</button>
      {club.host && club.members.length > 1 && <button type="button" className="quiet" onClick={() => setPeople(true)}>{t("club.people")}</button>}
      <Ask label={t("club.leave")} title={t("club.leave")} text={t("club.leaveText")} yes={t("club.leaveYes")}
        onYes={async () => { await api("POST", `/clubs/${club.id}/leave`); navigate("/", { replace: true }); await refresh(); }} />
      <Dialog open={people} onClose={() => setPeople(false)} title={t("club.people")}>
        <p className="mb-2">{t("club.peopleText")}</p>
        <ul>{club.members.filter((m) => m.id !== me).map((m) => (
          <li key={m.id} className="flex items-center gap-3 border-b-2 border-border py-2"><Face person={m} /><b className="flex-1">{m.name}</b>
            <Ask label={<span aria-label={t("club.remove", { name: m.name })}>{t("common.remove")}</span>} title={t("club.removeYes", { name: m.name })} text={t("club.peopleText")} yes={t("club.remove", { name: m.name })} onYes={change("DELETE", `/members/${m.id}`)} />
          </li>))}
        </ul>
      </Dialog>
      <Dialog open={naming} onClose={() => setNaming(false)} title={t("club.rename")}>
        <form className="tone-page flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void run(change("PATCH", "", { name })).then((ok) => { if (ok) setNaming(false); }); }}>
          <input className="box" aria-label={t("club.name")} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          <ErrorLine>{error}</ErrorLine>
          <button className="pill" disabled={busy || !name.trim()}>{t("common.save")}</button>
        </form>
      </Dialog>
    </section>
  );
}

export function NewClub() {
  const navigate = useNavigate();
  const first = useMe().data!.clubs.length === 0;
  const [name, setName] = useState("");
  const { run, busy, error } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { id } = await api<{ id: number }>("POST", "/clubs", { name: name.trim() });
      await refresh();
      navigate(`/klubb/${id}`, { replace: true });
    });
  };
  return (
    <Moment tone="tone-green">
      <Back />
      <h1 className="display text-[3.125rem]">{t(first ? "welcome.noClub" : "club.new")}</h1>
      <p className="text-lg leading-snug">{t("welcome.noClubText")}</p>
      <form onSubmit={submit} className="flex flex-1 flex-col gap-3">
        <div className="relative my-auto -rotate-[1.2deg] bg-cream px-[18px] pt-[18px] pb-7 text-dark">
          <Fold size={46} under="var(--green)" fold="var(--apricot)" />
          <b className="text-[0.9375rem]">{t("invite.card")}</b>
          <div className="mt-2 border-b-[3px] border-orange pb-0.5"><input className="field min-h-11.5 [--field:1.6875rem] placeholder:text-cream-ink placeholder:opacity-100" aria-label={t("club.name")} placeholder={t("club.placeholder")} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></div>
        </div>
        <ErrorLine>{error}</ErrorLine>
        <button className="pill pill-pink" disabled={busy || !name.trim()}>{t("club.start")}</button>
      </form>
      <Link to="/" className="quiet">{t("common.cancel")}</Link>
    </Moment>
  );
}
