import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ComponentProps, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { tShared } from "@homelab/i18n";
import { cn } from "./cn";
import { Card } from "./components";

/** A tap on one of these inside a card does its own thing and never lifts the card. */
const INTERACTIVE = "button, a, input, select, textarea, label, summary, [role=button], [role=tab], [role=radio], [role=switch], [data-no-lift]";
const DURATION = 260;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A card that lifts toward the user like a modal when tapped (anywhere but on its own buttons and links) or
 * opened from its ⓘ: it grows from where it sits to the middle of the screen, the page behind sinks back,
 * dims and blurs, and Esc, a tap outside or the close button puts it back. The card's spot on the page is
 * kept (invisible) while it is lifted, so nothing jumps. See docs/decisions/fartlek-lift-cards.md.
 */
export function useLiftCard() {
  const [lifted, setLifted] = useState(false);
  const source = useRef<HTMLDivElement>(null);
  /** What had focus before lifting, to give it back on close. */
  const returnFocus = useRef<HTMLElement | null>(null);

  const open = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setLifted(true);
  }, []);
  const onClose = useCallback(() => {
    setLifted(false);
    returnFocus.current?.focus?.({ preventScroll: true });
  }, []);

  /** Card onClick: lift unless the tap was on something interactive inside it or text was being selected. */
  const onCardClick = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    if (lifted || e.defaultPrevented) return;
    const t = e.target as Element;
    const hit = t.closest(INTERACTIVE);
    if (hit && e.currentTarget.contains(hit)) return;
    if (window.getSelection()?.toString()) return;
    open();
  }, [lifted, open]);

  return { lifted, open, onClose, onCardClick, source };
}

