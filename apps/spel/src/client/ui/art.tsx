import { useMemo } from "react";
import { encode } from "uqr";
import { t } from "../i18n";

const INK = "var(--ink)";
/** One for each place in a game (MAX_PLAYERS). Ink reads on all of them. */
export const COLORS = ["#ffdd1f", "#2fd0f5", "#9be815", "#ff8f1a", "#ff8cc6", "#b99cff", "#ffffff", "#ff7a6b", "#7ff0c0", "#8fb4ff", "#f3c18b", "#cfd3dc"];

/** A player: a popped kernel with a face. Eyes are closed while it thinks. */
export function Face({ color, className, thinking }: { color: number; className?: string; thinking?: boolean }) {
  const fill = COLORS[color % COLORS.length], puffs = [[14, 23, 11], [42, 23, 11], [28, 15, 13], [28, 35, 17]];
  return (
    <svg viewBox="0 0 56 56" aria-hidden="true" className={`block shrink-0 ${className ?? "size-10"}`}>
      {puffs.map(([x, y, r]) => <circle key={`${x}${y}`} cx={x} cy={y} r={r + 1.5} fill={INK} />)}
      {puffs.map(([x, y, r]) => <circle key={`${x}${y}`} cx={x} cy={y} r={r - 2} fill={fill} />)}
      {thinking
        ? <path d="M15 29q5-6 9 0M32 29q5-6 9 0" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
        : <><circle cx="20" cy="28" r="3.8" fill={INK} /><circle cx="36" cy="28" r="3.8" fill={INK} /></>}
      <path d="M21 38q7 7 14 0" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

const PUFFS: [number, number, number, string][] = [[62, 92, 30, "#fff6d0"], [100, 66, 34, "#fff"], [146, 58, 36, "#fff6d0"], [190, 76, 32, "#fff"], [206, 104, 26, "#fff6d0"], [130, 96, 34, "#fff"], [86, 110, 26, "#ffe98a"], [170, 108, 28, "#ffe98a"]];
/** The bucket. Blindfolded while an answer is secret. */
export function Popcorn({ blind, className }: { blind?: boolean; className?: string }) {
  return (
    <svg viewBox="-4 10 268 292" aria-hidden="true" className={`wobble block ${className ?? ""}`}>
      <path d="M44 190C14 186 4 160 8 136M216 190c30-4 40-30 36-54" fill="none" stroke={blind ? "#ff79bd" : INK} strokeWidth="9" strokeLinecap="round" />
      <path d="M96 280v16M164 280v16" stroke={INK} strokeWidth="12" strokeLinecap="round" />
      {PUFFS.map(([x, y, r, c]) => <circle key={x} cx={x} cy={y} r={r} fill={c} stroke={INK} strokeWidth="6" />)}
      <path d="M42 118h176l-22 168H64z" fill="#fff" />
      <path d="M42 118h35l6 168H64zM112 118h36l-4 168h-28zM183 118h35l-22 168h-19z" fill="var(--pink)" />
      <path d="M42 118h176l-22 168H64z" fill="none" stroke={INK} strokeWidth="7" strokeLinejoin="round" />
      {blind ? (
        <>
          <path d="M58 160l146-4-4 48-138 2z" fill="var(--sun)" stroke={INK} strokeWidth="6" strokeLinejoin="round" />
          <path d="M200 168l40-14-12 24 18 14-44 0z" fill="var(--sun)" stroke={INK} strokeWidth="6" strokeLinejoin="round" />
          <path d="M112 228c12-10 28-10 40 0" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="104" cy="182" r="19" fill="#fff" stroke={INK} strokeWidth="5" /><circle cx="158" cy="182" r="19" fill="#fff" stroke={INK} strokeWidth="5" />
          <circle cx="109" cy="178" r="8" fill={INK} /><circle cx="163" cy="178" r="8" fill={INK} />
          <path d="M104 214c10 26 44 26 54 0z" fill={INK} /><path d="M118 226c8 8 20 8 27 0-6-5-20-5-27 0z" fill="var(--pink)" />
        </>
      )}
    </svg>
  );
}

const TICKET = "M20 4h302a14 14 0 0 1 14 14v32a22 22 0 0 0 0 44v30a14 14 0 0 1-14 14H20a14 14 0 0 1-14-14V94a22 22 0 0 0 0-44V18A14 14 0 0 1 20 4z";
/** A ticket won. Row and seat are the film's year. */
export function Ticket({ year, count }: { year: number; count: number }) {
  return (
    <div className="drop relative mx-auto aspect-[342/150] w-full max-w-[21.5rem] -rotate-3">
      {count > 1 && <svg viewBox="0 0 342 150" aria-hidden="true" className="absolute inset-0 rotate-6 overflow-visible"><path d={TICKET} fill="var(--pink)" stroke={INK} strokeWidth="5" /></svg>}
      <svg viewBox="0 0 342 150" aria-hidden="true" className="absolute inset-0 overflow-visible">
        <path d={TICKET} fill={INK} transform="translate(0 7)" /><path d={TICKET} fill="var(--sun)" stroke={INK} strokeWidth="5" />
        <path d="M244 10v124" stroke={INK} strokeWidth="5" strokeDasharray="2 12" strokeLinecap="round" />
      </svg>
      <div className="absolute inset-y-0 left-[11%] flex w-[58%] flex-col justify-center gap-1">
        <span className="font-display text-[1.75rem]/[1.1]">{count > 1 ? t("ticket.many", { count }) : t("ticket.one")}</span>
        <span className="text-[0.9375rem]/[1.25]">{t("ticket.use")}</span>
      </div>
      <div className="absolute inset-y-0 left-[75%] flex flex-col justify-center text-[0.9375rem]/[1.2]" aria-hidden="true">
        <span>{t("ticket.row", { row: Math.floor(year / 100) })}</span><span>{t("ticket.seat")}</span>
        <span className="font-display text-3xl">{String(year % 100).padStart(2, "0")}</span>
      </div>
    </div>
  );
}
export const TicketMark = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" aria-hidden="true" className={`block shrink-0 ${className ?? "size-6"}`}><path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z" fill="var(--sun)" stroke={INK} strokeWidth="2" strokeLinejoin="round" /></svg>;
export const Play = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" aria-hidden="true" className={className}><path d="M7 4.5v15l12.5-7.5z" fill={INK} /></svg>;
export const Check = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className ?? "size-5"}`}><path d="M4 12.5l5.5 5.5L20 6.5" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export const Back = () => <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** The way into a game, for a camera. */
export function Qr({ url, className }: { url: string; className?: string }) {
  const { d, size } = useMemo(() => {
    const { data, size } = encode(url, { ecc: "M", border: 2 });
    return { size, d: data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("") };
  }, [url]);
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t("qr", { url })} shapeRendering="crispEdges" className={className}><rect width={size} height={size} fill="#fff" /><path d={d} fill={INK} /></svg>;
}
