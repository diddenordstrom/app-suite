import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type { Invite, Joined, Me } from "@/shared/api";
import { api, forgetAll, useAction, type ApiError } from "../api";
import { dayMonth, inWords, month, t, tn, upper } from "../i18n";
import { ErrorLine, Fold, Marks, Moment } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";

/** A club's link: its library card, where the name goes on the last line. */
export function Invitation() {
  const { code = "" } = useParams();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [known, setKnown] = useState<Me["me"]>(null);
  const [failed, setFailed] = useState<ApiError | null>(null);
  const [name, setName] = useState("");
  const [joined, setJoined] = useState<Joined | null>(null);
  const { run, busy, error } = useAction();

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        let me = await api<Me>("GET", "/me");
        // Dev mode signs everybody in as the admin; an invitation is for someone who isn't.
        if (import.meta.env.DEV && me.authMode === "dev" && me.signedIn) { await api("POST", "/auth/logout"); me = await api<Me>("GET", "/me"); }
        const i = await api<Invite>("GET", `/in/${encodeURIComponent(code)}`);
        if (live) { setKnown(me.me); setInvite(i); }
      } catch (e) { if (live) setFailed(e as ApiError); }
    })();
    return () => { live = false; };
  }, [code]);

  const head = <div className="flex items-center justify-between"><b className="text-[1.625rem] tracking-[-0.045em]">hundöra</b><Marks onGreen className="w-[65px]" /></div>;
  if (failed) return (
    <Moment tone="tone-green">{head}
      <h1 className="display text-5xl">{failed.status === 404 ? t("invite.gone") : failed.message}</h1>
      {failed.status === 404 && <p className="text-lg">{t("invite.goneText")}</p>}
      <Link to="/" className="pill pill-pink mt-auto">{t("nav.home")}</Link>
    </Moment>
  );
  if (!invite) return <Moment tone="tone-green">{head}</Moment>;

  const join = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => { setJoined(await api<Joined>("POST", `/in/${encodeURIComponent(code)}`, { name: name.trim() })); forgetAll(); });
  };
  const inside = joined !== null || invite.member;
  const people = invite.people.slice(-7);
  const row = (n: string, m: string) => <div key={`${n}${m}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2.5 border-b-[1.5px] border-cream-line pt-1 pb-0.5 text-[1.0625rem]"><span>{n}</span><span className="text-cream-ink">{month(m)}</span></div>;
  const card = (last: React.ReactNode) => (
    <div className="relative -rotate-[1.2deg] bg-cream px-[18px] pt-[18px] pb-5 text-dark [--ring:var(--dark)]">
      <Fold size={46} under="var(--green)" fold="var(--apricot)" />
      <b className="text-[0.9375rem]">{t("invite.card")}</b>
      <p className="mt-0.5 mb-2 pr-9 text-3xl leading-none font-bold tracking-[-0.04em]">{invite.club}</p>
      {people.map((p) => row(p.name, p.month))}
      {last}
    </div>
  );

  if (inside) return (
    <Moment tone="tone-green">{head}
      <h1 className="display text-[3.375rem]">{t("invite.in")}</h1>
      <div className="flex flex-1 flex-col justify-center gap-14">
        {card(joined && <>
          <p className="pt-1.5 pr-28 text-[1.6875rem] font-bold tracking-[-0.03em]">{joined.name}</p>
          <span aria-hidden className="stamp absolute right-4 -bottom-8 size-26 rounded-full bg-orange p-[7px]"><span className="flex size-full items-center justify-center rounded-full border-[1.5px] border-dark px-2 text-center text-[1.0625rem] leading-none font-bold">{t("invite.stamp")}</span></span>
        </>)}
        {joined && <p className="text-[1.1875rem] leading-snug">{t("invite.yourMonth", { month: month(joined.month) })}</p>}
      </div>
      <Link to={`/klubb/${invite.clubId}`} replace className="pill pill-pink">{t("invite.toClub")}</Link>
    </Moment>
  );

  const n = invite.people.length;
  const heading = t("invite.title", { name: invite.from });
  return (
    <Moment tone="tone-green">{head}
      <h1 className="display text-[3.125rem]" style={{ fontSize: titleSize(heading, 58) }}>{heading}</h1>
      <p className="text-lg leading-snug">{n > 1 && invite.meeting ? t("invite.textMeeting", { count: upper(inWords(n)), date: dayMonth(invite.meeting) }) : tn("invite.text", n, { count: upper(inWords(n)) })}</p>
      <form onSubmit={join} className="flex flex-1 flex-col gap-5">
        <div className="flex flex-1 flex-col justify-center gap-5">
          {card(known
            ? <p className="pt-1.5 text-[1.6875rem] font-bold tracking-[-0.03em]">{known.name}</p>
            : <div className="border-b-[3px] border-orange pt-1.5 pb-0.5">
              <input aria-label={t("invite.name")} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="given-name" enterKeyHint="go" placeholder={t("invite.placeholder")} className="field min-h-11.5 [--field:1.6875rem] placeholder:text-cream-ink placeholder:opacity-100" />
            </div>)}
          {invite.book && <div className="flex items-center gap-3.5"><Cover book={invite.book} className="w-[58px]" onGreen /><p className="text-[1.0625rem] leading-snug"><b>{t("invite.reading", { title: invite.book.title })}</b><br />{t("invite.whenever")}</p></div>}
        </div>
        <div className="flex flex-col gap-2">
          <ErrorLine>{error}</ErrorLine>
          {known || name.trim()
            ? <button className="pill pill-pink" disabled={busy}>{t("invite.join")}</button>
            : <button disabled className="pill pill-line border-dashed disabled:opacity-100">{t("invite.nameFirst")}</button>}
          {!known && <p className="text-center text-[0.9375rem]">{t("invite.noAccount")}</p>}
        </div>
      </form>
    </Moment>
  );
}
