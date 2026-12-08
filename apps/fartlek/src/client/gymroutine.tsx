import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BusyButton, Button, Dialog, ErrorText, Field, Input, SegmentedControl } from "./ui";
import { t } from "./i18n";
import { ROUTINE_TAGS, type RoutineTag } from "@/shared/gymplan";

/*
 * Pieces the gym tab shares (docs/decisions/fartlek-gym-module.md, "Gym tab"): the header with its three
 * views, and the dialog that names and tags a routine of the runner's own.
 */

const VIEWS = [["/gym", "gym.tab.routines"], ["/gym/history", "gym.tab.history"], ["/gym/stats", "gym.tab.stats"]] as const;

/** "Gym" and the links between Routines, History and Statistics. */
export function GymHeader() {
  const { pathname } = useLocation();
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold">{t("gym.title")}</h1>
      <nav aria-label={t("gym.tabs")} className="grid grid-cols-3 rounded-md bg-muted p-1">
        {VIEWS.map(([to, label]) => {
          const on = pathname === to;
          return <Link key={to} to={to} replace aria-current={on ? "page" : undefined}
            className={`grid h-9 place-items-center rounded text-sm font-medium ${on ? "bg-control text-foreground shadow-control" : "text-muted-foreground"}`}>{t(label)}</Link>;
        })}
      </nav>
    </div>
  );
}

/** Name and tag for a routine; `onDelete` only for one that exists. */
export function RoutineDialog({ open, title, initial, onClose, onSave, onDelete }: {
  open: boolean; title: string; initial?: { name: string; tag: RoutineTag };
  onClose: () => void; onSave: (name: string, tag: RoutineTag) => Promise<void>; onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [tag, setTag] = useState<RoutineTag>("other");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? ""); setTag(initial?.tag ?? "other"); setError(null);
  }, [open, initial?.name, initial?.tag]);
  const run = async (f: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await f(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run(() => onSave(name.trim(), tag)); }}>
        <Field label={t("gym.routine.name")}><Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label={t("gym.routine.tag")} hint={t("gym.hub.tagHint")}>
          <SegmentedControl aria-label={t("gym.routine.tag")} className="w-full [&>button]:flex-1 [&>button]:px-1" value={tag}
            options={ROUTINE_TAGS.map((v) => ({ value: v, label: t(`gym.tag.${v}`) }))} onChange={setTag} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <BusyButton type="submit" className="h-11 w-full" busy={busy} disabled={!name.trim()}>{t("gym.routine.save")}</BusyButton>
        {onDelete && <Button type="button" variant="ghost" className="w-full text-danger" disabled={busy}
          onClick={() => { if (window.confirm(t("gym.routine.deleteConfirm"))) void run(onDelete); }}>{t("gym.routine.delete")}</Button>}
      </form>
    </Dialog>
  );
}
