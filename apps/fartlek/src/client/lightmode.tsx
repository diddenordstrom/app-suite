import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, useCached } from "./http";
import { Card, cn } from "./ui";
import { t } from "./i18n";
import type { GarminInfo } from "./types";

const fetchGarmin = () => api<GarminInfo>("/garmin");

/**
 * Light mode (docs/decisions/fartlek-light-mode.md): no watch is connected and nothing ever came from one.
 * False while it is loading, so nothing flashes grey for a runner with a watch.
 */
export function useLightMode(): boolean {
  const { data } = useCached("garmin:status", fetchGarmin);
  return !!data?.light;
}

/** The one line that says why some values are grey, with the way to a watch. */
export function LightModeNote({ className }: { className?: string }) {
  return (
    <Card className={cn("flex flex-wrap items-center justify-between gap-3 text-sm", className)}>
      <span className="text-muted-foreground">{t("light.note")}</span>
      <Link to="/settings/connections" className="inline-flex h-9 items-center rounded-md border border-border px-3 font-semibold text-primary hover:bg-accent">{t("light.connect")}</Link>
    </Card>
  );
}

/** A value that needs a watch: greyed out, not hidden, in light mode, so it shows what a watch would add. */
export function WatchOnly({ light, children, className }: { light: boolean; children: ReactNode; className?: string }) {
  if (!light) return <>{children}</>;
  return (
    <div className={cn("relative", className)}>
      <div className="pointer-events-none select-none opacity-40 grayscale" aria-hidden>{children}</div>
      <Link to="/settings/connections" className="absolute top-3 right-3 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground">
        {t("light.needsWatch")}
      </Link>
    </div>
  );
}
