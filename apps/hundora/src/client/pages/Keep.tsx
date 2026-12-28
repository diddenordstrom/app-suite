import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { Me } from "@/shared/api";
import { refresh, useAction } from "../api";
import { t } from "../i18n";
import { ErrorLine, Moment } from "../ui/kit";
import { canUsePasskeys, hasFaceId, savePasskey } from "../passkey";
import { SecretLink } from "./Me";

const ASKED = "hundora:asked-to-keep";
/** Asked once, after the first thing one has written: then there is something to lose. */
export function shouldAskToKeep(me: Me): boolean {
  if (me.signedIn || me.passkeys > 0 || me.authMode === "demo") return false;
  try { return localStorage.getItem(ASKED) === null; } catch { return false; }
}
const asked = () => { try { localStorage.setItem(ASKED, "1"); } catch { /* then it is asked again */ } };

export interface KeepState { to: string; slip?: { title: string; text: string } }

/** Where a finished moment leads: on, or by way of the question. */
export const afterwards = (me: Me, to: string) => (shouldAskToKeep(me) ? { to: "/spara", state: { to } satisfies KeepState } : { to });

export function KeepPage() {
  const { to = "/", slip } = (useLocation().state as KeepState | null) ?? {};
  const [how, setHow] = useState<"key" | "link" | null>(null);
  const { run, busy, error } = useAction();
  const save = () => void run(async () => { if (await savePasskey()) { asked(); setHow("key"); void refresh(); } });
  if (how) return (
    <Moment tone="tone-page">
      <div className="flex flex-1 flex-col justify-center gap-5" role="status">
        {how === "key" ? <><FaceIcon /><h1 className="display text-[3.625rem]">{t("keep.saved")}</h1><p className="text-[1.1875rem] leading-snug">{t(hasFaceId ? "keep.savedFace" : "keep.savedKey")}</p></>
          : <><h1 className="display text-[3.25rem]">{t("me.link")}</h1><SecretLink open /></>}
      </div>
      <Link to={to} replace className="pill pill-orange">{t("common.done")}</Link>
    </Moment>
  );
  return (
    <Moment tone="tone-page">
      <div className="flex flex-1 flex-col justify-center gap-6">
        {slip && <div className="-rotate-[1.5deg] bg-pink px-4 pt-3.5 pb-4.5 text-dark"><b className="text-[0.9375rem]">{slip.title}</b><p className="mt-2 text-[1.625rem] leading-[1.1] font-bold tracking-[-0.03em]">{slip.text}</p></div>}
        <div className="mt-3"><FaceIcon /></div>
        <h1 className="display text-5xl">{t("keep.title")}</h1>
        <p className="text-lg leading-snug">{t(!canUsePasskeys() ? "keep.textLink" : hasFaceId ? "keep.textFace" : "keep.textKey")}</p>
      </div>
      <div className="flex flex-col gap-2">
        <ErrorLine>{error}</ErrorLine>
        {canUsePasskeys() && <button type="button" className="pill pill-orange" disabled={busy} onClick={save}>{t(hasFaceId ? "keep.face" : "keep.key")}</button>}
        <button type="button" className="pill pill-line" onClick={() => { asked(); setHow("link"); }}>{t("keep.link")}</button>
        <Link to={to} replace onClick={asked} className="quiet">{t("keep.notNow")}</Link>
      </div>
    </Moment>
  );
}

const FaceIcon = () => <svg width="92" height="92" viewBox="0 0 92 92" fill="none" stroke="var(--orange)" strokeWidth="6" strokeLinecap="square" aria-hidden><path d="M4 24V4h20M68 4h20v20M88 68v20H68M24 88H4V68" /><path d="M30 32v10M62 32v10M46 34v18h-6M31 62c8 8 22 8 30 0" /></svg>;
