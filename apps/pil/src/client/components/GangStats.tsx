import { Link } from "react-router-dom";
import { cn } from "../ui";
import type { Player } from "../api";
import { locale, t } from "../i18n";
import { gameLabel, outText, whenText } from "../matchText";
import type { GangMatch } from "../matchCache";
import { fmtNum, headline, legsWon, participantNames, recentFinished, scoreLine } from "../statsFormat";
import { topList } from "@/shared/stats";
import { ChevronIcon, TrainingIcon } from "./icons";

const DAY_MS = 86_400_000;
const card = "rounded-2xl border border-card-edge bg-card px-4 pt-3.5 pb-1.5 shadow-card";

/** The 30-day leaderboard by 3-dart average; a row opens that player's statistics. */
export function TopList({ code, players, matches, now }: { code: string; players: Player[]; matches: GangMatch[]; now: number }) {
  const rows = topList(matches, players, { from: now - 30 * DAY_MS });
  return (
    <section className={card} aria-labelledby="top-title">
      <div className="flex items-baseline justify-between gap-2 pb-2">
        <h2 id="top-title" className="text-[15px] font-extrabold">{t("stats.top")}</h2>
        <span className="text-xs text-muted-foreground">{t("stats.topSub")}</span>
      </div>
      {rows.length === 0 ? (
        <p className="border-t border-border py-3 text-sm text-muted-foreground">{t("stats.topEmpty")}</p>
      ) : (
        <ol>
          {rows.map((r, i) => (
            <li key={r.playerId} className="border-t border-border">
              <Link to={`/g/${code}/statistik/${r.playerId}`} className="flex min-h-12 items-center gap-2.5 py-2">
                <span className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-black", i === 0 ? "bg-signature-soft text-signature-foreground" : "bg-muted text-muted-foreground")}>{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-base font-extrabold">{players.find((p) => p.id === r.playerId)?.name}</span>
                <span className="w-16 shrink-0 text-right text-xs text-muted-foreground">{t("stats.wl", { w: r.wins, l: r.losses })}</span>
                <span className="w-14 shrink-0 text-right text-lg font-black tabular-nums">{fmtNum(r.average, 1, locale)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function StatsLink({ code }: { code: string }) {
  return (
    <Link to={`/g/${code}/statistik`} className="flex h-12 items-center justify-between rounded-[14px] border border-border bg-card px-3.5 font-bold">
      <span className="inline-flex items-center gap-2">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6" /></svg>
        {t("stats.link")}
      </span>
      <ChevronIcon open={false} />
    </Link>
  );
}

/** The way into "Bli bättre": technique and patterns from the player's own darts. */
export function TipsLink({ code }: { code: string }) {
  return (
    <Link to={`/g/${code}/bli-battre`} className="flex h-12 items-center justify-between rounded-[14px] border border-border bg-card px-3.5 font-bold">
      <span className="inline-flex items-center gap-2">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" /></svg>
        {t("tips.link")}
        <span className="text-xs font-semibold whitespace-nowrap text-muted-foreground">{t("tips.linkSub")}</span>
      </span>
      <ChevronIcon open={false} />
    </Link>
  );
}

/** The way into training: a row under "New match", as quiet as the statistics link. */
export function TrainingLink({ code }: { code: string }) {
  return (
    <Link to={`/g/${code}/traning`} className="flex h-12 items-center justify-between rounded-[14px] border border-border bg-card px-3.5 font-bold">
      <span className="inline-flex items-center gap-2">
        <TrainingIcon />
        {t("training.link")}
        <span className="text-xs font-semibold whitespace-nowrap text-muted-foreground">{t("training.linkSub")}</span>
      </span>
      <ChevronIcon open={false} />
    </Link>
  );
}

/** The last five finished matches: who beat whom (the winner in bold), the game and when, and the legs. */
export function RecentMatches({ players, matches, now }: { players: Player[]; matches: GangMatch[]; now: number }) {
  const recent = recentFinished(matches, 5);
  if (recent.length === 0) return null;
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name;
  return (
    <section className={card} aria-labelledby="recent-title">
      <h2 id="recent-title" className="mb-2 text-[15px] font-extrabold">{t("stats.recent")}</h2>
      <ul>
        {recent.map((m) => {
          const names = participantNames(m, nameOf, (n) => t("match.player", { n }));
          const h = headline(names, m.winnerIndex);
          const many = names.length > 2;
          return (
            <li key={m.id} className="flex items-center gap-2.5 border-t border-border py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-extrabold">{t(h.key, h.params)}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {[gameLabel(m.game), outText(m)].filter(Boolean).join(" · ")}
                  {" · "}
                  {many ? names.map((n, i) => (
                    <span key={i} className={i === m.winnerIndex ? "font-extrabold text-foreground" : undefined}>{i ? ", " : ""}{n}</span>
                  )) : t("match.firstTo", { count: m.legsToWin })}
                  {" · "}{whenText(m.startedAt, now)}
                </div>
              </div>
              <span className="text-base font-black tabular-nums">{scoreLine(legsWon(m), m.winnerIndex)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
