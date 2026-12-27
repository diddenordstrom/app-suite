import { useEffect, useState } from "react";
import type { Place } from "@/shared/places";
import type { Words } from "@/shared/print";

const start = (p: Place): Words => ({ title: p.title, under: p.under, own: "", foot: p.foot });
const key = (p: Place) => `rose:words:${p.id}`;
function read(p: Place): Words {
  try {
    const had = JSON.parse(sessionStorage.getItem(key(p)) ?? "null") as Partial<Words> | null;
    const from = start(p);
    for (const k of Object.keys(from) as (keyof Words)[]) if (typeof had?.[k] === "string") from[k] = had[k];
    return from;
  } catch { return start(p); }
}

/** The words on a print. They stay in this tab, through a reload too, and never leave the browser. */
export function useWords(place: Place) {
  const [words, setWords] = useState(() => read(place));
  useEffect(() => { try { sessionStorage.setItem(key(place), JSON.stringify(words)); } catch { /* no storage: they last as long as the page */ } }, [place, words]);
  return [words, (k: keyof Words, v: string) => setWords((w) => ({ ...w, [k]: v }))] as const;
}
