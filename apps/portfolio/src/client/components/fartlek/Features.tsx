import { useLayoutEffect, useRef, useState } from "react";
import type { ScreenId } from "../../fartlek-demo/screens";
import { t } from "../../i18n";
import { cn } from "../../ui";
import { Browser, Phone } from "./Device";
import { Chevron } from "./icons";
import { CROP, H2 } from "./text";

const FEATURES = [
  { id: "progress", path: "/stats" },
  { id: "reps", path: "/activities" },
  { id: "same", path: "/activities" },
  { id: "load", path: "/stats" },
  { id: "muscles", path: "/gym/stats" },
] as const satisfies readonly { id: ScreenId; path: string }[];

/** What the training has given so far: pick one and the window shows it. Race-day tools belong in Calculators. */
export function Features() {
  const [at, setAt] = useState(0);
  const { id, path } = FEATURES[at];
  const open = useRef<HTMLButtonElement>(null);
  // A row above that closes pulls the page up; keep the one that was pressed in sight.
  useLayoutEffect(() => {
    const top = open.current!.getBoundingClientRect().top;
    if (document.activeElement === open.current && top < 24) window.scrollBy(0, top - 24);
  }, [at]);
  const inWindow = <Browser screen={id} path={path} />;
  return (
    <section aria-labelledby="fartlek-features-title" className="mx-auto grid max-w-[1280px] items-center gap-12 px-6 pt-18 md:pt-34 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-7 lg:order-2">
        <H2 id="fartlek-features-title">{t("fartlek.landing.feature.title")}</H2>
        <ul className="flex flex-col gap-2.5">
          {FEATURES.map((f, i) => {
            const on = i === at;
            return (
              <li key={f.id}>
                <button ref={on ? open : undefined} type="button" aria-expanded={on} onClick={(e) => { e.currentTarget.focus({ preventScroll: true }); setAt(i); }}
                  className={cn("group flex w-full cursor-pointer items-start gap-4 rounded-[20px] border px-5.5 py-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", on ? "border-primary bg-card shadow-card" : "border-border hover:border-primary/50 hover:bg-card")}>
                  <span className="flex flex-1 flex-col gap-1.5">
                    <span className="text-xl leading-7 font-[650] tracking-tight">{t(`fartlek.landing.feature.${f.id}.title`)}</span>
                    {on && <span className="text-[17px] leading-normal text-muted-foreground">{t(`fartlek.landing.feature.${f.id}.text`)}</span>}
                  </span>
                  {/* Points at what opens: down below the row, or the window to the left on a wide screen. */}
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-full transition", on ? "bg-primary text-primary-foreground" : "bg-accent text-primary")}>
                    <Chevron className="size-4 lg:rotate-90" />
                  </span>
                </button>
                {/* Without room for the window beside the list, the screen opens under the row that was pressed. */}
                {on && (
                  <div className="pt-7 pb-5 lg:hidden">
                    <div className="hidden md:block">{inWindow}</div>
                    <div className={`mx-auto w-full max-w-[318px] md:hidden ${CROP}`}><Phone screen={id} /></div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="hidden lg:block">{inWindow}</div>
    </section>
  );
}
