import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Dialog } from "@homelab/ui";
import type { Club } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { month, t } from "../i18n";
import { Ask, Back, ErrorLine, Face, Faces, Fold, Moment, Screen, share, Waiting } from "../ui/kit";
import { titleSize } from "../ui/cover";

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
      <Turns club={club} me={me.id} />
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

function Turns({ club, me }: { club: Club; me: number }) {
  return (
    <section className="px-5 pt-7.5">
      <h2 className="heading">{t("club.whose")}</h2>
      <ul className="mt-2">
        {club.turns.map((turn, i) => {
          const mine = turn.person.id === me;
          const note = turn.book ? t("club.chose", { title: turn.book.title }) : i === 0 ? t(mine ? "club.youNext" : "club.thinking") : mine ? t("club.youLater") : null;
          return (
            <li key={turn.person.id} className="grid grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-3 border-b-2 border-border py-2.5">
              <Face person={turn.person} size={38} me={mine} />
              <div><b>{mine ? t("club.you") : turn.person.name}</b>{note && <><br /><span className="text-muted-foreground">{note}</span></>}</div>
              <span>{month(turn.month)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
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
