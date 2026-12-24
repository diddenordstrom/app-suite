import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "../ui";

/** One sheet: a single column on every screen, clear of the phone's edges. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn("mx-auto flex min-h-dvh w-full max-w-xl flex-col px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.75rem+env(safe-area-inset-bottom))]", className)}>{children}</main>;
}

const iconClass = "-mx-3 inline-flex size-11 shrink-0 items-center justify-center text-foreground focus-visible:outline-2 focus-visible:outline-ring motion-safe:active:scale-95";
export function IconLink({ to, label, children, replace }: { to: string; label: string; children: ReactNode; replace?: boolean }) {
  return <Link to={to} replace={replace} aria-label={label} className={iconClass}>{children}</Link>;
}
export function IconAction({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) {
  return <button type="button" onClick={onClick} aria-label={label} className={iconClass}>{children}</button>;
}

export const Title = ({ children, className }: { children: ReactNode; className?: string }) =>
  <h1 className={cn("font-display text-4xl font-medium tracking-tight text-balance", className)}>{children}</h1>;

/** The one main action of a page: a block of ink. */
export const inkButton = "inline-flex min-h-13 w-full shrink-0 items-center justify-center gap-2.5 bg-primary px-4 text-base font-semibold text-primary-foreground transition duration-100 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-[0.98]";
export const textButton = "inline-flex min-h-11 items-center gap-2 text-base font-medium text-signature focus-visible:outline-2 focus-visible:outline-ring";
/** Text set as in print; fields too, large enough that iOS does not zoom in. */
export const proseField = "w-full border-0 bg-transparent font-display text-foreground outline-none placeholder:text-muted-foreground";
export const TagList = ({ tags }: { tags: string[] }) => <span className="font-medium text-signature">{tags.join("  ")}</span>;
