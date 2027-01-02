import { type ReactNode, useLayoutEffect } from "react";
import { NavLink } from "react-router-dom";
import { t } from "../i18n";
import { useStore } from "../store";
import { BookIcon, GearIcon, ShopIcon, TonightIcon, WeekIcon } from "./icons";
import { cn } from "../ui";
import { choice, IconLink } from "./Page";

const TABS = [["/", "tonight.title", TonightIcon], ["/veckan", "week.title", WeekIcon], ["/handla", "shop.tab", ShopIcon], ["/recept", "list.title", BookIcon]] as const;
/** How much of the screen's bottom the sections take on a phone, for what else sits there (--nav). */
const HEIGHT = "calc(3.75rem + env(safe-area-inset-bottom))";

/** The sections: within reach of a thumb at the bottom of a phone, and as the sections of a paper on a wider screen. */
export function Sections({ children }: { children?: ReactNode }) {
  const { old } = useStore();
  useLayoutEffect(() => {
    const root = document.documentElement, narrow = matchMedia("(max-width: 39.99rem)");
    const set = () => { if (narrow.matches) root.style.setProperty("--nav", HEIGHT); else root.style.removeProperty("--nav"); };
    set();
    narrow.addEventListener("change", set);
    return () => { narrow.removeEventListener("change", set); root.style.removeProperty("--nav"); };
  }, []);
  return (
    <>
      <div className="flex items-center gap-5 sm:border-b sm:border-border">
        <nav aria-label={t("nav.sections")} className="flex sm:gap-5 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-20 max-sm:h-(--nav) max-sm:border-t max-sm:border-border max-sm:bg-background max-sm:pb-[env(safe-area-inset-bottom)]">
          {TABS.map(([to, name, Icon]) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => cn("whitespace-nowrap max-sm:flex max-sm:flex-1 max-sm:flex-col max-sm:items-center max-sm:justify-center max-sm:gap-0.5 max-sm:text-sm max-sm:shadow-none", choice(isActive), isActive && "max-sm:text-signature")}>
              <Icon className="size-6 sm:hidden" />{t(name)}
            </NavLink>
          ))}
        </nav>
        <span className="-mr-3 ml-auto flex">{children}<IconLink to="/installningar" label={t("nav.settings")}><GearIcon /></IconLink></span>
      </div>
      {old && <p role="status" className="mt-3 bg-muted px-3 py-2 text-sm">{t("offline.old")}</p>}
    </>
  );
}
