import { useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";
import { CloseIcon } from "./icons";

const EASE = "cubic-bezier(0.22, 0.9, 0.24, 1)";
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The print lifted off the wall, as large as the screen lets it be, with everything else in shade. It starts where the
 * small one hangs (`from`) and goes back there. A tap anywhere puts it down.
 */
export function Preview({ from, label, children, onDown, page, paper }: { from: () => DOMRect | null; label: string; children: ReactNode; onDown: () => void; page: { w: number; h: number }; /** When it is dark. */ paper?: string }) {
  const sheet = useRef<HTMLDivElement>(null), shade = useRef<HTMLDivElement>(null), close = useRef<HTMLButtonElement>(null), leaving = useRef(false);
  const move = useCallback((down: boolean) => {
    const s = sheet.current, a = from(), b = s?.getBoundingClientRect();
    const steps: Keyframe[] = !s || !a || !b || calm() ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})` }, { transform: "none" }];
    const how: KeyframeAnimationOptions = { duration: calm() ? 120 : down ? 300 : 460, easing: EASE, fill: "both", direction: down ? "reverse" : "normal" };
    shade.current?.animate([{ opacity: 0 }, { opacity: 1 }], how);
    return s?.animate(steps, how).finished;
  }, [from]);
  const down = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    void Promise.resolve(move(true)).catch(() => undefined).then(onDown);
  }, [move, onDown]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    close.current?.focus({ preventScroll: true });
    void move(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") down();
      // There is one thing to press, so the focus has nowhere else to go.
      if (e.key === "Tab") { e.preventDefault(); close.current?.focus(); }
    };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = scroll; before?.focus?.({ preventScroll: true }); };
  }, [move, down]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={label} onClick={down} className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center">
      <div ref={shade} className="absolute inset-0 bg-[rgb(28_20_20/0.72)] backdrop-blur-[3px]" />
      <div ref={sheet} style={{ aspectRatio: `${page.w} / ${page.h}`, "--wide": page.w / page.h, ...(paper && { background: paper }) } as CSSProperties} className="relative w-[min(calc(100vw-1.25rem),calc((100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))*var(--wide)))] bg-[#fbf9f5] shadow-[0_30px_90px_rgb(0_0_0/0.45)] will-change-transform">{children}</div>
      <button ref={close} type="button" onClick={(e) => { e.stopPropagation(); down(); }} aria-label={t("common.close")} className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] right-3 inline-flex size-12 items-center justify-center rounded-[46%_54%_52%_48%/55%_47%_53%_45%] bg-[#fbf9f5] text-[#2f272a] shadow-lg focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#fbf9f5]"><CloseIcon /></button>
    </div>,
    document.body,
  );
}
