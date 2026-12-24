import { Link } from "react-router-dom";
import { t } from "../i18n";
import { MicIcon, PenIcon } from "./icons";

const round = "inline-flex size-15 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-95";
/** Two ways into the same view: write or speak, always within reach of the thumb. A new note gets the tag that is being looked at. */
export function NewBar({ tag }: { tag?: string }) {
  const onto = tag ? `tagg=${encodeURIComponent(tag)}` : "";
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 bg-background">
      <div className="mx-auto max-w-xl px-6">
        <div className="flex justify-center gap-5 border-t border-foreground pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <Link to={`/lapp/ny?${onto}`} aria-label={t("new.write")} className={`${round} border-[1.5px] border-foreground`}><PenIcon className="size-7" /></Link>
          <Link to={`/lapp/ny?rost=1&${onto}`} aria-label={t("new.talk")} className={`${round} bg-primary text-primary-foreground`}><MicIcon className="size-7" /></Link>
        </div>
      </div>
    </div>
  );
}
