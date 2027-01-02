import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { State } from "@/shared/api";
import { setStaple } from "../api";
import { CloseIcon } from "../components/icons";
import { Back, field, Heading, IconAction, inkButton, Page, textButton, Title } from "../components/Page";
import { upper } from "../format";
import { t } from "../i18n";
import * as patch from "../patches";
import { quick } from "../store";
import { cn } from "../ui";

/** What is taken to be at home. One tap says that it is out, and it is on the list until the list is sent. */
export function StaplesPage({ state }: { state: State }) {
  // Reached from the shopping, and from the settings.
  const [params] = useSearchParams(), home = params.get("fran") === "installningar" ? "/installningar" : "/handla";
  const [editing, setEditing] = useState(false);
  const { staples } = state.prefs;
  const run = (s: Parameters<typeof setStaple>[0], after: typeof staples) => void quick(() => setStaple(s), patch.prefs({ staples: after }));
  return (
    <Page>
      <div className="flex items-center justify-between"><Back to={home} /><button type="button" className={textButton} onClick={() => setEditing(!editing)}>{editing ? t("common.done") : t("staples.edit")}</button></div>
      <Title className="mt-2">{t("staples.title")}</Title>
      <p className="mt-2 mb-5 text-muted-foreground text-pretty">{t("staples.text")}</p>
      {[false, true].map((easy) => (
        <section key={String(easy)} className="mb-6">
          <Heading>{t(easy ? "staples.easy" : "staples.pantry")}</Heading>
          <p className="mt-1 mb-3 text-[0.95rem] text-muted-foreground">{t(easy ? "staples.easyText" : "staples.pantryText")}</p>
          <div className="flex flex-wrap gap-2">
            {state.prefs.staples.filter((s) => s.easy === easy).map((s) => editing ? (
              <span key={s.name} className="inline-flex items-center rounded-md border border-border pl-3.5 font-semibold">{upper(s.name)}<IconAction label={t("staples.remove", { name: s.name })} onClick={() => run({ name: s.name, remove: true }, staples.filter((x) => x !== s))}><CloseIcon className="size-4" /></IconAction></span>
            ) : (
              <button key={s.name} type="button" aria-pressed={s.out} onClick={() => run({ name: s.name, out: !s.out }, staples.map((x) => (x === s ? { ...x, out: !s.out } : x)))} className={cn("min-h-11 rounded-md border px-3.5 font-semibold focus-visible:outline-2 focus-visible:outline-ring", s.out ? "border-foreground bg-foreground text-background" : "border-border")}>{upper(s.name)}{s.out && <span className="ml-2 font-normal">{t("staples.out")}</span>}</button>
            ))}
          </div>
          {editing && <NewStaple onAdd={(name) => run({ name, easy }, [...staples, { name: name.toLocaleLowerCase("sv"), easy, out: false }])} />}
        </section>
      ))}
      <Link to={home} className={inkButton}>{t("common.done")}</Link>
    </Page>
  );
}

function NewStaple({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <form className="mt-2 flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onAdd(name.trim()); setName(""); } }}>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label={t("staples.new")} placeholder={t("staples.new")} className={field} />
      <button type="submit" disabled={!name.trim()} className={textButton}>{t("common.add")}</button>
    </form>
  );
}
