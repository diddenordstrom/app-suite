import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { stepsBack } from "./trail";
import { t } from "./i18n";
import { cn } from "./ui";

/** Where a page's way back leads, and its name for a screen reader. */
export interface Back { to: string; label: string }

/** The arrow itself: back to the page the runner came from, else to `to`. It is for a page whose title has a look of its own: stands before the title in a `flex items-center gap-1` row with `-ml-2.5`. */
export function BackArrow({ to, label }: Back) {
  const { pathname } = useLocation(), navigate = useNavigate(), back = stepsBack(pathname);
  return (
  <Link to={to} viewTransition aria-label={back == null ? t("tri.back", { page: label }) : t("tri.backPrevious")}
    onClick={(e) => { if (back != null && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); void navigate(back); } }} className="press grid size-11 shrink-0 place-items-center rounded-full text-primary hover:bg-accent">
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
  </Link>
  );
}

/**
 * A page's title with the way back beside it: an arrow without text, 44 px to hit, that says where it leads to a screen reader.
 * Without `back` it is the title alone. `children` stand at the row's end (a menu, a button).
 */
export function PageTitle({ back, title, children, className }: { back?: Back; title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex items-center justify-between gap-2", className)}>
      {/* The arrow's own padding reaches into the margin, so its line stands where the text below starts. */}
      <div className={cn("flex min-w-0 items-center gap-1", back && "-ml-2.5")}>
        {back && <BackArrow {...back} />}
        <h1 className="min-w-0 break-words font-display text-[26px] leading-8">{title}</h1>
      </div>
      {children}
    </header>
  );
}
