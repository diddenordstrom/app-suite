import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { signInHref, unlock, useLock } from "../lock";
import { Logo } from "../ui";
import { inkButton, textButton } from "./Page";

/** Over everything while the app is locked, sheets too: a dialog, since those lie above the rest of the page. */
export function LockScreen() {
  const { phase, refused } = useLock();
  const dialog = useRef<HTMLDialogElement>(null);
  const [tried, setTried] = useState(false);
  useLayoutEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); });
  const ask = () => { void unlock().then((ok) => { if (!ok) setTried(true); }); };
  // Without a tap where the phone allows it; otherwise there is the button.
  useEffect(() => { if (phase === "locked" && !refused && !document.hidden) ask(); }, [phase, refused]);
  return (
    <dialog ref={dialog} aria-label={t("lock.locked")} onCancel={(e) => e.preventDefault()} onClose={() => dialog.current?.showModal()}
      className="m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-background p-0 outline-none text-foreground backdrop:bg-background">
      <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center gap-6 px-6 pt-[env(safe-area-inset-top)] pb-[calc(1.75rem+env(safe-area-inset-bottom))]">
        <Logo className="size-14" />
        {phase === "locked" && (
          <div className="mt-6 flex w-full flex-col items-center gap-2 text-center">
            <button type="button" className={inkButton} onClick={ask}>{t("lock.unlock")}</button>
            <a href="/api/auth/login?fresh=1" onClick={(e) => { e.currentTarget.href = signInHref(); }} className={`${textButton} min-h-13`}>{t("lock.signIn")}</a>
            <p role="status" className="min-h-12 text-base text-muted-foreground text-pretty">{refused ? t("lock.refused") : tried ? t("lock.again") : ""}</p>
          </div>
        )}
      </div>
    </dialog>
  );
}
