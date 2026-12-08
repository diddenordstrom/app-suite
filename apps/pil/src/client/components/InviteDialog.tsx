import { useState } from "react";
import { renderSVG } from "uqr";
import { Button, Dialog } from "../ui";
import { ApiError, changeGangCode } from "../api";
import { t } from "../i18n";

export const inviteLink = (code: string) => `${location.origin}/g/${code}`;

/** QR as inline SVG on a white tile (scanners need dark-on-light in both themes). */
function Qr({ text }: { text: string }) {
  const svg = renderSVG(text, { ecc: "M", border: 0, whiteColor: "#ffffff", blackColor: "#1d1730" });
  return (
    <div role="img" aria-label={t("gang.qrLabel")} className="rounded-[14px] border border-border bg-white p-3 [&>svg]:block [&>svg]:size-44" dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

export function InviteDialog({ open, onClose, code, name, onCodeChanged, canChangeCode = true }: { open: boolean; onClose: () => void; code: string; name: string; onCodeChanged: (newCode: string) => void; canChangeCode?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const link = inviteLink(code);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the code and QR are still on screen */ }
  }
  const share = () => navigator.share({ title: "Pil", text: t("gang.shareText", { name }), url: link }).catch(() => {});

  async function change() {
    setBusy(true);
    setFailure(null);
    try {
      const res = await changeGangCode(code);
      setConfirming(false);
      onCodeChanged(res.code);
    } catch (e) {
      setFailure(e instanceof ApiError ? e.message : t("error.generic"));
    }
    setBusy(false);
  }

  if (confirming) {
    return (
      <Dialog open={open} onClose={() => setConfirming(false)} title={t("gang.changeCodeTitle")}>
        <div className="flex flex-col gap-3.5">
          <p className="text-sm text-muted-foreground">{t("gang.changeCodeText")}</p>
          {failure && <p role="alert" className="text-sm font-bold text-danger">{failure}</p>}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("common.cancel")}</Button>
            <Button onClick={() => void change()} disabled={busy} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("gang.changeCode")}</Button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} title={t("gang.inviteTitle", { name })}>
      <div className="flex flex-col items-center gap-3.5">
        <p className="self-start text-sm text-muted-foreground">{t("gang.inviteText")}</p>
        <Qr text={link} />
        <div className="text-[34px] leading-none font-black tracking-[0.25em] tabular-nums" aria-label={code.split("").join(" ")}>{code}</div>
        <div className="flex w-full gap-2">
          <Button onClick={() => void copy()} className="h-12 flex-1 rounded-[14px] text-base font-bold">{copied ? t("common.copied") : t("gang.copyLink")}</Button>
          {canShare && <Button variant="outline" onClick={() => void share()} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("gang.share")}</Button>}
        </div>
        {canChangeCode && <Button variant="ghost" onClick={() => { setFailure(null); setConfirming(true); }} className="font-bold text-muted-foreground">{t("gang.changeCode")}</Button>}
      </div>
    </Dialog>
  );
}
