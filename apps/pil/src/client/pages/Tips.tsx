import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cn, EmptyState, ErrorText, SegmentedControl, Spinner } from "../ui";
import { ApiError, getGang, type Gang } from "../api";
import { normalizeCode } from "../codes";
import { t } from "../i18n";
import { BackIcon } from "../components/icons";
import { readLastPlayer, writeLastPlayer } from "../lastPlayer";
import { useGangMatches } from "../useGangMatches";
import { PersonalTips } from "../tips/PersonalTips";
import { GripCard, StanceCard, ThrowCard } from "../tips/TechniqueCards";
import { tips } from "@/shared/tips";

type PeriodKey = "30" | "90" | "all";
const DAYS: Record<PeriodKey, number | null> = { "30": 30, "90": 90, all: null };
const DAY_MS = 86_400_000;

/** "Bli bättre": tips from one player's own darts, then drawn technique. The player is shared with Statistik. */
export function Tips() {
  const code = normalizeCode(useParams().code ?? "");
  const paramId = useParams().playerId;
  const navigate = useNavigate();
  const [gang, setGang] = useState<Gang | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const { matches, loading, failed } = useGangMatches(code);
  const [period, setPeriod] = useState<PeriodKey>("90");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    getGang(code).then((g) => { if (live) setGang(g); }, (e) => { if (live) setError(e instanceof ApiError ? e : new ApiError(t("error.generic"), 0)); });
    return () => { live = false; };
  }, [code]);

  const shown = useMemo(() => gang?.players.filter((p) => !p.archived || p.id === paramId) ?? [], [gang, paramId]);
  const selectedId = shown.find((p) => p.id === paramId)?.id ?? shown.find((p) => p.id === readLastPlayer(code))?.id ?? shown[0]?.id;
  useEffect(() => { if (selectedId) writeLastPlayer(code, selectedId); }, [code, selectedId]);

  const from = DAYS[period] === null ? undefined : now - DAYS[period] * DAY_MS;
  const found = useMemo(() => (selectedId ? tips(matches, selectedId, { from }) : []), [matches, selectedId, from]);

  if (error) return <Shell code={code}><ErrorText>{error.message}</ErrorText></Shell>;
  if (!gang || loading) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;

  return (
    <Shell code={code} back={gang.name}>
      {failed && <ErrorText>{t("stats.loadError")}</ErrorText>}
      {shown.length > 0 && (
        <>
          <div role="radiogroup" aria-label={t("stats.player")} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
            {shown.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={p.id === selectedId}
                onClick={() => navigate(`/g/${code}/bli-battre/${p.id}`, { replace: true })}
                className={cn(
                  "h-9 shrink-0 rounded-full border px-3.5 text-sm font-extrabold",
                  p.id === selectedId ? "border-signature bg-signature-soft text-signature-foreground" : "border-border bg-card text-foreground",
                )}
              >{p.name}</button>
            ))}
          </div>
          <SegmentedControl className="w-full [&>button]:flex-1" aria-label={t("stats.period")} value={period} onChange={setPeriod}
            options={[{ value: "30", label: t("stats.period.30") }, { value: "90", label: t("stats.period.90") }, { value: "all", label: t("stats.period.all") }]} />
          {found.length === 0
            ? <EmptyState title={t("tips.empty.title")}>{t("tips.empty.text")}</EmptyState>
            : <PersonalTips tips={found} period={t(`stats.period.${period}`)} />}
        </>
      )}
      <StanceCard />
      <GripCard />
      <ThrowCard />
    </Shell>
  );
}

function Shell({ code, back, children }: { code: string; back?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-4 pt-4 pb-8">
      <div className="flex flex-col gap-0.5">
        <Link to={`/g/${code}`} className="inline-flex min-h-8 items-center gap-1 self-start text-sm font-bold text-muted-foreground"><BackIcon />{back ?? t("back")}</Link>
        <h1 className="text-[26px] leading-8 font-black">{t("tips.title")}</h1>
      </div>
      {children}
    </main>
  );
}
