import { cn } from "@homelab/ui";
import type { Person } from "@/shared/api";
import { api, refresh, useAction } from "../api";
import { t, tn } from "../i18n";
import { useMe } from "../me";

/** A heart on somebody's line. On one's own there is only how many it has. */
export function Heart({ by, bookId, hearts, hearted, className }: { by: Person; bookId: number; hearts: number; hearted: boolean; className?: string }) {
  const own = useMe().data!.me!.id === by.id;
  const { run, busy, error } = useAction();
  const icon = <svg width="22" height="20" viewBox="0 0 22 20" aria-hidden><path d="M11 18.2C4.6 13.6 1.4 10.4 1.4 6.6 1.4 3.8 3.5 1.7 6.1 1.7c2 0 3.9 1.2 4.9 3.1 1-1.9 2.9-3.1 4.9-3.1 2.6 0 4.7 2.1 4.7 4.9 0 3.8-3.2 7-9.6 11.6z" fill={hearted || own ? "var(--orange)" : "none"} stroke={hearted || own ? "var(--orange)" : "currentColor"} strokeWidth="2" /></svg>;
  if (own) return hearts ? <span role="img" aria-label={tn("heart.n", hearts)} className={cn("inline-flex min-h-11 items-center gap-1.5 font-bold", className)}>{icon}{hearts}</span> : null;
  return (
    <button type="button" aria-pressed={hearted} aria-label={hearts ? `${t("heart.give")}, ${tn("heart.n", hearts)}` : t("heart.give")} title={error ?? undefined} disabled={busy}
      onClick={() => void run(async () => { await api("PUT", `/books/${bookId}/lines/${by.id}/heart`, { on: !hearted }); await refresh(); })}
      className={cn("inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 font-bold", className)}>{icon}{hearts > 0 && hearts}</button>
  );
}
