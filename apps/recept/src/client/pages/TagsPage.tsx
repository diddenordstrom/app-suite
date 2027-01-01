import { useState } from "react";
import type { State } from "@/shared/api";
import { countTags } from "@/shared/recipes";
import { MAX_TAG, parseTag, QUICK, QUICK_MINUTES, STEERS } from "@/shared/tags";
import { changeTag } from "../api";
import { colour, inOrder, tagName } from "../components/Tags";
import { Back, field, inkButton, Page, textButton, Title } from "../components/Page";
import { t, tn } from "../i18n";
import { act, problem } from "../store";
import { Dialog, ErrorText } from "../ui";

/** Every category in use: another name, together with another one, or gone. The recipes stay. The household's tags are always the same five. */
export function TagsPage({ state }: { state: State }) {
  const [open, setOpen] = useState<string | null>(null);
  const tags = countTags(state.recipes).filter((x) => !STEERS.includes(x.tag)).sort((a, b) => inOrder(a.tag, b.tag));
  return (
    <Page>
      <div><Back to="/installningar" /></div>
      <Title className="mt-2">{t("edit.categories")}</Title>
      <p className="mt-2 mb-5 text-muted-foreground text-pretty">{t("tags.text", { n: QUICK_MINUTES })}</p>
      <ul className="border-t-2 border-foreground">
        {tags.map(({ tag, count }) => (
          <li key={tag} className="flex min-h-14 items-center gap-3 border-b border-border">
            <span className="min-w-0 truncate text-[1.06rem] font-semibold" style={{ color: colour(tag) }}>{tagName(tag)}</span>
            <span className="mr-auto shrink-0 text-[0.95rem] text-muted-foreground">{tn("list.count", count)}</span>
            {tag !== QUICK && <button type="button" className={textButton} aria-label={t("tags.changeFor", { tag: tagName(tag) })} onClick={() => setOpen(tag)}>{t("meal.change")}</button>}
          </li>
        ))}
      </ul>
      {!tags.length && <p className="py-4">{t("tags.none")}</p>}
      {open !== null && <TagDialog key={open} tag={open} count={tags.find((x) => x.tag === open)?.count ?? 0} all={tags.map((x) => x.tag)} onClose={() => setOpen(null)} />}
    </Page>
  );
}

function TagDialog({ tag, count, all, onClose }: { tag: string; count: number; all: string[]; onClose: () => void }) {
  const [name, setName] = useState(tag);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const to = parseTag(name), joins = to !== null && to !== tag && all.includes(to);
  const run = async (next: string | null) => { setBusy(true); setError(null); try { await act(changeTag(tag, next)); onClose(); } catch (e) { setError(problem(e)); setBusy(false); } };
  const save = () => { if (!to || to === QUICK) setError(t("edit.badTag")); else if (STEERS.includes(to)) setError(t("tags.taken", { tag: to })); else if (to === tag) onClose(); else void run(to); };
  return (
    <Dialog open onClose={onClose} title={tagName(tag)}>
      <p className="mb-3 text-[0.95rem] text-muted-foreground text-pretty">{t("tags.shared")}</p>
      {removing ? (
        <><p className="mb-4 text-pretty">{tn("tags.confirm", count, { tag: tagName(tag) })}</p><button type="button" disabled={busy} className={inkButton} onClick={() => void run(null)}>{t("tags.remove")}</button></>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="block"><span className="text-sm text-muted-foreground">{t("edit.name")}</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_TAG + 1} autoCapitalize="off" className={field} /></label>
          {joins && <p className="mt-2 text-[0.95rem]">{t("tags.joins", { tag: tagName(to) })}</p>}
          <button type="submit" disabled={busy || !name.trim()} className={`${inkButton} mt-4`}>{t(joins ? "tags.join" : "common.save")}</button>
          <button type="button" disabled={busy} className={`${textButton} mt-1`} onClick={() => setRemoving(true)}>{t("tags.remove")}</button>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}
