import { useEffect, useRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ErrorCode, Player } from "@/shared/api";
import { t, tn, type MsgKey } from "../i18n";
import { Back, Face, TicketMark } from "./art";

export type Ground = "pink" | "sun" | "sky" | "lime" | "orange" | "ink";
const FILL = { pink: "bg-pink", sun: "bg-sun", sky: "bg-sky", lime: "bg-lime", orange: "bg-orange", paper: "bg-paper" };
type Fill = keyof typeof FILL;
const BIG = "chunk press flex min-h-16 w-full items-center justify-center rounded-[2rem] px-5 py-2 text-center font-display text-[1.3125rem]/[1.2] text-ink no-underline disabled:cursor-not-allowed disabled:opacity-60";

export const Button = ({ fill = "sun", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { fill?: Fill }) => <button type="button" {...p} className={`${BIG} ${FILL[fill]}`} />;
export const Anchor = ({ fill = "sun", ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { fill?: Fill }) => <a {...p} className={`${BIG} ${FILL[fill]}`} />;
export const LinkButton = ({ to, fill = "sun", children }: { to: string; fill?: Fill; children: ReactNode }) => <Link to={to} className={`${BIG} ${FILL[fill]}`}>{children}</Link>;
const QUIET = "flex min-h-11 w-full items-center justify-center text-center font-bold underline decoration-2 underline-offset-4 disabled:opacity-60";
export const Quiet = (p: ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className={QUIET} />;
export const QuietAnchor = (p: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...p} className={QUIET} />;
export const BackLink = ({ to }: { to: string }) => <Link to={to} aria-label={t("back")} className="flex size-13 items-center justify-center rounded-full border-4 border-ink bg-paper text-ink"><Back /></Link>;

let first = true;
/** One thing on each screen. The heading takes focus when the screen changes, so that a screen reader starts there. */
export function Screen({ ground, name, children, className }: { ground: Ground; name: string; children: ReactNode; className?: string }) {
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    document.title = `${name} · Spel`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue(`--${ground}`));
    if (first) { first = false; return; }
    window.scrollTo(0, 0);
    main.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [name, ground]);
  return (
    <main ref={main} className={`rays on-${ground} min-h-dvh`}>
      <div className={`mx-auto flex min-h-dvh w-full max-w-[27rem] flex-col gap-4 px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(1.625rem+env(safe-area-inset-bottom))] ${className ?? ""}`}>{children}</div>
    </main>
  );
}
export const Title = ({ children, className }: { children: ReactNode; className?: string }) => <h1 tabIndex={-1} className={className ?? "text-[2.25rem]"}>{children}</h1>;
export const Foot = ({ children }: { children: ReactNode }) => <div className="mt-auto flex flex-col gap-3 pt-2">{children}</div>;

export function Field({ label, id, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; id: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-bold">{label}</label>
      <input id={id} type="text" autoComplete="off" autoCorrect="off" spellCheck={false} aria-describedby={hint ? `${id}-hint` : undefined} {...p} className="h-14 w-full min-w-0 rounded-full border-4 border-ink bg-paper px-5 text-lg text-ink" />
      {hint && <p id={`${id}-hint`} className="pl-1 text-base">{hint}</p>}
    </div>
  );
}

const FAULTS: Partial<Record<ErrorCode | "network", MsgKey>> = { network: "error.net", gone: "error.gone", limited: "error.limited", full: "error.full", duplicate: "error.duplicate", late: "error.late" };
export const Fault = ({ code }: { code: ErrorCode | "network" | null }) => code && <p role="alert" className="rounded-3xl border-4 border-ink bg-paper px-4 py-3 text-ink">{t(FAULTS[code] ?? "error.server")}</p>;

export const tickets = (n: number) => tn("tickets", n);
/** Who this phone is, and what they have. */
export const Badge = ({ player, solo, lives }: { player: Player; solo?: boolean; lives: number | null }) => (
  <div className="flex min-h-12 items-center justify-between gap-2 font-display text-lg">
    {solo
      ? <span className="rounded-full border-3 border-ink bg-paper px-3.5 py-0.5 text-2xl" role="img" aria-label={tn("lives", lives ?? 0)}>{[0, 1, 2].map((i) => <span key={i} aria-hidden="true" className={i < (lives ?? 0) ? "text-[#d6127e]" : "text-ink/25"}>♥</span>)}</span>
      : <span className="flex min-w-0 items-center gap-2 rounded-full border-3 border-ink bg-paper py-0.5 pr-4 pl-1.5"><Face color={player.color} className="size-9" /><span className="truncate">{player.name}</span></span>}
    <span className="flex shrink-0 items-center gap-1.5 rounded-full border-3 border-ink bg-paper px-3 py-1.5"><TicketMark />{tickets(player.tickets)}</span>
  </div>
);
