import { useState } from "react";
import type { Note, Picture } from "@/shared/api";
import { t } from "../i18n";
import { act, offerUndo, pictureUrl } from "../store";
import { cn, Dialog } from "../ui";

const Img = ({ note, p, size, className }: { note: Note; p: Picture; size: "data" | "small"; className: string }) =>
  <img src={pictureUrl(note.id, p.id, size)} width={p.width} height={p.height} alt={t("picture.alt")} loading="lazy" decoding="async" className={cn("bg-muted object-cover", className)} />;

/** A strip of small ones, for the heap. */
export const Thumbs = ({ note, className }: { note: Note; className?: string }) => (
  <span className={cn("flex gap-2 overflow-hidden", className)}>{note.pictures.slice(0, 4).map((p) => <Img key={p.id} note={note} p={p} size="small" className="h-24 w-auto max-w-44 shrink-0" />)}</span>
);

/** A note's pictures: one across the page, several side by side to swipe through; a tap opens one. */
export function Pictures({ note }: { note: Note }) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = note.pictures.find((p) => p.id === open);
  const one = note.pictures.length === 1;
  const remove = (p: Picture) => {
    setOpen(null);
    void act({ kind: "unpicture", id: note.id, pic: p.id });
    offerUndo(t("picture.removed"), () => void act({ kind: "repicture", id: note.id, picture: p }));
  };
  return (
    <>
      <div className={cn("mt-4", !one && "-mx-6 flex snap-x gap-2 overflow-x-auto px-6 [scrollbar-width:none]")}>
        {note.pictures.map((p) => (
          <button key={p.id} type="button" aria-label={t("picture.open")} onClick={() => setOpen(p.id)} className={cn("block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", one ? "w-full" : "shrink-0 snap-center")}>
            <Img note={note} p={p} size={one ? "data" : "small"} className={one ? "h-auto max-h-96 w-full" : "h-52 w-auto max-w-72"} />
          </button>
        ))}
      </div>
      <Dialog open={!!shown} onClose={() => setOpen(null)} title={t("picture.alt")} fullScreen
        footer={<button type="button" className="min-h-11 text-base text-danger focus-visible:outline-2 focus-visible:outline-ring" onClick={() => remove(shown!)}>{t("picture.remove")}</button>}>
        {shown && <img src={pictureUrl(note.id, shown.id, "data")} width={shown.width} height={shown.height} alt={t("picture.alt")} className="mx-auto h-auto max-h-[72dvh] w-auto max-w-full touch-pinch-zoom" />}
      </Dialog>
    </>
  );
}
