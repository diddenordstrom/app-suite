import { type ReactNode, useLayoutEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { t } from "../i18n";
import { cn } from "../ui";
import { BackIcon } from "./icons";

/** One sheet: a single column on every screen, clear of the phone's edges. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn("mx-auto flex min-h-dvh w-full max-w-xl flex-col px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.75rem+max(var(--nav,0px),env(safe-area-inset-bottom)))]", className)}>{children}</main>;
}

const iconClass = "inline-flex size-11 shrink-0 items-center justify-center text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-45 motion-safe:active:scale-95";
export function IconLink({ to, label, children, className }: { to: string; label: string; children: ReactNode; className?: string }) {
  return <Link to={to} aria-label={label} className={cn(iconClass, className)}>{children}</Link>;
}
export function IconAction({ onClick, label, children, className, disabled, pressed }: { onClick: () => void; label: string; children: ReactNode; className?: string; disabled?: boolean; /** For one that is on or off. */ pressed?: boolean }) {
  return <button type="button" onClick={onClick} aria-label={label} aria-pressed={pressed} disabled={disabled} className={cn(iconClass, className)}>{children}</button>;
}
/** To where one came from, or to `to` when the page was opened by its address. `before` can say no, with what is unsaved. */
export function Back({ to, before }: { to: string; before?: () => Promise<boolean> }) {
  const navigate = useNavigate();
  const back = async () => { if (before && !(await before())) return; if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate(to, { replace: true }); };
  return <IconAction onClick={() => void back()} label={t("nav.back")} className="-ml-3"><BackIcon /></IconAction>;
}

export const Title = ({ children, className }: { children: ReactNode; className?: string }) =>
  <h1 className={cn("font-display text-[2.6rem] leading-[1.05] font-medium tracking-tight text-balance hyphens-auto", className)}>{children}</h1>;
/** Starts a part of a page: a heavy rule and a plain bold word, so that only titles and dishes are in serif. */
export const Heading = ({ children, side }: { children: ReactNode; side?: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 border-t-2 border-foreground pt-2.5"><h2 className="text-[1.06rem] font-bold">{children}</h2>{side && <span className="text-[0.95rem] text-muted-foreground">{side}</span>}</div>
);
/** Something to do or to know now, apart from what is there to read. */
export const panel = "rounded-md bg-muted px-4 py-3.5";
/** A dish's name in a list. */
export const dishName = "block font-display text-[1.4rem] leading-tight font-medium tracking-[-0.01em] text-balance";

/** The one main action of a page: a block of ink. */
export const inkButton = "inline-flex min-h-13 w-full shrink-0 items-center justify-center gap-2.5 rounded-md bg-primary px-4 text-base font-semibold text-primary-foreground transition duration-100 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-[0.98]";
/** Beside the main one. */
export const outlineButton = "inline-flex min-h-13 w-full shrink-0 items-center justify-center gap-2.5 rounded-md border-[1.5px] border-foreground px-4 text-base font-semibold transition duration-100 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-[0.98]";
export const smallButton = "inline-flex min-h-11 items-center justify-center rounded-md border border-foreground bg-background px-3 text-[0.95rem] font-semibold disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-ring motion-safe:active:scale-[0.98]";
export const textButton = "inline-flex min-h-11 shrink-0 items-center gap-2 text-left text-base font-semibold text-signature disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-ring";
export const field = "w-full border-0 border-b border-foreground bg-transparent py-2 text-lg text-foreground outline-none placeholder:text-muted-foreground/75 focus:border-signature focus:shadow-[0_1px_0_var(--signature)]";
/** The chosen one of a few, as a raised piece in a tray. */
export const tray = "grid auto-cols-fr grid-flow-col rounded-md bg-muted p-[3px]";
export const trayPiece = (on: boolean) => cn("min-h-11 rounded-[2px] px-1.5 text-base focus-visible:outline-2 focus-visible:outline-ring", on ? "bg-background font-semibold" : "text-muted-foreground");
/** The chosen one of several words in a row, underlined as in a paper's menu. */
export const choice = (on: boolean) => cn("inline-flex min-h-12 items-center text-base focus-visible:outline-2 focus-visible:outline-ring", on ? "font-semibold shadow-[inset_0_-3px_0_var(--foreground)]" : "text-muted-foreground");

/** What a page is for, in view at its end however long it is. What is said at the bottom of the screen (toast.tsx) goes above it. */
export function Foot({ children, className }: { children: ReactNode; className?: string }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--foot", "4.75rem");
    return () => { root.style.removeProperty("--foot"); };
  }, []);
  return <div className={cn("sticky bottom-[calc(var(--nav,0px)+var(--timers,0px))] z-10 -mx-6 border-t border-border bg-background px-6 py-3", className)}>{children}</div>;
}
