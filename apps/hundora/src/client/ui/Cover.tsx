import { useState } from "react";
import { cn } from "@homelab/ui";
import type { BookBrief, Found } from "@/shared/api";
import { t } from "../i18n";
import { drawing, wrapTitle } from "./cover";

/** The book's picture, or one drawn from its title in the app's own colours when there is none. */
export function Cover({ book, className, onGreen }: { book: Pick<BookBrief, "id" | "title" | "cover">; className?: string; onGreen?: boolean }) {
  const box = cn("block aspect-[2/3] shrink-0 rounded-[2px_5px_5px_2px]", className);
  if (book.cover !== null) return <img src={`/api/books/${book.id}/cover?v=${book.cover}`} alt={t("book.cover", { title: book.title })} loading="lazy" className={cn(box, "bg-empty object-cover")} />;
  return <DrawnCover title={book.title} className={box} onGreen={onGreen} />;
}

export function DrawnCover({ title, className, onGreen }: { title: string; className?: string; onGreen?: boolean }) {
  const { paper, ink, motif } = drawing(title, onGreen);
  const { lines, size } = wrapTitle(title);
  return (
    <svg viewBox="0 0 100 150" role="img" aria-label={t("book.cover", { title })} className={className} preserveAspectRatio="xMidYMid slice">
      <rect width="100" height="150" fill={paper} />
      {motif.map((s, i) => <path key={i} d={s.d} fill={s.fill} />)}
      <g fill={ink} fontWeight="700" fontSize={size} style={{ fontFamily: "var(--font-sans)" }}>
        {lines.map((l, i) => <text key={i} x="7" y={7 + size * 0.84 + i * size * 0.98}>{l}</text>)}
      </g>
    </svg>
  );
}

/** A book from a catalogue that isn't added yet. Its cover comes by way of the server. */
export function FoundCover({ found, className }: { found: Pick<Found, "title" | "coverId">; className?: string }) {
  const [broken, setBroken] = useState(false);
  const box = cn("block aspect-[2/3] rounded-[2px_5px_5px_2px]", className);
  if (!found.coverId || broken) return <DrawnCover title={found.title} className={box} />;
  return <img src={`/api/books/found-cover/${found.coverId}`} alt={t("book.cover", { title: found.title })} loading="lazy" onError={() => setBroken(true)} className={cn(box, "bg-empty object-cover")} />;
}
