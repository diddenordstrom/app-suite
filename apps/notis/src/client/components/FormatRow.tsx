import type { ReactNode } from "react";
import { type Edit, togglePrefix, toggleWrap } from "@/shared/markdown";
import { t } from "../i18n";

const s = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", className: "size-5", "aria-hidden": true } as const;
type Key = "heading" | "bold" | "bullets" | "boxes" | "quote";
const TOOLS: { key: Key; icon: ReactNode; run: (text: string, a: number, b: number) => Edit }[] = [
  { key: "heading", icon: <span className="font-display text-xl font-semibold">H</span>, run: (x, a, b) => togglePrefix(x, a, b, "## ") },
  { key: "bold", icon: <span className="text-lg font-extrabold">B</span>, run: (x, a, b) => toggleWrap(x, a, b, "**") },
  { key: "bullets", icon: <svg {...s}><path d="M9 7h11M9 12h11M9 17h11M4.500 7h.01M4.500 12h.01M4.500 17h.01" /></svg>, run: (x, a, b) => togglePrefix(x, a, b, "- ") },
  { key: "boxes", icon: <svg {...s}><path d="M4 6.500l1.500 1.500L8 5M4 16.500l1.500 1.500L8 15M12 7h8M12 17h8" /></svg>, run: (x, a, b) => togglePrefix(x, a, b, "- [ ] ") },
  { key: "quote", icon: <svg {...s}><path d="M5 5v14M10 8h10M10 12h10M10 16h6" /></svg>, run: (x, a, b) => togglePrefix(x, a, b, "> ") },
];

/** Marks for those who don't remember Markdown's; each takes itself off again. The field keeps its focus and keyboard. */
export function FormatRow({ area, apply }: { area: () => HTMLTextAreaElement | null; apply: (e: Edit) => void }) {
  return (
    <div role="toolbar" aria-label={t("format.title")} className="flex justify-between border-t border-border">
      {TOOLS.map(({ key, icon, run }) => (
        <button key={key} type="button" aria-label={t(`format.${key}`)} title={t(`format.${key}`)} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
          onClick={() => { const el = area(); if (el) apply(run(el.value, el.selectionStart, el.selectionEnd)); }}
          className="inline-flex size-12 items-center justify-center focus-visible:outline-2 focus-visible:outline-ring motion-safe:active:scale-95">{icon}</button>
      ))}
    </div>
  );
}
