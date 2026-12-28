import { useState } from "react";
import type { NewDraw } from "@/shared/api";
import type { Rules } from "@/shared/draw";

/** A draw while it is being set up. Names are the ids here, since no two are alike. It stays on the phone until it is drawn. */
export interface Draft { names: string[]; /** The one who sets it up; null when they don't take part. */ me: string | null; asked: boolean; rules: Rules; date: string; price: string }
export const EMPTY: Draft = { names: [], me: null, asked: false, rules: [], date: "", price: "" };
const KEY = "klapp.draft";

function read(): Draft {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Draft | null; return v && Array.isArray(v.names) && Array.isArray(v.rules) ? { ...EMPTY, ...v } : EMPTY; } catch { return EMPTY; }
}
export function useDraft(): [Draft, (d: Draft) => void] {
  const [d, set] = useState(read);
  return [d, (next) => { set(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ } }];
}
export const dropDraft = () => { try { localStorage.removeItem(KEY); } catch { /* private mode */ } };

const same = (a: string, b: string) => a.toLocaleLowerCase("sv") === b.toLocaleLowerCase("sv");
export const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
export const taken = (d: Draft, name: string) => d.names.find((n) => same(n, tidy(name)));

/** The first name asked for is one's own. */
export function add(d: Draft, name: string): Draft {
  const n = tidy(name);
  return { ...d, names: [...d.names, n], me: d.asked ? d.me : n, asked: true };
}
export const remove = (d: Draft, name: string): Draft => ({
  ...d, names: d.names.filter((n) => n !== name), me: d.me === name ? null : d.me,
  rules: d.rules.map((r) => r.filter((n) => n !== name)).filter((r) => r.length > 1),
});
export const toNewDraw = (d: Draft, price: string | null): NewDraw => ({
  names: d.names, tomte: d.me === null ? null : d.names.indexOf(d.me), rules: d.rules.map((r) => r.map((n) => d.names.indexOf(n))), date: d.date || null, price,
});
