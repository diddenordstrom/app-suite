import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { t } from "./i18n";
import { clock, useActiveDraft } from "./gymlog";

/**
 * A gym session in progress, on every page but the session itself (docs/decisions/fartlek-gym-module.md):
 * a bar above the phone's tab bar (bottom right on a wide screen) with the session clock and the rest,
 * so a look at the plan mid-session is one tap from getting back.
 */
export function ActiveGymBar() {
  const draft = useActiveDraft();
  const { pathname } = useLocation();
  const [now, setNow] = useState(Date.now());
  const show = !!draft && pathname !== "/gym/session";
  useEffect(() => {
    if (!show) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [show]);
  if (!show || !draft.startedAt) return null;
  const rest = draft.rest && draft.lastSetAt ? Math.floor((now - draft.lastSetAt) / 1000) : null;
  const over = rest != null && rest >= draft.rest!.target;
  return (
    <Link to="/gym/session"
      className="fixed inset-x-3 bottom-[calc(4rem+max(0px,env(safe-area-inset-bottom)-0.5rem))] z-30 flex items-center gap-3 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg md:inset-x-auto md:right-6 md:bottom-6">
      <span className="size-2 shrink-0 animate-pulse rounded-full bg-primary-foreground motion-reduce:animate-none" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        {t("gym.inProgress")} · <span className="tabular-nums">{clock(now - draft.startedAt)}</span>
        {rest != null && <span className="font-normal tabular-nums"> · {over ? t("gym.restOver") : t("gym.rest", { time: clock(rest * 1000) })}</span>}
      </span>
      <span aria-hidden>→</span>
    </Link>
  );
}
