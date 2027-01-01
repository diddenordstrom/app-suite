import type { ReactNode } from "react";
import { t } from "../i18n";
import { go, type Tab } from "../nav";

const ICONS: Record<Exclude<Tab, "spots">, ReactNode> = {
  sky: <><path d="M12 3l1.5 5 5 1.5-5 1.5L12 16l-1.5-5-5-1.5 5-1.5z" /><path d="M2.5 21c4-3 7-2.5 10-1.5s5.5.5 9-1" /></>,
  tonight: <path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z" />,
  all: <><path d="M5 17l4-9 6 3 4-6" /><circle cx="5" cy="17" r="1.6" fill="currentColor" /><circle cx="9" cy="8" r="1.6" fill="currentColor" /><circle cx="15" cy="11" r="1.6" fill="currentColor" /><circle cx="19" cy="5" r="1.6" fill="currentColor" /></>,
  settings: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM9 19.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />,
};
const TABS: Exclude<Tab, "spots">[] = ["sky", "tonight", "all", "settings"];

/** At the thumb. In the late dusk it is the edge of the forest itself (index.css). */
export function TabBar({ tab: at }: { tab: Tab }) {
  // The places to go to are opened from tonight and belong to it.
  const tab = at === "spots" ? "tonight" : at;
  return (
    <nav className={`tabbar relative z-10 grid grid-cols-4 md:hidden ${tab === "sky" ? "on-sky" : ""}`}>
      {TABS.map((k) => (
        <button key={k} type="button" aria-current={tab === k ? "page" : undefined} onClick={() => go({ tab: k, item: null })} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${tab === k ? "font-semibold text-signature" : "text-muted-foreground"}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className="size-6" aria-hidden="true">{ICONS[k]}</svg>{t(`tab.${k}`)}
        </button>
      ))}
    </nav>
  );
}
