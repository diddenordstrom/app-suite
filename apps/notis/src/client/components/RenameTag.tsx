import { useState } from "react";
import { MAX_TAG } from "@/shared/api";
import { isPerson, parseTag, tagKey, tagName } from "@/shared/tags";
import { t, tn } from "../i18n";
import { act, offerUndo, savePerson, useStore } from "../store";
import { Dialog } from "../ui";
import { inkButton } from "./Page";

/** Another name for a tag, everywhere at once. A name that is taken makes the two one, and the button says so. */
export function RenameTag({ tag, onClose, onDone }: { tag: string; onClose: () => void; onDone: (to: string) => void }) {
  const { notes, people } = useStore();
  const [name, setName] = useState(tagName(tag));
  const to = parseTag(tag[0] + name.replace(/^[@#]/, ""));
  const using = (key: string) => notes.filter((n) => n.tags.some((x) => tagKey(x) === key)).length;
  const same = !!to && tagKey(to) === tagKey(tag);
  const taken = !!to && !same && (using(tagKey(to)) > 0 || people.some((p) => tagKey(p.tag) === tagKey(to)));
  const save = () => {
    if (!to || to === tag) return onClose();
    const also = people.find((p) => tagKey(p.tag) === tagKey(tag))?.also;
    void act({ kind: "rename", from: tag, to });
    // Two that became one can't be told apart again, so there is no way back to offer.
    if (!taken) offerUndo(t("rename.done", { tag: to }), () => { void act({ kind: "rename", from: to, to: tag }); if (also) void savePerson(tag, { also }); onDone(tag); });
    onClose();
    onDone(to);
  };
  return (
    <Dialog open onClose={onClose} className="rounded-none sm:rounded-none" title={<span className="font-display text-2xl font-medium tracking-tight">{t("rename.title", { tag })}</span>}>
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="block text-sm text-muted-foreground">{t("rename.name")}
          <input autoFocus value={name} maxLength={MAX_TAG} onChange={(e) => setName(e.target.value)} autoCapitalize={isPerson(tag) ? "words" : "none"} autoComplete="off" className="h-12 w-full border-0 border-b border-foreground bg-transparent text-base text-foreground outline-none" />
        </label>
        <p className="text-base text-muted-foreground" aria-live="polite">{taken ? t("rename.merge", { tag: to!, from: tag }) : tn("rename.count", using(tagKey(tag)))}</p>
        <button type="submit" disabled={!to} className={inkButton}>{taken ? t("rename.join") : t("rename.save")}</button>
      </form>
    </Dialog>
  );
}
