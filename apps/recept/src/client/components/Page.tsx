import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { t } from "../i18n";
import { cn } from "../ui";
import { BackIcon } from "./icons";

/** One sheet: a single column on every screen, clear of the phone's edges. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn("mx-auto flex min-h-dvh w-full max-w-xl flex-col px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.75rem+env(safe-area-inset-bottom))]", className)}>{children}</main>;
}

const iconClass = "inline-flex size-11 shrink-0 items-center justify-center text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-45 motion-safe:active:scale-95";
export function IconLink({ to, label, children, className }: { to: string; label: string; children: ReactNode; className?: string }) {
  return <Link to={to} aria-label={label} className={cn(iconClass, className)}>{children}</Link>;
}
export function IconAction({ onClick, label, children, className, disabled }: { onClick: () => void; label: string; children: ReactNode; className?: string; disabled?: boolean }) {
  return <button type="button" onClick={onClick} aria-label={label} disabled={disabled} className={cn(iconClass, className)}>{children}</button>;
}
/** To where one came from, or to `to` when the page was opened by its address. `before` can say no, with what is unsaved. */
export function Back({ to, before }: { to: string; before?: () => Promise<boolean> }) {
  const navigate = useNavigate();
  const back = async () => { if (before && !(await before())) return; if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate(to, { replace: true }); };
  return <IconAction onClick={() => void back()} label={t("nav.back")} className="-ml-3"><BackIcon /></IconAction>;
}

export const Title = ({ children, className }: { children: ReactNode; className?: string }) =>
  <h1 className={cn("font-display text-[2.6rem] leading-[1.05] font-medium tracking-tight text-balance hyphens-auto", className)}>{children}</h1>;
export const Heading = ({ children }: { children: ReactNode }) => <h2 className="font-display text-2xl font-medium tracking-tight">{children}</h2>;
/** A dish's name in a list. */
export const dishName = "block font-display text-[1.4rem] leading-tight font-medium tracking-[-0.01em] text-balance";

/** The one main action of a page: a block of ink. */
export const inkButton = "inline-flex min-h-13 w-full shrink-0 items-center justify-center gap-2.5 bg-primary px-4 text-base font-semibold text-primary-foreground transition duration-100 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-[0.98]";
export const textButton = "inline-flex min-h-11 shrink-0 items-center gap-2 text-left text-base font-semibold text-signature disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-ring";
export const field = "w-full border-0 border-b border-foreground bg-transparent py-2 text-lg text-foreground outline-none placeholder:text-muted-foreground/75 focus:border-signature focus:shadow-[0_1px_0_var(--signature)]";
/** The chosen one of several words in a row, underlined as in a paper's menu. */
export const choice = (on: boolean) => cn("inline-flex min-h-12 items-center text-base focus-visible:outline-2 focus-visible:outline-ring", on ? "font-semibold shadow-[inset_0_-3px_0_var(--foreground)]" : "text-muted-foreground");
