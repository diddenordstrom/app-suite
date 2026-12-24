import { useEffect, useRef, useState } from "react";
import { type Item, type List, listText } from "@/shared/list";
import { t } from "../i18n";
import { cn } from "../ui";
import { textButton } from "./Page";

/** A list: tick, write, add. Every change is handed to `save` at once; an emptied row goes away when it is left. */
export function ListEditor({ list, save }: { list: List; save: (text: string) => void }) {
  const [value, setValue] = useState(list);
  const [adding, setAdding] = useState("");
  const sent = useRef(listText(list));
  const input = useRef<HTMLInputElement>(null);
  // Changed somewhere else (or taken back) while it is open.
  useEffect(() => { const text = listText(list); if (text !== sent.current) { sent.current = text; setValue(list); } }, [list]);
  const commit = (next: List) => {
    const clean = { title: next.title.trim(), items: next.items.filter((i) => i.text.trim()) };
    setValue(clean);
    const text = listText(clean);
    if (text === sent.current) return;
    // A list needs a row to be a list; the last one can't be emptied away.
    if (!clean.items.length) { setValue(list); return; }
    sent.current = text;
    save(text);
  };
  const set = (k: number, patch: Partial<Item>) => ({ ...value, items: value.items.map((i, j) => (j === k ? { ...i, ...patch } : i)) });
  const add = () => { if (!adding.trim()) return; commit({ ...value, items: [...value.items, { text: adding, done: false }] }); setAdding(""); input.current?.focus(); };
  const done = value.items.filter((i) => i.done).length;
  const field = "min-w-0 flex-1 border-0 bg-transparent font-display text-foreground outline-none placeholder:text-muted-foreground";
  return (
    <div className="font-display text-xl">
      <input aria-label={t("list.title")} placeholder={t("list.title")} value={value.title} onChange={(e) => setValue({ ...value, title: e.target.value })} onBlur={() => commit(value)} className={`${field} w-full py-3 font-medium`} style={{ fontSize: "1.875rem" }} />
      <ul className="rule-double">
        {value.items.map((i, k) => (
          <li key={k} className="flex items-center border-b border-border">
            <label className="-ml-3 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center">
              <input type="checkbox" checked={i.done} aria-label={i.text} onChange={() => commit(set(k, { done: !i.done }))} className="size-5 accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" />
            </label>
            <input value={i.text} aria-label={t("list.item", { n: k + 1 })} onChange={(e) => setValue(set(k, { text: e.target.value }))} onBlur={() => commit(value)} onKeyDown={(e) => { if (e.key === "Enter") input.current?.focus(); }}
              className={cn(field, "h-13", i.done && "text-muted-foreground line-through")} />
          </li>
        ))}
      </ul>
      <form className="flex items-center border-b border-foreground" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input ref={input} value={adding} onChange={(e) => setAdding(e.target.value)} onBlur={add} aria-label={t("list.new")} placeholder={t("list.new")} enterKeyHint="next" className={`${field} h-14`} />
        <button type="submit" className={`${textButton} pl-3 font-sans`} onMouseDown={(e) => e.preventDefault()}>{t("common.add")}</button>
      </form>
      {done > 0 && <button type="button" className="mt-2 min-h-11 font-sans text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring" onClick={() => commit({ ...value, items: value.items.map((i) => ({ ...i, done: false })) })}>{t("list.untick")}</button>}
    </div>
  );
}
