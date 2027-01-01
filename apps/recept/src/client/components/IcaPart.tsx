import { useState } from "react";
import { ApiError, connectIca, disconnectIca } from "../api";
import { t } from "../i18n";
import { act, problem } from "../store";
import { ErrorText, Spinner } from "../ui";
import { field, inkButton, textButton } from "./Page";

/** Connecting ICA. What is written here is sent once and forgotten, on the phone too. */
export function IcaPart({ connected }: { connected: boolean }) {
  const [number, setNumber] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const say = (e: unknown) => {
    const why = e instanceof ApiError ? e.message : "";
    setError(why === "ica number" ? t("ica.badNumber") : why === "ica refused" ? t("ica.refused") : why === "ica too many tries" ? t("ica.tooMany") : why.startsWith("ica: ") ? t("ica.failed", { why: why.slice(5) }) : problem(e));
  };
  const run = async (what: () => Promise<unknown>) => { setBusy(true); setError(null); try { await act(what()); setNumber(""); } catch (e) { say(e); } setPin(""); setBusy(false); };
  if (connected) return (
    <>
      <p className="text-muted-foreground">{t("ica.on")}</p>
      <button type="button" disabled={busy} className={textButton} onClick={() => void run(disconnectIca)}>{t("settings.mcpEnd")}</button>
      <ErrorText>{error}</ErrorText>
    </>
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => connectIca(number, pin)); }}>
      <p className="text-muted-foreground text-pretty">{t("ica.text")}</p>
      <p className="text-muted-foreground text-pretty">{t("ica.own")}</p>
      <label className="block"><span className="text-sm text-muted-foreground">{t("ica.number")}</span><input required value={number} onChange={(e) => setNumber(e.target.value)} inputMode="numeric" autoComplete="off" className={field} /></label>
      <label className="block"><span className="text-sm text-muted-foreground">{t("ica.pin")}</span><input required type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" className={field} /></label>
      <ErrorText>{error}</ErrorText>
      <button type="submit" disabled={busy || !number.trim() || !pin} className={inkButton}>{busy ? <Spinner /> : t("ica.connect")}</button>
    </form>
  );
}
