import { Link } from "react-router-dom";
import { useId, type ButtonHTMLAttributes, type ComponentProps, type HTMLAttributes, type ReactNode } from "react";
import { Spinner } from "./forms";
import { InfoTip } from "./InfoTip";
import { CardInfoButton, useLift } from "./liftinfo";
import { cn } from "./cn";

export type Variant = "primary" | "outline" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-primary text-primary-foreground shadow-primary hover:opacity-90",
  outline: "border border-card-edge bg-control shadow-control hover:bg-accent",
  ghost: "hover:bg-accent",
  danger: "bg-danger text-white shadow-control hover:opacity-90",
};

/** `lg` is a card's one main action: a full-width pill (Skymning's button-height-lg). */
export type ButtonSize = "md" | "lg";
const sizes: Record<ButtonSize, string> = {
  md: "h-10 rounded-md px-4 text-sm font-medium",
  lg: "h-13 w-full rounded-full px-6 text-base font-semibold",
};

/** The classes of a Button, for a link that looks like one. */
export const buttonClass = (variant: Variant = "primary", size: ButtonSize = "md") =>
  cn("inline-flex items-center justify-center gap-2 transition duration-100 motion-safe:enabled:active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50", sizes[size], variants[variant]);

export function Button({ variant = "primary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: ButtonSize }) {
  return <button className={cn(buttonClass(variant, size), className)} {...p} />;
}

/** A round, icon-only control on the raised surface (44px, the smallest touch target), for a link or button that carries its own aria-label. */
export const raisedIconClass = "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-control text-foreground shadow-control transition duration-100 hover:bg-accent motion-safe:active:scale-95 focus-visible:outline-2 focus-visible:outline-ring";

/**
 * One of a row of quick actions: a raised 56px circle with a line icon in the primary colour and a short
 * label under it. A row holds up to four (`QuickActions`).
 */
const quickCircle = "relative flex size-14 items-center justify-center rounded-full border border-card-edge bg-control text-primary shadow-control transition duration-100 group-hover:bg-accent group-focus-visible:outline-2 group-focus-visible:outline-ring motion-safe:group-active:scale-95 [&_svg]:size-[22px]";
const quickLabel = "line-clamp-2 min-h-8 text-[13px] leading-4 font-medium";
/** A small tick on the circle: the action is done for today (a check-in made). */
const DoneMark = () => (
  <span className="absolute -top-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full bg-success text-background ring-2 ring-background">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
  </span>
);

/**
 * One of a row of quick actions: a raised 56px circle with a line icon in the primary colour and a short
 * label under it. A row holds up to four (`QuickActions`). `done` puts a small tick on the circle. For one
 * that goes to another page use `QuickLink`, so it is a real link. `busy` spins the icon while the action runs (the button stays at full strength so the motion reads).
 */
export function QuickAction({ icon, label, done, busy, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: ReactNode; label: string; done?: boolean; busy?: boolean }) {
  return (
    <button type="button" className={cn("group flex min-w-0 flex-col items-center gap-2 text-center focus-visible:outline-none disabled:opacity-60", busy && "disabled:opacity-100", className)} aria-busy={busy || undefined} {...p}>
      <span className={quickCircle} aria-hidden><span className={cn("flex", busy && "motion-safe:animate-spin")}>{icon}</span>{done && <DoneMark />}</span>
      <span className={quickLabel}>{label}</span>
    </button>
  );
}

export function QuickLink({ icon, label, to, className }: { icon: ReactNode; label: string; to: string; className?: string }) {
  return (
    <Link to={to} className={cn("group flex min-w-0 flex-col items-center gap-2 text-center focus-visible:outline-none", className)}>
      <span className={quickCircle} aria-hidden>{icon}</span>
      <span className={quickLabel}>{label}</span>
    </Link>
  );
}

export function QuickActions({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  return <div role="group" aria-label={label} className={cn("grid auto-cols-fr grid-flow-col gap-2 py-1", className)}>{children}</div>;
}

export function Card({ className, horizon, ...p }: ComponentProps<"div"> & { /** A thin dusk line along the top: for the page's one hero card. */ horizon?: boolean }) {
  // A clickable card lifts on hover, so the shadow hints that it can be pressed, and gives a little when pressed.
  return (
    <div className={cn("rounded-card border border-card-edge bg-card p-4 shadow-card", p.onClick && "cursor-pointer transition-[box-shadow,transform] duration-100 hover:shadow-card-hover motion-safe:active:scale-[0.99]",
      horizon && "relative overflow-hidden before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:[background:var(--horizon)]", className)} {...p} />
  );
}

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={cn("h-10 w-full rounded-md border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring", className)} {...p} />;
}

type Tone = "neutral" | "success" | "warning" | "danger" | "signature";
export type BadgeTone = Tone;
const tones: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  danger: "bg-danger/15 text-danger",
  /** The app's own highlight colour: today, new, featured. */
  signature: "bg-signature-soft text-signature-foreground",
};

