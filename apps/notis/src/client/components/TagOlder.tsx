import { useState } from "react";
import { MAX_MANY, type Note } from "@/shared/api";
import { t, tn } from "../i18n";
import { act, offerUndo } from "../store";
import { Dialog, DialogActions } from "../ui";
import { lineOf } from "./NoteText";
import { inkButton } from "./Page";

/** Older notes that mention someone by a name that was not known then. All are ticked; those about someone else are unticked by hand. */
export function TagOlder({ tag, notes, onClose }: { tag: string; notes: Note[]; onClose: () => void }) {
  // As they were when it was opened: a note that gets its tag must not vanish from under the finger.
  const [found] = useState(() => notes.slice(0, MAX_MANY));
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const ids = found.filter((n) => !off.has(n.id)).map((n) => n.id);
  const flip = (id: string) => setOff((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const save = () => {
    void act({ kind: "tagMany", tag, ids });
    offerUndo(tn("older.done", ids.length, { tag }), () => void act({ kind: "tagMany", tag, ids, off: true }));
    onClose();
  };
  return (
    <Dialog open onClose={onClose} className="rounded-none sm:rounded-none" title={<span className="font-display text-2xl font-medium tracking-tight">{tn("older.title", found.length, { tag })}</span>}>
      <p className="mb-3 text-base text-muted-foreground">{t("older.text")}</p>
      <ul className="divide-y divide-border border-y border-border">
        {found.map((n) => (
          <li key={n.id}>
            <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2.5">
              <input type="checkbox" checked={!off.has(n.id)} onChange={() => flip(n.id)} className="mt-0.5 size-5 shrink-0 accent-foreground" />
              <span className="line-clamp-3 font-display text-lg leading-6">{lineOf(n)}</span>
            </label>
          </li>
        ))}
      </ul>
      <DialogActions className="mt-6 border-foreground"><button type="button" className={inkButton} disabled={!ids.length} onClick={save}>{tn("older.save", ids.length)}</button></DialogActions>
    </Dialog>
  );
}
