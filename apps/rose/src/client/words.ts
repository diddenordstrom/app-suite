import { useEffect, useMemo, useState } from "react";
import type { Words } from "@/shared/print";

const key = (id: string) => `rose:words:2:${id}`;
function read(id: string): Partial<Words> {
  try {
    const had = JSON.parse(sessionStorage.getItem(key(id)) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(had).filter(([k, v]) => ["title", "under", "own"].includes(k) && typeof v === "string"));
  } catch { return {}; }
}

/** The words on a print: `title` and `under` until something else is written. They stay in this tab and never leave the browser. */
export function useWords(id: string, title: string, under: string, right = "") {
  const [own, setOwn] = useState(() => read(id));
  useEffect(() => { try { sessionStorage.setItem(key(id), JSON.stringify(own)); } catch { /* no storage: they last as long as the page */ } }, [id, own]);
  const words = useMemo<Words>(() => ({ title, under, own: right, ...own }), [title, under, right, own]);
  return [words, (k: keyof Words, v: string) => setOwn((w) => ({ ...w, [k]: v })), /** Back to what it says by itself. */ (k: keyof Words) => setOwn((w) => Object.fromEntries(Object.entries(w).filter(([o]) => o !== k))), /** Something else than that is written. */ (Object.keys(own) as (keyof Words)[]).some((k) => own[k] !== { title, under, own: right }[k])] as const;
}

const ROWS = "rose:rows:1";
/** A row for each of several on a print, kept by which it is, so that it follows along when they change places. */
export function useRows() {
  const [rows, setRows] = useState<Record<string, string>>(() => {
    try { return Object.fromEntries(Object.entries(JSON.parse(sessionStorage.getItem(ROWS) ?? "{}") as Record<string, unknown>).filter((r): r is [string, string] => typeof r[1] === "string")); } catch { return {}; }
  });
  useEffect(() => { try { sessionStorage.setItem(ROWS, JSON.stringify(rows)); } catch { /* as above */ } }, [rows]);
  return [rows, (k: string, v: string) => setRows((r) => ({ ...r, [k]: v }))] as const;
}

/** Something for each park, by its name. It is a list that takes a while to write and grows over the years, so unlike the words it stays on the device; it never leaves the browser either. */
function useList(key: string) {
  const [list, setList] = useState<Record<string, string>>(() => {
    try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>).filter((r): r is [string, string] => typeof r[1] === "string")); } catch { return {}; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* as above */ } }, [key, list]);
  return [list, (k: string, v: string) => setList((r) => ({ ...r, [k]: v }))] as const;
}
/** When one was at each park. */
export const useVisits = () => useList("rose:visits:1");
/** What else one wants to say of each park. */
export const useParkTexts = () => useList("rose:parktexts:1");
