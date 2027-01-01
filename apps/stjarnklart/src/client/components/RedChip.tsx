import { t } from "../i18n";
import { setRed, useRed } from "../red";

/** On every page, since the light has to go out wherever one is. The words are on the sky's own button. */
export function RedChip({ className = "" }: { className?: string }) {
  const red = useRed(), name = t(red ? "red.off" : "red.on");
  return (
    <button type="button" aria-label={name} title={name} onClick={() => setRed(!red)} className={`grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring md:hidden ${red ? "bg-primary text-primary-foreground" : "bg-card"} ${className}`}>
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8.5 8h7l-1.5 4v8.5h-4V12zM8.5 8V5.5h7V8" /><path d="M12 2v1M6.5 3l.7.8M17.5 3l-.7.8" /></svg>
    </button>
  );
}
