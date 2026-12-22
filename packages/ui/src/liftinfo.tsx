import { createContext, useContext } from "react";
import { tShared } from "@homelab/i18n";
import { cn } from "./cn";

/** Set inside a `LiftCard` (liftcard.tsx): whether this copy of the card is the lifted one, and how to lift it. */
export const LiftContext = createContext<{ lifted: boolean; open: () => void } | null>(null);
export const useLift = () => useContext(LiftContext);

/** The ⓘ on a liftable card: same look as `InfoTip`, but it lifts the card, where the explanation is shown in full. */
export function LiftInfoButton({ label, onClick, className, hidden }: { label: string; onClick: () => void; className?: string; /** Keeps its place but cannot be seen or reached (the lifted card), so nothing shifts when the card lifts. */ hidden?: boolean }) {
  return (
    <button type="button" aria-label={tShared("info.about", { label })} onClick={onClick}
      {...(hidden ? { disabled: true, tabIndex: -1, "aria-hidden": true, "data-lift-info": "" } : { "aria-haspopup": "dialog" as const })}
      className={cn(hidden && "pointer-events-none opacity-0", "relative inline-flex size-4 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring after:absolute after:-inset-2.5 after:content-['']", className)}>
      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" />
      </svg>
    </button>
  );
}

/**
 * The ⓘ for a value inside a `LiftCard` (a `Stat`, a score): in the resting card it lifts the card, where the
 * card's `info` has the explanation; in the lifted card it stays as an invisible placeholder, so the layout holds. Null outside a `LiftCard`.
 */
export function CardInfoButton({ label, className }: { label: string; className?: string }) {
  const lift = useLift();
  if (!lift) return null;
  return <LiftInfoButton label={label} onClick={lift.open} className={className} hidden={lift.lifted} />;
}
