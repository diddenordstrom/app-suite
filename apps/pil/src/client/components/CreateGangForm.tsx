import { useState } from "react";
import { BusyButton, ErrorText, Field, Input } from "../ui";
import { ApiError, createGang, type Gang } from "../api";
import { t } from "../i18n";

/** Name field plus button: asks the server (admins only) for a new gang and hands it to `onCreated`. */
export function CreateGangForm({ onCreated }: { onCreated: (g: Gang) => void | Promise<void> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const g = await createGang(name.trim());
      setName("");
      await onCreated(g);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error.generic"));
    }
    setBusy(false);
  }

  return (
    <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h2 className="text-base font-extrabold">{t("start.create")}</h2>
      <Field label={t("start.name")} className="flex flex-col gap-1.5 text-[13px] font-bold text-muted-foreground">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("start.namePlaceholder")} maxLength={60} className="h-12 rounded-[14px] text-base font-bold" />
      </Field>
      {error && <ErrorText>{error}</ErrorText>}
      <BusyButton type="submit" variant="outline" busy={busy} disabled={!name.trim()} className="h-12 rounded-[14px] text-base font-bold">{t("start.createButton")}</BusyButton>
    </form>
  );
}
