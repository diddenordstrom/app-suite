import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ComponentProps, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { tShared } from "@homelab/i18n";
import { cn } from "./cn";
import { Card } from "./components";
import { LiftContext, LiftInfoButton } from "./liftinfo";

/** A tap on one of these inside a card does its own thing and never lifts the card. */
const INTERACTIVE = "button, a, input, select, textarea, label, summary, [role=button], [role=tab], [role=radio], [role=switch], [data-no-lift]";
/** A tap on one of these inside the lifted card does not close it: its controls, and a chart that is read by tapping. */
const KEEPS_OPEN = `${INTERACTIVE}, [data-scrub]`;
const DURATION = 320;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A card that lifts toward the user like a modal when tapped (anywhere but on its own buttons and links) or
 * opened from its ⓘ: it grows from where it sits to the middle of the screen, the page behind sinks back,
 * dims and blurs, and Esc, a tap outside or on the lifted card itself, or the close button puts it back. The card's spot on the page is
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

  /** The part that slides out from the card's bottom while it lifts (the ⓘ text), with the gap above it. */
  const reveal = useCallback(() => {
    const el = panel.current?.querySelector<HTMLElement>("[data-lift-reveal]");
    if (!el) return null;
    // Folded, its top margin (its own, normally 0) becomes minus the parent's gap, so it takes no room at all.
    const own = parseFloat(getComputedStyle(el).marginTop) || 0;
    const gap = parseFloat(getComputedStyle(el.parentElement!).rowGap) || 0;
    return { el, gap, own };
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
    // The lifted copy is laid out exactly like the card it came from (same width, same padding), so no line wraps
    // differently, and the lift is a plain move with no scaling (scaling re-rasterises the text and flickers at the end).
    const src = source.current;
    if (p && src) {
      const cs = getComputedStyle(src);
      const w = Math.min(src.getBoundingClientRect().width, document.documentElement.clientWidth - 24);
      Object.assign(p.style, { width: `${w}px`, maxWidth: "none", padding: cs.padding });
    }
    // Start from the text's natural size, also when the effect runs a second time (React's strict mode).
    const prev = p?.querySelector<HTMLElement>("[data-lift-reveal]");
    p?.getAnimations().forEach((x) => x.cancel());
    if (prev) { prev.getAnimations().forEach((x) => x.cancel()); Object.assign(prev.style, { height: "", marginTop: "", opacity: "", overflow: "" }); }
    if (p) {
      // Place the card for its full height (text out), so that the text later grows downward from the
      // card's bottom edge instead of the whole card re-centring.
      p.style.marginTop = `${Math.max(12, (window.innerHeight - p.getBoundingClientRect().height) / 2)}px`;
    }
    const r = reveal();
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
        const a = r.el.animate([f, { height: `${h}px`, marginTop: `${r.own}px`, opacity: 1 }], { duration: DURATION, easing: EASE, fill: "both" });
        Object.assign(r.el.style, { height: "", marginTop: "", opacity: "" });
        a.onfinish = () => { r.el.style.overflow = ""; a.cancel(); };
      }
    }
    // The ⓘ keeps its place in the lifted copy but fades out (and back in on close).
    if (!still) p?.querySelectorAll<HTMLElement>("[data-lift-info]").forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DURATION, easing: "ease-out", fill: "both" }));
    // Focus the dialog itself: screen readers announce it, Tab reaches the close button, and no focus ring flashes on a tap.
    panel.current?.focus({ preventScroll: true });
    return () => {
      main?.classList.remove("lift-behind");
      document.documentElement.classList.remove("lift-open");
    };
  }, [fromSource, reveal, source]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const main = document.querySelector<HTMLElement>("main");
    const p = panel.current;
    if (reducedMotion() || !p) { main?.classList.remove("lift-behind"); onClose(); return; }
    p.scrollTop = 0;
    // Aim the card at where it will sit once the page behind is back at full size, not where it sits
    // now: put the page back at once to measure, then let it grow back in step with the card, with the
    // same duration and easing, so the card lands exactly on its spot.
    const shrunk = main ? getComputedStyle(main) : null;
    const from = shrunk ? { transform: shrunk.transform, filter: shrunk.filter } : null;
    if (main) { main.style.transition = "none"; main.classList.remove("lift-behind"); }
    const to = fromSource();
    if (main && from) {
      main.animate([from, { transform: "none", filter: "none" }], { duration: DURATION * 0.8, easing: EASE })
        .onfinish = () => { main.style.transition = ""; };
    }
    if (!to) { onClose(); return; }
    // The text folds back into the card's bottom while the card goes back: one movement, like the lift.
    const r = reveal();
    if (r) {
      r.el.getAnimations().forEach((x) => x.cancel());
      r.el.style.overflow = "hidden";
      r.el.animate([{ height: `${r.el.offsetHeight}px`, marginTop: `${r.own}px`, opacity: 1 }, folded(r.gap)], { duration: DURATION * 0.8, easing: EASE, fill: "forwards" });
    }
    p.querySelectorAll<HTMLElement>("[data-lift-info]").forEach((el) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DURATION * 0.8, easing: "ease-in", fill: "forwards" }));
    const a = p.animate([{ transform: "none" }, { transform: to }], { duration: DURATION * 0.8, easing: EASE, fill: "forwards" });
    backdrop.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DURATION * 0.8, easing: "ease-in", fill: "forwards" });
    a.onfinish = onClose;
  }, [fromSource, reveal, onClose]);

  /** Tap on the lifted card: put it back, so nobody has to reach for the corner. */
  const onPanelClick = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    const t = e.target as Element;
    // Portalled children (a toggletip's bubble) bubble here through React without being inside the card.
    if (e.defaultPrevented || !e.currentTarget.contains(t)) return;
    const hit = t.closest(KEEPS_OPEN);
    if (hit && hit !== e.currentTarget && e.currentTarget.contains(hit)) return;
    if (window.getSelection()?.toString()) return;
    close();
  }, [close]);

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
      <div ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={onPanelClick}
        className={cn("relative max-h-[calc(100dvh-24px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-xl shrink-0 origin-top-left overflow-y-auto [&>*]:shrink-0 overscroll-contain rounded-card border border-card-edge bg-card p-4 shadow-lg outline-none sm:max-h-[90dvh]", className)}>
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

