import { useRef } from "react";
import { MAX_SECONDS } from "@/shared/api";
import { clock } from "../format";
import { t } from "../i18n";
import { BARS, type Recording, useRecorder } from "../recorder";
import { type Live, useLive } from "../live";
import { CloseIcon } from "./icons";
import { textButton } from "./Page";

/** Takes the place of the note's bar while it listens. Leaving the page keeps what was said. */
export function RecordBar({ onDone, onWords }: { onDone: (r: Recording | null, kept: boolean) => void; onWords: (l: Live) => void }) {
  const { state, seconds, levels, finish, discard, soFar } = useRecorder(onDone);
  useLive(state === "recording", soFar, onWords);
  const gone = useRef(false);
  if (state === "denied" || state === "unsupported") return (
    <div role="alert" className="border-t border-foreground py-3">
      <p className="text-base">{t(state === "denied" ? "talk.denied" : "talk.unsupported")}</p>
      <button type="button" className={textButton} onClick={() => { if (!gone.current) { gone.current = true; onDone(null, true); } }}>{t("talk.instead")}</button>
    </div>
  );
  return (
    <div className="border-t border-foreground pt-3">
      <div className="flex items-center gap-4">
        <div aria-hidden="true" className="wave flex h-12 min-w-0 flex-1 items-center justify-between overflow-hidden">
          {Array.from({ length: BARS }, (_, i) => <span key={i} style={{ height: i < levels.length ? `${Math.max(4, levels[i] * 48)}px` : "3px", opacity: i < levels.length ? 1 : 0.25 }} />)}
        </div>
        <span role="timer" className="shrink-0 text-base tabular-nums"><strong className="font-semibold">{clock(seconds)}</strong> <span className="text-muted-foreground">/ {clock(MAX_SECONDS)}</span></span>
      </div>
      <div className="mt-3 flex gap-3">
        <button type="button" aria-label={t("talk.cancel")} onClick={discard} disabled={state !== "recording"} className="inline-flex size-13 shrink-0 items-center justify-center border border-foreground disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"><CloseIcon /></button>
        <button type="button" onClick={finish} disabled={state !== "recording"} className="inline-flex min-h-13 flex-1 items-center justify-center gap-2.5 bg-primary text-base font-semibold text-primary-foreground disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-[0.98]"><span aria-hidden="true" className="size-3 bg-primary-foreground" />{t(state === "starting" ? "talk.starting" : "talk.done")}</button>
      </div>
    </div>
  );
}
