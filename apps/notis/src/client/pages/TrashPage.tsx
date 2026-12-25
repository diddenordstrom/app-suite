import { useEffect, useState } from "react";
import { TRASH_DAYS, type Trashed } from "@/shared/api";
import { daysBetween, localDay } from "@/shared/when";
import { emptyTrash, getTrash } from "../api";
import { BackIcon } from "../components/icons";
import { NoteText } from "../components/NoteText";
import { IconLink, inkButton, Page, textButton, Title } from "../components/Page";
import { Thumbs } from "../components/Pictures";
import { t, tn } from "../i18n";
import { act, sync } from "../store";
import { cn, Dialog, ErrorText, Spinner } from "../ui";

/** What was deleted the last month. It is on the server only, so this page needs a connection. */
export function TrashPage() {
  const [items, setItems] = useState<Trashed[] | null>(null);
  const [error, setError] = useState(false);
  const [sure, setSure] = useState(false);
  const load = () => { setError(false); sync().then(getTrash).then(setItems, () => setError(true)); };
  useEffect(load, []);
  const back = (x: Trashed) => { void act({ kind: "restore", note: x.note }); setItems(items!.filter((i) => i !== x)); };
  const empty = () => { setSure(false); emptyTrash().then(() => setItems([]), () => setError(true)); };
  return (
    <Page>
      <div><IconLink to="/installningar" label={t("person.back")}><BackIcon /></IconLink></div>
      <Title className="mt-3">{t("trash.title")}</Title>
      <p className="mt-3 mb-5 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("trash.text", { days: TRASH_DAYS })}</p>
      {error && <div><ErrorText>{t("error.network")}</ErrorText><button type="button" className={textButton} onClick={load}>{t("common.tryAgain")}</button></div>}
      {!items && !error && <Spinner className="size-6 text-muted-foreground" />}
      {items && !items.length && <p className="rule-double pt-6 font-display text-xl">{t("trash.empty")}</p>}
      {items && items.length > 0 && (
        <>
          <ul className="rule-double divide-y divide-border">
            {items.map((x) => (
              <li key={x.note.id} className="py-3.5">
                {x.note.text && <NoteText note={x.note} />}
                {x.note.pictures.length > 0 && <Thumbs note={x.note} className="mt-2" />}
                <div className="mt-1 flex items-center justify-between gap-4">
                  <span className="text-sm text-muted-foreground">{tn("trash.left", Math.max(1, TRASH_DAYS - daysBetween(localDay(x.deletedAt), localDay(Date.now()))))}</span>
                  <button type="button" className={textButton} onClick={() => back(x)}>{t("trash.restore")}</button>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="mt-6 min-h-11 self-start text-base text-danger focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setSure(true)}>{t("trash.emptyAll")}</button>
        </>
      )}
      <Dialog open={sure} onClose={() => setSure(false)} className="rounded-none sm:rounded-none" title={<span className="font-display text-2xl font-medium tracking-tight">{tn("trash.sure", items?.length ?? 0)}</span>}>
        <p className="mb-5 text-base text-muted-foreground">{t("trash.sureText")}</p>
        <button type="button" className={cn(inkButton, "bg-danger text-background")} onClick={empty}>{tn("trash.yes", items?.length ?? 0)}</button>
      </Dialog>
    </Page>
  );
}
