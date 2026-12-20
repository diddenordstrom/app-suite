import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";
import { tShared } from "@homelab/i18n";

/**
 * Bottom sheet on phones, centered dialog on larger screens. `dismissable={false}` leaves out the close button and
 * ignores Escape and taps outside, for a flow that must not be clicked away by mistake (its own buttons end it).
 * `fullScreen` makes it a whole page on phones instead of a sheet, for a flow that is the screen until it is done (a
 * sheet reads as something to swipe away); `top` goes above the title and `footer` stays at the bottom while the rest scrolls.
 */
export function Dialog({ open, onClose, title, children, className, dismissable = true, fullScreen = false, top, footer }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; className?: string; dismissable?: boolean;
  fullScreen?: boolean; top?: ReactNode; footer?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Focus lands on the dialog itself (no ring), not on the first thing in it, unless something inside asked for it.
    if (box.current && !box.current.contains(document.activeElement)) box.current.focus({ preventScroll: true });
    // A dialog opened from another one sits after it in <body>; Escape closes only the top one.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !dismissable) return;
      if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].at(-1) !== box.current) return;
      onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, dismissable]);

  if (!open) return null;
  const close = dismissable && <button type="button" aria-label={tShared("common.close")} onClick={onClose} className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent">
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
  </button>;
  if (fullScreen) {
    return createPortal(
      <div className="fixed inset-0 z-50 flex justify-center bg-background sm:items-center sm:bg-overlay sm:p-4" onMouseDown={(e) => { if (dismissable && e.target === e.currentTarget) onClose(); }}>
        <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" className={cn("flex h-dvh outline-none w-full flex-col bg-background sm:h-auto sm:max-h-[92dvh] sm:max-w-lg sm:rounded-xl sm:border sm:border-border sm:shadow-lg", className)}>
          <div className="flex-1 overflow-y-auto px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-4 sm:p-5">
            {top}
            <div className="mb-3 flex items-start justify-between gap-2">
              <h2 className="text-2xl font-semibold sm:text-lg">{title}</h2>
              {close}
            </div>
            {children}
          </div>
          {footer && <div className="border-t border-border px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:border-0 sm:pt-0 sm:pb-5">{footer}</div>}
        </div>
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-overlay sm:items-center sm:p-4" onMouseDown={(e) => { if (dismissable && e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" className={cn("max-h-[92dvh] outline-none w-full overflow-y-auto rounded-t-xl border border-border bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lg sm:max-w-lg sm:rounded-xl", className)}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          {close}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/**
 * A sheet's or dialog's main buttons, pinned to its bottom edge while the content above scrolls, so
 * "Next" or "Save" is never below the fold. Use it as the last child of a (non-full-screen) Dialog.
 */
export function DialogActions({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn(
      "sticky bottom-[calc(-1rem-env(safe-area-inset-bottom))] z-10 -mx-4 mt-4 -mb-[calc(1rem+env(safe-area-inset-bottom))] flex flex-wrap items-center justify-end gap-2 border-t border-border bg-background px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]",
      className,
    )}>{children}</div>
  );
}
