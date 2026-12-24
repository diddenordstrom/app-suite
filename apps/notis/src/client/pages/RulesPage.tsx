import { useState, type ReactNode } from "react";
import type { Mode, OwnRule, Rules } from "@/shared/api";
import { parseTag } from "@/shared/tags";
import { BackIcon, CloseIcon, LinkIcon } from "../components/icons";
import { NotePicker } from "../components/NotePicker";
import { lineOf } from "../components/NoteText";
import { IconLink, inkButton, Page, textButton, Title } from "../components/Page";
import { t } from "../i18n";
import { act, offerUndo, useStore } from "../store";
import { cn, SegmentedControl } from "../ui";

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-foreground pt-4 pb-7"><h2 className="mb-1 font-display text-2xl font-medium tracking-tight">{title}</h2><div className="grid gap-5">{children}</div></section>;
const field = "h-12 w-full border-0 border-b border-border bg-transparent text-base text-foreground outline-none focus:border-foreground";

/** How notes are made, tagged and linked by themselves. What each choice does is said beside it. */
export function RulesPage() {
  const { rules, notes } = useStore();
  const [editing, setEditing] = useState<OwnRule | null>(null);
  const save = (patch: Partial<Rules>) => void act({ kind: "rules", rules: { ...rules, ...patch } });
  const mode = (key: "people" | "topics" | "links") => (
    <Choice title={t(`rules.${key}`)} text={t(`rules.${key}.${rules[key]}`)}>
      <SegmentedControl<Mode> className="flex w-full" aria-label={t(`rules.${key}`)} value={rules[key]} onChange={(v) => save({ [key]: v })} options={(["auto", "suggest", "off"] as const).map((v) => ({ value: v, label: t(`mode.${v}`) }))} />
    </Choice>
  );
  const check = (key: "ask" | "lists") => (
    <label className="flex min-h-11 items-start gap-3 text-base"><input type="checkbox" checked={rules[key]} onChange={(e) => save({ [key]: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-foreground" /><span>{t(`rules.${key}`)}<span className="block text-sm text-muted-foreground">{t(`rules.${key}.text`)}</span></span></label>
  );
  const put = (r: OwnRule) => { save({ own: rules.own.some((x) => x.id === r.id) ? rules.own.map((x) => (x.id === r.id ? r : x)) : [...rules.own, r] }); setEditing(null); };

  return (
    <Page>
      <div><IconLink to="/installningar" label={t("person.back")}><BackIcon /></IconLink></div>
      <Title className="mt-3">{t("rules.title")}</Title>
      <p className="mt-3 mb-7 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("rules.lead")}</p>

      <Section title={t("rules.saving")}><span />{check("ask")}{check("lists")}
        <Choice title={t("rules.names")} text={t(`rules.names.${rules.names}`)}>
          <SegmentedControl<"auto" | "suggest"> className="flex w-full" aria-label={t("rules.names")} value={rules.names} onChange={(names) => save({ names })} options={[{ value: "auto", label: t("mode.fix") }, { value: "suggest", label: t("mode.ask") }]} />
        </Choice>
      </Section>
      <Section title={t("tags.title")}><p className="text-base text-muted-foreground">{t("rules.tagsText")}</p>{mode("people")}{mode("topics")}</Section>
      <Section title={t("links.title")}><p className="text-base text-muted-foreground">{t("rules.linksText")}</p>{mode("links")}</Section>
      <Section title={t("rules.own")}>
        <p className="text-base text-muted-foreground">{t("rules.ownText")}</p>
        {rules.own.length > 0 && (
          <ul className="-mt-2 divide-y divide-border border-y border-border">
            {rules.own.filter((r) => r.id !== editing?.id).map((r) => {
              const to = notes.find((n) => n.id === r.linkTo);
              return (
                <li key={r.id} className="flex items-start">
                  <button type="button" onClick={() => setEditing(r)} className="flex-1 py-3 text-left text-base focus-visible:outline-2 focus-visible:outline-ring">
                    <span className="block">{t("rules.when", { words: r.words.join(", ") })}</span>
                    <span className="block font-medium text-signature">{r.tags.join("  ")}</span>
                    {to && <span className="flex items-center gap-1.5 text-muted-foreground"><LinkIcon className="size-4 shrink-0" /><span className="line-clamp-1">{lineOf(to)}</span></span>}
                  </button>
                  <button type="button" aria-label={t("rules.remove", { words: r.words.join(", ") })} onClick={() => { save({ own: rules.own.filter((x) => x.id !== r.id) }); offerUndo(t("rules.removed"), () => save({ own: rules.own })); }} className="-mr-3 inline-flex size-12 shrink-0 items-center justify-center text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><CloseIcon className="size-4" /></button>
                </li>
              );
            })}
          </ul>
        )}
        {editing ? <OwnForm key={editing.id} rule={editing} onSave={put} onCancel={() => setEditing(null)} />
          : <button type="button" className={`${textButton} justify-self-start`} onClick={() => setEditing({ id: crypto.randomUUID(), words: [], tags: [], linkTo: null })}>{t("rules.add")}</button>}
      </Section>
    </Page>
  );
}

const Choice = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <div><h3 className="mb-2 text-base font-medium">{title}</h3>{children}<p className="mt-2 text-sm text-muted-foreground" aria-live="polite">{text}</p></div>
);

function OwnForm({ rule, onSave, onCancel }: { rule: OwnRule; onSave: (r: OwnRule) => void; onCancel: () => void }) {
  const { notes } = useStore();
  const [words, setWords] = useState(rule.words.join(", "));
  const [tags, setTags] = useState(rule.tags.join(", "));
  const [linkTo, setLinkTo] = useState(rule.linkTo);
  const made: OwnRule = { id: rule.id, words: words.split(",").map((w) => w.trim()).filter(Boolean).slice(0, 30), tags: tags.split(",").flatMap((x) => (x.trim() ? parseTag(x) ?? [] : [])).slice(0, 30), linkTo };
  const to = notes.find((n) => n.id === linkTo);
  const ok = made.words.length > 0 && (made.tags.length > 0 || !!to);
  return (
    <form className="grid gap-5 border-t border-border pt-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(made); }}>
      <label className="block text-sm text-muted-foreground">{t("rules.words")}<input autoFocus value={words} maxLength={300} onChange={(e) => setWords(e.target.value)} autoCapitalize="none" autoComplete="off" className={field} /><span className="mt-1.5 block">{t("rules.wordsHint")}</span></label>
      <label className="block text-sm text-muted-foreground">{t("rules.addTags")}<input value={tags} maxLength={300} onChange={(e) => setTags(e.target.value)} autoCapitalize="none" autoComplete="off" className={field} /></label>
      {to ? <p className="flex items-center gap-3 text-base"><LinkIcon className="size-4 shrink-0 text-signature" /><span className="line-clamp-2 flex-1">{lineOf(to)}</span><button type="button" className={textButton} onClick={() => setLinkTo(null)}>{t("common.remove")}</button></p>
        : <NotePicker not={[]} onPick={setLinkTo} />}
      <div className="flex gap-6"><button type="submit" disabled={!ok} className={cn(inkButton, "w-auto flex-1 shrink")}>{t("rules.save")}</button><button type="button" className={cn(textButton, "text-muted-foreground")} onClick={onCancel}>{t("common.cancel")}</button></div>
    </form>
  );
}