/** The lifted copy of a card, portalled above the page. `children` is the card's content, laid out at the larger size. */
export function LiftedCard({ source, label, onClose, children, className }: {
  source: RefObject<HTMLElement | null>;
  label: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const closing = useRef(false);

  /** Transform that puts the panel over the source card (same top-left, same width). */
  const fromSource = useCallback(() => {
    const s = source.current?.getBoundingClientRect();
    const p = panel.current?.getBoundingClientRect();
    if (!s || !p || !p.width) return null;
    return `translate(${s.left - p.left}px, ${s.top - p.top}px) scale(${s.width / p.width})`;
  }, [source]);

  /** The part that slides out from the card's bottom once it has lifted (the ⓘ text), with the gap above it. */
  const reveal = useCallback(() => {
    const el = panel.current?.querySelector<HTMLElement>("[data-lift-reveal]");
    if (!el) return null;
    const gap = parseFloat(getComputedStyle(el.parentElement!).rowGap) || 0;
    return { el, gap };
  }, []);
  const folded = (gap: number) => ({ height: "0px", marginTop: `${-gap}px`, opacity: 0 });

  useLayoutEffect(() => {
    const main = document.querySelector<HTMLElement>("main");
    const still = reducedMotion();
    // The page sinks back around the middle of what is on screen, not the middle of the whole page.
    if (main) {
      const r = main.getBoundingClientRect();
      main.style.transformOrigin = `50% ${window.innerHeight / 2 - r.top}px`;
      main.classList.add("lift-behind");
    }
    document.documentElement.classList.add("lift-open");
    const p = panel.current;
    if (p) {
      // Place the card for its full height (text out), so that the text later grows downward from the
      // card's bottom edge instead of the whole card re-centring.
      p.style.marginTop = `${Math.max(12, (window.innerHeight - p.getBoundingClientRect().height) / 2)}px`;
    }
    const r = reveal();
    // Start from the text's natural size, also when the effect runs a second time (React's strict mode).
    if (r) { r.el.getAnimations().forEach((x) => x.cancel()); Object.assign(r.el.style, { height: "", marginTop: "", opacity: "", overflow: "" }); }
    if (!still && p) {
      const h = r?.el.offsetHeight ?? 0;
      if (r) Object.assign(r.el.style, folded(r.gap), { overflow: "hidden" });
      const from = fromSource();
      if (from) {
        p.animate([{ transform: from, opacity: 0.85 }, { transform: "none", opacity: 1 }], { duration: DURATION, easing: EASE });
        backdrop.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DURATION, easing: "ease-out" });
      }
      if (r) {
        const f = folded(r.gap);
        const a = r.el.animate([f, { height: `${h}px`, marginTop: "0px", opacity: 1 }], { duration: 340, delay: DURATION * 0.75, easing: EASE, fill: "both" });
        Object.assign(r.el.style, { height: "", marginTop: "", opacity: "" });
        a.onfinish = () => { r.el.style.overflow = ""; a.cancel(); };
      }
    }
    // Focus the dialog itself: screen readers announce it, Tab reaches the close button, and no focus ring flashes on a tap.
    panel.current?.focus({ preventScroll: true });
    return () => {
      main?.classList.remove("lift-behind");
      document.documentElement.classList.remove("lift-open");
    };
  }, [fromSource, reveal]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    document.querySelector("main")?.classList.remove("lift-behind");
    const p = panel.current;
    if (reducedMotion() || !p) { onClose(); return; }
    p.scrollTop = 0;
    const back = () => {
      const to = fromSource();
      if (!to) { onClose(); return; }
      const a = p.animate([{ transform: "none", opacity: 1 }, { transform: to, opacity: 0.85 }], { duration: DURATION * 0.8, easing: EASE, fill: "forwards" });
      backdrop.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DURATION * 0.8, easing: "ease-in", fill: "forwards" });
      a.onfinish = onClose;
    };
    // Fold the text back into the card's bottom first, then put the card back.
    const r = reveal();
    if (!r) { back(); return; }
    r.el.getAnimations().forEach((x) => x.cancel());
    r.el.style.overflow = "hidden";
    const fold = r.el.animate([{ height: `${r.el.offsetHeight}px`, marginTop: "0px", opacity: 1 }, folded(r.gap)], { duration: 200, easing: "ease-in", fill: "forwards" });
    fold.onfinish = back;
  }, [fromSource, reveal, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
      // Keep Tab inside the lifted card, as in any modal.
      if (e.key === "Tab" && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter((n) => !n.hasAttribute("disabled"));
        if (!f.length) return;
        const first = f[0]!, last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [close]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center px-3 sm:px-6"
      onMouseDown={(e) => { if (e.target === e.currentTarget || e.target === backdrop.current) close(); }}>
      <div ref={backdrop} aria-hidden className="absolute inset-0 bg-overlay backdrop-blur-[3px]" />
      <div ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
        className={cn("relative max-h-[calc(100dvh-24px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-xl shrink-0 origin-top-left overflow-y-auto [&>*]:shrink-0 overscroll-contain rounded-xl border border-card-edge bg-card p-5 shadow-lg outline-none sm:max-h-[90dvh]", className)}>
        <button type="button" aria-label={tShared("common.close")} onClick={close}
          className="absolute top-2.5 right-2.5 z-10 inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** The ⓘ on a liftable card: same look as `InfoTip`, but it lifts the card, where the explanation is shown in full. */
export function LiftInfoButton({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" aria-label={tShared("info.about", { label })} aria-haspopup="dialog" onClick={onClick}
      className={cn("relative inline-flex size-4 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring after:absolute after:-inset-2.5 after:content-['']", className)}>
      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" />
      </svg>
    </button>
  );
}

/** What a `LiftCard` hands its content: whether it is lifted, the ⓘ for the title (resting only) and the ⓘ text (lifted only). */
export interface LiftSlots {
  lifted: boolean;
  /** The ⓘ to put after the title; null when lifted or without `info`. */
  infoButton: ReactNode;
  /** The ⓘ text, to put right under the chart; null when resting or without `info`. */
  infoText: ReactNode;
}

/**
 * A `Card` that lifts like a modal (see `useLiftCard`). `children` is called twice, for the card in place
 * and for the lifted copy, and decides where the ⓘ and its text go.
 */
export function LiftCard({ title, info, className, children, ...rest }: Omit<ComponentProps<"div">, "children" | "title" | "onClick" | "ref"> & {
  title: string;
  info?: ReactNode;
  children: (s: LiftSlots) => ReactNode;
}) {
  const lift = useLiftCard();
  const slots = (lifted: boolean): LiftSlots => ({
    lifted,
    infoButton: info && !lifted ? <LiftInfoButton label={title} onClick={lift.open} /> : null,
    infoText: info && lifted ? (
      <div data-lift-reveal className="flex gap-2 text-sm leading-relaxed text-foreground">
        <svg viewBox="0 0 24 24" className="mt-[3px] size-4 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" />
        </svg>
        <div className="min-w-0">{info}</div>
      </div>
    ) : null,
  });
  return (
    <>
      <Card ref={lift.source} onClick={lift.onCardClick} className={cn(lift.lifted && "invisible", className)} {...rest}>
        {children(slots(false))}
      </Card>
      {lift.lifted && (
        <LiftedCard source={lift.source} label={title} onClose={lift.onClose} className={className}>
          {children(slots(true))}
        </LiftedCard>
      )}
    </>
  );
}
