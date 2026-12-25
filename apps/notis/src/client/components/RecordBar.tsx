import { useRef } from "react";
import { MAX_SECONDS } from "@/shared/api";
import { cn } from "../ui";
import { clock } from "../format";
import { t } from "../i18n";
import { type Recording, useRecorder } from "../recorder";
import { CloseIcon } from "./icons";
import { textButton } from "./Page";
import { Rings } from "./Rings";

/** Takes the place of the note's bar while it listens. The rings are one large button: a tap pauses, another goes on. Leaving the page keeps what was said. */
export function RecordBar({ onDone, large }: { onDone: (r: Recording | null, kept: boolean) => void; /** Nothing else on the page needs the room. */ large: boolean }) {
  const { state, seconds, level, pause, finish, discard } = useRecorder(onDone);
  const gone = useRef(false);
  if (state === "denied" || state === "unsupported") return (
    <div role="alert" className="border-t border-foreground py-3">
      <p className="text-base">{t(state === "denied" ? "talk.denied" : "talk.unsupported")}</p>
      <button type="button" className={textButton} onClick={() => { if (!gone.current) { gone.current = true; onDone(null, true); } }}>{t("talk.instead")}</button>
    </div>
  );
  const [on, ready] = [state === "recording", state !== "starting"];
  return (
    <div className={cn("flex flex-col", large ? "min-h-0 flex-1" : "border-t border-border pt-2")}>
      <button type="button" aria-label={t(on ? "talk.pause" : "talk.goOn")} onClick={pause} disabled={!ready} className={cn("relative w-full touch-manipulation focus-visible:outline-2 focus-visible:outline-ring", large ? "min-h-40 flex-1" : "h-44")}><Rings on={on} level={level} /></button>
      <p aria-live="polite" className="mt-2 text-center font-display text-lg text-muted-foreground italic">{t(state === "starting" ? "talk.starting" : on ? "talk.listening" : "talk.paused")}</p>
      <p role="timer" className="mb-3 text-center text-base text-muted-foreground tabular-nums"><strong className="font-semibold text-foreground">{clock(seconds)}</strong> / {clock(MAX_SECONDS)}</p>
      <div className="flex gap-3 border-t border-foreground pt-3">
        <button type="button" aria-label={t("talk.cancel")} onClick={discard} disabled={!ready} className="inline-flex size-13 shrink-0 items-center justify-center border border-foreground disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"><CloseIcon /></button>
        <button type="button" onClick={finish} disabled={!ready} className="inline-flex min-h-13 flex-1 items-center justify-center gap-2.5 bg-primary text-base font-semibold text-primary-foreground disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-[0.98]"><span aria-hidden="true" className="size-3 bg-primary-foreground" />{t("talk.done")}</button>
      </div>
    </div>
  );
}
