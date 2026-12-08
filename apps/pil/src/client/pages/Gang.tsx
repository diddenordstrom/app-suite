import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, IconButton, Logo, Spinner } from "../ui";
import { ApiError, getGang, renameGang, type Gang as GangData } from "../api";
import { normalizeCode } from "../codes";
import { forgetGang, migrateGangCode, readGangs, rememberGang } from "../gangs";
import { useDemo } from "../demo";
import { useSession } from "../SessionGate";
import { t } from "../i18n";
import { InlineEdit } from "../components/InlineEdit";
import { InviteDialog } from "../components/InviteDialog";
import { PlayerList } from "../components/PlayerList";
import { clearActive, readActive } from "../activeMatch";
import { readActiveTraining } from "../activeTraining";
import { isUnfinished } from "../training/play";
import { modeName } from "../training/text";
import { scoreSummary } from "../match/play";
import { participantNames } from "../statsFormat";
import { RecentMatches, StatsLink, TipsLink, TopList, TrainingLink } from "../components/GangStats";
import { useGangMatches } from "../useGangMatches";
import { PencilIcon, PhoneIcon, PlusIcon, QrIcon } from "../components/icons";
import { WhoAreYou } from "../components/WhoAreYou";
import { mePlayer, readMe } from "../me";

/** A match left unfinished longer than this is an abandoned one, not one to join. */
const LIVE_WINDOW_MS = 6 * 3_600_000;

