import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Card, Spinner } from "../ui";
import { getGang, type Gang as GangData } from "../api";
import { readActive } from "../activeMatch";
import { normalizeCode } from "../codes";
import { t } from "../i18n";
import { BackIcon } from "../components/icons";

/** Placeholder for the match screen: shows the chosen config until the scoring UI lands. */
export function Match() {
  const code = normalizeCode(useParams().code ?? "");
  const { id } = useParams();
  const unsynced = (useLocation().state as { unsynced?: string } | null)?.unsynced;
  const [gang, setGang] = useState<GangData | null>(null);
  const match = readActive(code);

  useEffect(() => {
    let live = true;
    getGang(code).then((g) => { if (live) setGang(g); }, () => {});
    return () => { live = false; };
  }, [code]);

  const shell = (children: React.ReactNode) => (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-5 pb-8">
      <Link to={`/g/${code}`} className="inline-flex min-h-8 items-center gap-1 self-start text-sm font-bold text-muted-foreground"><BackIcon />{t("match.toGang")}</Link>
      <h1 className="text-[26px] leading-8 font-black">{t("match.title")}</h1>
      {children}
    </main>
  );

  if (!match || match.id !== id) return shell(<p className="text-muted-foreground">{t("match.notFound")}</p>);
  if (!gang) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;

  const names = match.players.map((p) => ("guest" in p ? p.guest : (gang.players.find((x) => x.id === p.playerId)?.name ?? "?")));
  const title = match.game === "cricket" ? t("newMatch.cricket") : `${match.game} · ${t(`newMatch.out.${match.out ?? "double"}`)}`;
  return shell(
    <>
      <Card className="flex flex-col gap-2 rounded-2xl">
        <div className="text-lg font-black">{title}</div>
        <div className="text-sm text-muted-foreground">{t("match.legsTo", { count: match.legsToWin })}</div>
        <ol className="mt-1 list-decimal pl-6 font-bold">{names.map((n, i) => <li key={i}>{n}</li>)}</ol>
      </Card>
      <p className="text-muted-foreground">{t("match.soon")}</p>
      {unsynced && <p role="alert" className="text-sm font-bold text-danger">{t("match.unsynced", { reason: unsynced })}</p>}
    </>,
  );
}
