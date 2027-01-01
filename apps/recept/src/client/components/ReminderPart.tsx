import { useEffect, useState } from "react";
import { getReminder, pushRequest, saveReminder } from "../api";
import { t } from "../i18n";
import { problem } from "../store";
import { ErrorText, usePush } from "../ui";
import { field, textButton } from "./Page";
import { tShared } from "@homelab/i18n";

/** "Take out the mince": on or off for this phone, and when. */
export function ReminderPart() {
  const p = usePush(pushRequest);
  const [time, setTime] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getReminder().then(setTime, () => {}); }, []);
  if (!p.info?.enabled) return <p className="text-muted-foreground">{p.error ? t("error.network") : t("thaw.setting")}</p>;
  const why = p.here ? null : p.support === "needsInstall" ? tShared("push.needsInstall") : p.support === "unsupported" ? tShared("push.unsupported") : p.support === "denied" ? tShared("push.denied") : null;
  const change = (v: string) => { setTime(v); if (v) { setError(null); saveReminder(v).catch((e: unknown) => setError(problem(e))); } };
  return (
    <>
      <label className="flex cursor-pointer items-start gap-4">
        <span className="flex-1 text-muted-foreground text-pretty">{t("thaw.setting")}</span>
        <input type="checkbox" role="switch" aria-label={t("thaw.title")} checked={p.here} disabled={p.busy !== null || (!p.here && p.support !== "ok")} onChange={() => void (p.here ? p.disable() : p.enable())} className="mt-0.5 size-6 shrink-0 accent-foreground" />
      </label>
      {why && <p className="mt-2 text-[0.95rem]">{why}</p>}
      {p.here && time !== null && <label className="mt-3 flex items-center justify-between gap-4 font-semibold">{t("thaw.time")}<input type="time" value={time} onChange={(e) => change(e.target.value)} className={`${field} w-28 text-right`} /></label>}
      {p.here && <button type="button" disabled={p.busy !== null} className={textButton} onClick={() => void p.test()}>{tShared("push.test")}</button>}
      {p.tested && <p role="status" className="text-[0.95rem] text-muted-foreground">{p.tested.sent ? tShared("push.testSent") : tShared("push.testNone")}</p>}
      <ErrorText>{error ?? p.error}</ErrorText>
    </>
  );
}
