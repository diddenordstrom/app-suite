/**
 * Fartlek Wrapped's card on Home (docs/decisions/fartlek-wrapped.md): from 1 December to 15 January, for everyone with
 * runs, with a link to the year's look-back. "Hide" keeps it away for that year on this device.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Logo, buttonClass } from "./ui";
import { t } from "./i18n";
import { wrappedSeason } from "@/shared/wrapped";
import type { ISODate } from "@/shared/dates";

const key = (year: number) => `fartlek.wrapped.hidden.${year}`;

export function WrappedCard({ today }: { today: ISODate }) {
  const year = wrappedSeason(today);
  const [hidden, setHidden] = useState(() => { try { return year != null && localStorage.getItem(key(year)) === "1"; } catch { return false; } });
  if (year == null || hidden) return null;
  const hide = () => {
    try { localStorage.setItem(key(year), "1"); } catch { /* private mode: hidden until the page reloads */ }
    setHidden(true);
  };
  return (
    <Card data-testid="wrapped-card" className="flex flex-col gap-4 border-primary/40 bg-primary/10 sm:flex-row sm:items-center">
      <Logo className="h-10 w-10 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t("wr.home.title", { year })}</p>
        <p className="text-sm text-muted-foreground">{t("wr.home.lead")}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Link to={`/wrapped?year=${year}`} className={buttonClass("primary")}>{t("wr.home.open")}</Link>
        <Button variant="ghost" onClick={hide}>{t("wr.home.dismiss")}</Button>
      </div>
    </Card>
  );
}