export function Gang() {
  const code = normalizeCode(useParams().code ?? "");
  const navigate = useNavigate();
  const demo = useDemo();
  const me = useSession();
  const [gang, setGang] = useState<GangData | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [phoneMe, setPhoneMe] = useState(() => readMe(code));
  const [choosingMe, setChoosingMe] = useState(false);
  const { matches } = useGangMatches(code);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    setGang(null);
    setError(null);
    getGang(code).then(
      (g) => { if (live) { setGang(g); if (!demo) rememberGang({ code: g.code, name: g.name }); } },
      (e) => { if (live) setError(e instanceof ApiError ? e : new ApiError(t("error.generic"), 0)); },
    );
    return () => { live = false; };
  }, [code, demo]);

  // This phone's match was finished on another phone meanwhile: nothing left to continue here.
  useEffect(() => {
    const mine = readActive(code);
    if (mine && matches.some((m) => m.id === mine.id && m.finishedAt !== null)) clearActive(code);
  }, [code, matches]);

  if (error) return <NotFound code={code} error={error} />;
  if (!gang) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;

  const count = gang.players.filter((p) => !p.archived).length;
  const own = readActive(code);
  const active = own && !matches.some((m) => m.id === own.id && m.finishedAt !== null) ? own : null;
  const liveNames = (m: Parameters<typeof scoreSummary>[0]) => scoreSummary(m, participantNames(m, (id) => gang.players.find((x) => x.id === id)?.name, (n) => t("match.player", { n })));
  // Started on another phone and still going: anyone in the gang can join and score from here too. Ghost matches are one player's practice.
  const liveOthers = matches.filter((m) => m.finishedAt === null && m.id !== active?.id && now - m.updatedAt < LIVE_WINDOW_MS && !m.players.some((p) => "ghost" in p));
  const training = readActiveTraining(code);
  const trainingOn = training && isUnfinished(training) && training.events.length > 0 ? training : null;
  const others = demo ? [] : readGangs().filter((g) => g.code !== code);

  async function rename(name: string) {
    try {
      const g = await renameGang(code, name);
      setGang((cur) => cur && { ...cur, name: g.name });
      if (!demo) rememberGang({ code, name: g.name });
    } catch { /* keep the old name */ }
    setRenaming(false);
  }

  function leave() {
    const rest = forgetGang(code);
    navigate(rest[0] ? `/g/${rest[0].code}` : "/start");
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-5 pb-8">
      <div className="flex items-center gap-3">
        <Logo className="size-11 shrink-0" />
        {renaming ? (
          <InlineEdit value={gang.name} label={t("gang.rename")} maxLength={60} onSave={(n) => void rename(n)} onCancel={() => setRenaming(false)} />
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-0.5">
            <div className="min-w-0">
              <h1 className={`line-clamp-2 break-words font-black ${gang.name.length > 12 ? "text-[19px] leading-[22px]" : "text-[26px] leading-[30px]"}`}>{gang.name}</h1>
              <p className="text-[13px] text-muted-foreground">{count === 1 ? t("gang.playerCount.one") : t("gang.playerCount", { count })}</p>
            </div>
            <IconButton label={t("gang.rename")} onClick={() => setRenaming(true)}><PencilIcon /></IconButton>
          </div>
        )}
        <Button variant="outline" onClick={() => setInviting(true)} className="h-10 shrink-0 rounded-[14px] px-3 font-bold"><QrIcon />{t("gang.invite")}</Button>
      </div>

      {active && (
        <Link to={`/g/${code}/match/${active.id}`} className="flex flex-col gap-0.5 rounded-2xl border border-signature bg-signature-soft px-4 py-3 text-signature-foreground">
          <span className="text-[15px] font-black">{t("match.continue")} · {active.game === "cricket" ? t("newMatch.cricket") : active.game}</span>
          <span className="truncate text-sm font-bold">{liveNames(active)}</span>
        </Link>
      )}

      {liveOthers.length > 0 && (
        <section aria-label={t("match.live.title")} className="flex flex-col gap-2">
          {liveOthers.map((m) => (
            <Link key={m.id} to={`/g/${code}/match/${m.id}`} className="flex items-center gap-3 rounded-2xl border border-card-edge bg-card px-4 py-3 shadow-card">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-1.5 text-[15px] font-black"><span aria-hidden="true" className="size-2 rounded-full bg-signature" />{t("match.live.title")} · {m.game === "cricket" ? t("newMatch.cricket") : m.game}</span>
                <span className="truncate text-sm font-bold text-muted-foreground">{liveNames(m)}</span>
              </span>
              <span className="inline-flex h-9 shrink-0 items-center rounded-xl bg-primary px-3.5 text-sm font-bold text-primary-foreground">{t("match.live.join")}</span>
            </Link>
          ))}
        </section>
      )}

      <Link to={`/g/${code}/ny`} className="inline-flex h-14 items-center justify-center gap-2 rounded-[14px] bg-primary text-lg font-bold text-primary-foreground shadow-primary hover:opacity-90"><PlusIcon />{t("gang.newMatch")}</Link>

      {trainingOn && (
        <Link to={`/g/${code}/traning/${trainingOn.id}`} className="flex flex-col gap-0.5 rounded-2xl border border-signature bg-signature-soft px-4 py-3 text-signature-foreground">
          <span className="text-[15px] font-black">{t("training.continue")} · {modeName(trainingOn.mode)}</span>
          <span className="truncate text-sm font-bold">{gang.players.find((x) => x.id === trainingOn.playerId)?.name}</span>
        </Link>
      )}

      <TrainingLink code={code} />

      <TopList code={code} players={gang.players} matches={matches} now={now} />
      <StatsLink code={code} />
      <TipsLink code={code} />
      <RecentMatches players={gang.players} matches={matches} now={now} />

      <PlayerList code={code} players={gang.players} onChange={(players) => setGang({ ...gang, players })} />

      <div className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
        <PhoneIcon className="size-4" />
        <span>{mePlayer(phoneMe, gang.players) ? t("me.this", { name: mePlayer(phoneMe, gang.players)!.name }) : t("me.nobody")}</span>
        <button type="button" onClick={() => setChoosingMe(true)} className="font-bold underline underline-offset-4">{t("me.change")}</button>
      </div>
      <WhoAreYou open={choosingMe} code={code} players={gang.players} current={phoneMe} onPlayersChange={(players) => setGang({ ...gang, players })} onClose={() => { setPhoneMe(readMe(code)); setChoosingMe(false); }} />

      {others.length > 0 && (
        <nav aria-label={t("gang.switch")} className="rounded-2xl border border-card-edge bg-card p-4 shadow-card">
          <h2 className="mb-1 text-[15px] font-extrabold">{t("gang.switch")}</h2>
          <ul>
            {others.map((g) => (
              <li key={g.code} className="border-t border-border first:border-t-0"><Link to={`/g/${g.code}`} className="flex min-h-11 items-center justify-between font-bold">{g.name}<span className="text-sm tracking-widest text-muted-foreground">{g.code}</span></Link></li>
            ))}
          </ul>
        </nav>
      )}
      <Link to="/start" className="text-center text-sm font-bold text-muted-foreground underline underline-offset-4">{t("start.join")} / {t("start.create")}</Link>
      {me.admin && <Link to="/admin" className="text-center text-sm font-bold text-muted-foreground underline underline-offset-4">{t("start.manage")}</Link>}

      {!demo && (
        <div className="flex flex-col items-center gap-1 pt-2 text-center">
          <Button variant="ghost" onClick={leave} className="font-bold text-danger">{t("gang.leave")}</Button>
          <p className="max-w-xs text-xs text-muted-foreground">{t("gang.leaveHint")}</p>
        </div>
      )}

      <InviteDialog open={inviting} onClose={() => setInviting(false)} code={code} name={gang.name} canChangeCode={!demo} onCodeChanged={(next) => { migrateGangCode(code, next); navigate(`/g/${next}`, { replace: true }); }} />
    </main>
  );
}

/** Unknown code (or a failed load): a friendly message and a way back. A remembered code may just have been changed. */
function NotFound({ code, error }: { code: string; error: ApiError }) {
  const navigate = useNavigate();
  const unknown = error.status === 404;
  const remembered = unknown && readGangs().some((g) => g.code === code);
  const linkClass = "inline-flex h-12 items-center rounded-[14px] bg-primary px-6 text-base font-bold text-primary-foreground";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <Logo className="size-16" />
      <h1 className="text-2xl font-black">{unknown ? t("gang.notFoundTitle") : t("error.generic")}</h1>
      <p className="text-muted-foreground">{unknown ? t("gang.notFoundText", { code }) : error.message}</p>
      {unknown ? (
        <>
          <Link to="/start" className={linkClass}>{t("gang.joinNewCode")}</Link>
          {remembered && (
            <Button variant="ghost" onClick={() => { const rest = forgetGang(code); navigate(rest[0] ? `/g/${rest[0].code}` : "/start"); }} className="font-bold text-danger">{t("gang.forget")}</Button>
          )}
        </>
      ) : (
        <Link to="/start" className={linkClass}>{t("gang.backToStart")}</Link>
      )}
    </main>
  );
}
