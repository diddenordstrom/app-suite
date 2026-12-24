import { t, tn } from "../i18n";
import { retryFailed, undoRemove, useStore } from "../store";

/** Short messages above the bottom bar: a note just deleted, and changes the server refused. */
export function Notices() {
  const { undo, failed } = useStore();
  const box = "flex min-h-12 items-center gap-4 bg-foreground py-1 pr-2 pl-4 text-sm text-background shadow-pop";
  const button = "min-h-11 shrink-0 px-3 font-semibold underline underline-offset-4";
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl flex-col gap-2 px-6 *:pointer-events-auto">
      {failed > 0 && <div className={box}><span className="flex-1 py-2">{tn("queue.failed", failed)}</span><button type="button" className={button} onClick={() => void retryFailed()}>{t("common.tryAgain")}</button></div>}
      {undo && <div className={box}><span className="flex-1">{t("note.deleted")}</span><button type="button" className={button} onClick={undoRemove}>{t("undo")}</button></div>}
    </div>
  );
}
