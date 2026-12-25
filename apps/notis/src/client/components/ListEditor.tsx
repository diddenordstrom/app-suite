import { useEffect, useRef, useState } from "react";
import { type Item, type List, listText } from "@/shared/list";
import { t } from "../i18n";
import { cn } from "../ui";
import { Tagged } from "./NoteText";
import { textButton } from "./Page";

/** How long a ticked row stays where it was, so that one sees which it was. */
const STAY_MS = 450;
const quiet = "min-h-11 text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring";

/**
 * A list: write at the top, tap a row to tick it. What is ticked is out of the way but still there. Every change is
 * handed to `save` at once. Changing the words is a mode of its own, so that a tap on the way through the shop always ticks.
 */
export function ListEditor({ list, save, titled, adding: hint, send, onTick, onEmpty, focus }: {
  list: List;
  save: (text: string) => void;
  /** Shows the list's name. */
  titled?: boolean;
  adding?: string;
  /** Takes a new row somewhere else; true when it did. */
  send?: (text: string) => boolean;
  onTick?: (item: string) => void;
  /** For lists of things to do once: ticked rows can be cleared, also the last one. The others are unticked to be used again. */
  onEmpty?: () => void;
  focus?: boolean;
}) {
  const [value, setValue] = useState(list);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const sent = useRef(listText(list));
  const input = useRef<HTMLInputElement>(null);
  // Changed somewhere else (or taken back) while it is open.
  useEffect(() => { const now = listText(list); if (now !== sent.current) { sent.current = now; setValue(list); } }, [list]);
  const commit = (next: List) => {
    const clean = { title: next.title.trim(), items: next.items.filter((i) => i.text.trim()) };
    const now = listText(clean);
    if (now === sent.current) { setValue(clean); return; }
    if (!clean.items.length) {
      // A list needs a row to be a list; the last one can't be emptied away.
      if (!onEmpty) { setValue(list); return; }
      setValue(clean);
      sent.current = now;
      onEmpty();
      return;
    }
    setValue(clean);
    sent.current = now;
    save(now);
  };
  const set = (k: number, patch: Partial<Item>) => ({ ...value, items: value.items.map((i, j) => (j === k ? { ...i, ...patch } : i)) });
  const add = () => {
    const row = text.trim();
    if (!row) return;
    setText("");
    if (!send?.(row)) commit({ ...value, items: [{ text: row, done: false }, ...value.items] });
  };
  const tick = (k: number) => {
    const { text: row, done } = value.items[k];
    commit(set(k, { done: !done }));
    if (done) return;
    onTick?.(row);
    setLeaving((x) => new Set([...x, row]));
    setTimeout(() => setLeaving((x) => new Set([...x].filter((y) => y !== row))), STAY_MS);
  };
  const rows = value.items.map((i, k) => ({ i, k }));
  const left = rows.filter(({ i }) => !i.done || leaving.has(i.text));
  const done = rows.filter(({ i }) => i.done && !leaving.has(i.text));
  const field = "min-w-0 flex-1 border-0 bg-transparent font-display text-foreground outline-none placeholder:text-muted-foreground";
  const row = ({ i, k }: { i: Item; k: number }) => (
    <li key={k} className="border-b border-border">
      <button type="button" role="checkbox" aria-checked={i.done} onClick={() => tick(k)} className={cn("flex min-h-13 w-full touch-manipulation items-center gap-3.5 py-2 text-left leading-7 focus-visible:outline-2 focus-visible:outline-ring", i.done && "text-muted-foreground")}>
        <span aria-hidden="true" className={cn("grid size-5.5 shrink-0 place-items-center border-[1.6px] border-foreground", i.done && "bg-foreground text-background")}>
          {i.done && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.4} className="size-4"><path d="M4 12.5l5.5 5.5L20 6.5" /></svg>}
        </span>
        <span className={cn("min-w-0 flex-1 wrap-anywhere", i.done && "line-through")}><Tagged text={i.text} /></span>
      </button>
    </li>
  );
  return (
    <div className="font-display text-xl">
      {titled && (editing
        ? <input aria-label={t("list.title")} placeholder={t("list.title")} value={value.title} onChange={(e) => setValue({ ...value, title: e.target.value })} onBlur={() => commit(value)} className={`${field} w-full py-3 font-medium`} style={{ fontSize: "1.875rem" }} />
        : <h1 className="py-3 text-3xl leading-tight font-medium tracking-tight wrap-anywhere"><Tagged text={value.title || t("list.untitled")} /></h1>)}
      <form className={cn("flex items-center border-b border-foreground focus-within:border-signature", titled && "rule-double")} onSubmit={(e) => { e.preventDefault(); add(); input.current?.focus(); }}>
        <input ref={input} autoFocus={focus} value={text} onChange={(e) => setText(e.target.value)} onBlur={add} aria-label={hint ?? t("list.new")} placeholder={hint ?? t("list.new")} autoComplete="off" enterKeyHint="done" className={`${field} h-14`} />
        <button type="submit" className={`${textButton} pl-3 font-sans`} onMouseDown={(e) => e.preventDefault()}>{t("common.add")}</button>
      </form>
      {editing ? (
        <ul>
          {rows.map(({ i, k }) => (
            <li key={k} className="border-b border-border">
              <input value={i.text} aria-label={t("list.item", { n: k + 1 })} onChange={(e) => setValue(set(k, { text: e.target.value }))} onBlur={() => commit(value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className={cn(field, "h-13 w-full", i.done && "text-muted-foreground")} />
            </li>
          ))}
        </ul>
      ) : <ul>{left.map(row)}</ul>}
      {open && !editing && done.length > 0 && <ul>{done.map(row)}</ul>}
      {value.items.length > 0 && (
        <div className="flex flex-wrap gap-x-6 font-sans">
          {!editing && done.length > 0 && <button type="button" aria-expanded={open} className={quiet} onClick={() => setOpen(!open)}>{t(open ? "list.hideDone" : "list.showDone", { count: done.length })}</button>}
          {!editing && open && done.length > 0 && (onEmpty
            ? <button type="button" className={quiet} onClick={() => commit({ ...value, items: value.items.filter((i) => !i.done) })}>{t("list.clear")}</button>
            : <button type="button" className={quiet} onClick={() => commit({ ...value, items: value.items.map((i) => ({ ...i, done: false })) })}>{t("list.untick")}</button>)}
          <button type="button" className={cn(quiet, "ml-auto", editing && "font-medium text-signature")} onClick={() => { commit(value); setEditing(!editing); }}>{t(editing ? "common.done" : "list.edit")}</button>
        </div>
      )}
    </div>
  );
}
