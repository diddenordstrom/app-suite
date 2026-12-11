import type { ReactNode } from "react";
import { Badge, IconButton } from "./ui";
import { t } from "./i18n";

type Tone = "success" | "warning" | "signature";

/**
 * One connection in Settings: a tile, the name with a status badge, one line on how it is doing, the one
 * action used most, and a chevron that folds out the rest (docs/decisions/fartlek-connectors.md).
 */
export function ConnectionRow({ id, icon, title, badge, summary, action, open, onToggle, notice, children, tour }: {
  id: string;
  icon: ReactNode;
  title: string;
  badge?: { tone: Tone; label: string } | null;
  summary: ReactNode;
  action?: ReactNode;
  open: boolean;
  /** Leave out when there is nothing to fold out. */
  onToggle?: () => void;
  /** Shown under the row whether it is open or not: a sync result, an error. */
  notice?: ReactNode;
  children?: ReactNode;
  tour?: string;
}) {
  return (
    <div id={id} data-tour={tour} className="scroll-mt-4 px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="grid size-10 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h3 className="text-sm font-semibold">{title}</h3>
            {badge && (badge.tone === "signature"
              ? <span className="inline-flex rounded-full bg-signature-soft px-2 py-0.5 text-xs font-medium text-signature-foreground">{badge.label}</span>
              : <Badge tone={badge.tone}>{badge.label}</Badge>)}
          </div>
          <div className="text-sm text-muted-foreground">{summary}</div>
        </div>
        {/* On a phone the action wraps to its own line under the text, so the name and status keep their room. */}
        {action && <div className="order-last w-full pl-13 sm:order-none sm:w-auto sm:shrink-0 sm:pl-0">{action}</div>}
        {onToggle && (
          <IconButton label={t(open ? "conn.less" : "conn.more", { name: title })} aria-expanded={open} aria-controls={`${id}-body`}
            className={open ? "bg-accent text-accent-foreground" : undefined} onClick={onToggle}>
            <ChevronIcon up={open} />
          </IconButton>
        )}
      </div>
      {notice && <div className="mt-2 space-y-1 empty:hidden sm:pl-13">{notice}</div>}
      {open && children && <div id={`${id}-body`} className="mt-3 space-y-3 border-t border-border pt-3 sm:ml-13">{children}</div>}
    </div>
  );
}

/** A labelled group of connection rows in one card. */
export function ConnectionGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="px-1 text-xs font-semibold text-muted-foreground">{title}</h3>
      <div className="divide-y divide-border rounded-lg border border-card-edge bg-card shadow-card">{children}</div>
    </div>
  );
}

const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, className: "size-5" } as const;

export const WatchIcon = () => <svg {...svg}><rect x="6" y="6" width="12" height="12" rx="3" /><path d="M9 6V3h6v3M9 18v3h6v-3M12 10v2l1.5 1" /></svg>;
export const CalendarIcon = () => <svg {...svg}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>;
/** intervals.icu: a heartbeat line like its logo's (a line icon, not the logo; docs/decisions/fartlek-connectors.md). */
export const PulseIcon = () => <svg {...svg}><path d="M2 13h5l1.5 2.5L11.5 4l3 16 2-7h5.5" /></svg>;
/** Strava: a phone, since this is for runners who record with its app (a line icon, not the logo). */
export const PhoneIcon = () => <svg {...svg}><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>;
export const CloudIcon = () => <svg {...svg}><path d="M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.5a4.5 4.5 0 0 1 .5 9.5z" /></svg>;
export const FileIcon = () => <svg {...svg}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5" /></svg>;
const ChevronIcon = ({ up }: { up: boolean }) => <svg {...svg} className="size-4.5"><path d={up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} /></svg>;