/** What a `LiftCard` hands its content: whether it is lifted, the ⓘ for the title (resting only) and the ⓘ text (lifted only). */
export interface LiftSlots {
  lifted: boolean;
  /** The ⓘ to put after the title; invisible but in place when lifted (so nothing shifts), null without `info`. */
  infoButton: ReactNode;
  /** The ⓘ text, to put right under the chart; null when resting or without `info`. */
  infoText: ReactNode;
}

/**
 * A `Card` that lifts like a modal (see `useLiftCard`). `children` is called twice, for the card in place
 * and for the lifted copy, and decides where the ⓘ and its text go.
 */
export function LiftCard({ title, info, infoClassName, className, children, ...rest }: Omit<ComponentProps<typeof Card>, "children" | "title" | "onClick" | "ref"> & {
  title: string;
  info?: ReactNode;
  /** Extra classes on the ⓘ text, such as a top margin in a card that is not a flex column. */
  infoClassName?: string;
  children: (s: LiftSlots) => ReactNode;
}) {
  const lift = useLiftCard();
  const slots = (lifted: boolean): LiftSlots => ({
    lifted,
    infoButton: info ? <LiftInfoButton label={title} onClick={lift.open} hidden={lifted} /> : null,
    infoText: info && lifted ? (
      <div data-lift-reveal className={cn("flex gap-2 text-sm leading-relaxed text-foreground", infoClassName)}>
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
        <LiftContext.Provider value={{ lifted: false, open: lift.open }}>{children(slots(false))}</LiftContext.Provider>
      </Card>
      {lift.lifted && (
        <LiftedCard source={lift.source} label={title} onClose={lift.onClose} className={className}>
          <LiftContext.Provider value={{ lifted: true, open: lift.open }}>{children(slots(true))}</LiftContext.Provider>
        </LiftedCard>
      )}
    </>
  );
}
