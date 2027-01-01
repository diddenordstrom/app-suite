import { useState, type FormEvent } from "react";
import { Dialog } from "@homelab/ui";
import { t } from "../i18n";
import { closeKeyboard } from "./keyboard";

/** One number, asked for by itself. */
export function AskNumber({ open, title, start, least = 1, most, onClose, onSave }: { open: boolean; title: string; start: number; least?: number; most: number; onClose: () => void; onSave: (n: number) => void }) {
  const [n, setN] = useState("");
  const now = n || (start ? String(start) : "");
  const save = (e: FormEvent) => { e.preventDefault(); onSave(Math.max(least, Math.min(most, Number(now)))); void closeKeyboard().then(() => { setN(""); onClose(); }); };
  return <Dialog open={open} onClose={onClose} title={title}><form onSubmit={save} className="tone-page flex flex-col gap-3"><input className="box" inputMode="numeric" aria-label={title} value={now} onFocus={(e) => e.target.select()} onChange={(e) => setN(e.target.value.replace(/\D/g, "").slice(0, 4))} /><button className="pill" disabled={now === ""}>{t("common.save")}</button></form></Dialog>;
}
