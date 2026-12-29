/** The longer text under the line: writing it, and reading somebody's when one asks for it. */
import { useState } from "react";
import { cn } from "@homelab/ui";
import { LONGER_MAX, type Longer } from "@/shared/api";
import { api, useAction } from "../api";
import { t } from "../i18n";
import { Spoils } from "./closing";
import { ErrorLine } from "./kit";

export const tooLong = (text: string) => text.trim().length > LONGER_MAX;

export function LongField({ text, onChange, spoils, onSpoils }: { text: string; onChange: (s: string) => void; spoils: boolean; onSpoils: (on: boolean) => void }) {
  const over = text.trim().length - LONGER_MAX;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5 font-bold">{t("longer.label")}
        <textarea value={text} rows={7} placeholder={t("longer.placeholder")} onChange={(e) => onChange(e.target.value)} className="box max-h-[60vh] resize-y font-normal! [field-sizing:content] min-h-44" /></label>
      {over > -500 && <p role={over > 0 ? "alert" : undefined} className="text-right text-[0.9375rem]">{over > 0 ? t("longer.over", { n: over }) : t("log.left", { n: -over })}</p>}
      <Spoils on={spoils} onFlip={() => onSpoils(!spoils)} />
    </div>
  );
}

/** "Skriv mer", until somebody does. */
export function WriteMore(props: Parameters<typeof LongField>[0]) {
  const [open, setOpen] = useState(props.text !== "");
  return open ? <LongField {...props} /> : <button type="button" className="quiet self-start" onClick={() => setOpen(true)}>{t("longer.write")}</button>;
}

const Text = ({ children }: { children: string }) => <p className="pt-1 pb-2 text-[1.0625rem] leading-normal whitespace-pre-line">{children}</p>;

/** "Läs hela": the text is fetched when it is asked for, so that a page of lines stays a page of lines. */
export function ReadAll({ longer, by, bookId, className }: { longer: Longer; by: number; bookId: number; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { run, busy, error } = useAction();
  if (longer === null) return null;
  if (longer === "held") return <p className={cn("text-[0.9375rem] text-muted-foreground", className)}>{t("longer.held")}</p>;
  const flip = () => void run(async () => { if (!open) setText((await api<{ text: string }>("GET", `/books/${bookId}/longer/${by}`)).text); setOpen(!open); });
  return (
    <div className={className}>
      {open && text !== null && <Text>{text}</Text>}
      <ErrorLine>{error}</ErrorLine>
      <button type="button" className="quiet" aria-expanded={open} disabled={busy} onClick={flip}>{t(open ? "longer.less" : "longer.read")}</button>
    </div>
  );
}

/** One's own, which is here already. */
export function ReadOwn({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return <div>{open && <Text>{text}</Text>}<button type="button" className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{t(open ? "longer.less" : "longer.read")}</button></div>;
}