export function Badge({ tone = "neutral", className, ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", tones[tone], className)} {...p} />;
}

/** Button that shows a spinner and busy label while its action runs. */
export function BusyButton({ busy, busyLabel, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: ButtonSize; busy: boolean; busyLabel?: string }) {
  return (
    <Button disabled={busy || p.disabled} {...p}>
      {busy ? <><Spinner />{busyLabel ?? "Working…"}</> : children}
    </Button>
  );
}

export function CardTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-2", className)}>
      <h2 className="text-sm font-semibold">{children}</h2>
      {action}
    </div>
  );
}

/**
 * Progress ring: the arc stops at 100 %, the centre keeps counting. With `segments` the arc is split
 * into parts in order (e.g. one per week), each in its own colour with a small gap between them;
 * their values should add up to `value`.
 */
export function Ring({ value, goal, size = 132, stroke = 10, segments, children }: {
  value: number; goal: number | null; size?: number; /** Line width; 10 suits the 132px ring, a small ring wants about size / 11. */ stroke?: number;
  segments?: { key: string; value: number; color: string }[]; children?: ReactNode;
}) {
  const r = size / 2 - stroke / 2 - 4;
  const c = 2 * Math.PI * r;
  const gid = svgId(useId());
  const share = goal ? Math.min(value / goal, 1) : 0;
  const arc = (key: string, from: number, len: number, color: string, cap: "round" | "butt") => (
    <circle key={key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap={cap}
      strokeDasharray={`${len} ${c}`} strokeDashoffset={-from} />
  );
  const parts = segments?.filter((s) => s.value > 0) ?? [];
  let arcs: ReactNode = null;
  if (goal && share > 0) {
    if (parts.length < 2) arcs = arc("all", 0, c * share, parts[0]?.color ?? `url(#${gid})`, "round");
    else {
      const gap = 3;
      let at = 0;
      arcs = parts.map((s) => {
        const len = Math.min(c * (s.value / goal), c * share - at);
        const node = len > gap ? arc(s.key, at, len - gap, s.color, "butt") : null;
        at += Math.max(len, 0);
        return node;
      });
    }
  }
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        {/* The svg is turned a quarter, so a top-to-bottom gradient runs left to right on screen. */}
        <defs><HorizonGradient id={gid} x2="0" y2="1" /></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        {arcs}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/**
 * A labelled number. `info` adds an ⓘ after the label with a one- or two-sentence explanation. Inside a
 * `LiftCard` the ⓘ lifts the card instead, so the card's own `info` must carry the explanation.
 */
export function Stat({ label, value, sub, tone, info }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "warning"; info?: ReactNode }) {
  const lift = useLift();
  return (
    <div>
      <div className="flex items-center gap-1 text-xs text-muted-foreground">{label}{info && (lift ? <CardInfoButton label={label} /> : <InfoTip label={label}>{info}</InfoTip>)}</div>
      <div className={cn("font-display text-2xl leading-tight font-medium tabular-nums", tone === "warning" && "text-warning")}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

/** useId() gives ids like ":r1:", which break inside url(#…). */
export const svgId = (id: string) => `h${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;

/** The horizon (skymning.css) as an SVG gradient: lavender into `to`, the app's signature by default. */
export function HorizonGradient({ id, to = "var(--horizon-end)", x2 = "1", y2 = "1" }: { id: string; to?: string; x2?: string; y2?: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
      <stop offset="0" style={{ stopColor: "var(--brand)" }} />
      <stop offset="1" style={{ stopColor: to }} />
    </linearGradient>
  );
}

/** The tile behind every app mark: the horizon from top left to bottom right. Draw the mark on top. */
export function MarkTile({ rx = 9, accent }: { rx?: number; /** The app's signature; defaults to the current app's. */ accent?: string }) {
  const id = svgId(useId());
  return (
    <>
      <defs><HorizonGradient id={id} to={accent ? `color-mix(in oklab, ${accent} 78%, var(--brand))` : undefined} /></defs>
      <rect width="32" height="32" rx={rx} fill={`url(#${id})`} />
    </>
  );
}
