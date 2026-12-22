/**
 * One Fartlek screen, for a frame on the /fartlek page: Fartlek's real pages in its real shell, on recorded
 * demo data. It runs in an iframe so that the app's breakpoints see the frame's width, not the visitor's.
 */
import "./api";
import { ACTIVITY } from "./api";
import "./index.css";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import { routes, Shell } from "@fartlek/client/App";
import { AuthProvider } from "@fartlek/client/auth";
import { SyncProvider } from "@fartlek/client/garminSync";
import { FartlekTours } from "@fartlek/client/guide";
import { t as ft } from "@fartlek/client/i18n";
import { SettingsProvider } from "@fartlek/client/prefs";
import { t } from "../i18n";
import { READY, SCREENS, type ScreenId } from "./screens";

interface Screen {
  path: string;
  /** A button to press first. */
  press?: string;
  /** Text to scroll to the top of the screen. */
  at?: string;
}

const run = `/activities/${encodeURIComponent(ACTIVITY)}`;
const VIEWS: Record<ScreenId, Screen> = {
  today: { path: "/" },
  week: { path: "/plan" },
  month: { path: "/plan" },
  blocks: { path: "/plan", press: ft("view.block") },
  race: { path: "/plan/races", at: t("fartlek.landing.demo.marathon") },
  progress: { path: "/stats" },
  load: { path: "/stats", at: ft("trends.loadTitle") },
  reps: { path: run, at: ft("pva.title") },
  same: { path: run, at: ft("same.title") },
  muscles: { path: "/gym/stats", at: ft("gym.muscles.weekTitle") },
  fuel: { path: "/tools/fuel" },
  pace: { path: "/tools/pace" },
  spice: { path: "/", at: ft("next.spice.title") },
};

const params = new URLSearchParams(location.search);
const id = SCREENS.find((s) => s === params.get("screen")) ?? "today";
const view = VIEWS[id];

/** The visible element whose own text is `text`, or starts with it. */
function find(text: string, selector = "main *"): HTMLElement | undefined {
  const own = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join("").trim();
  return [...document.querySelectorAll<HTMLElement>(selector)].find((el) => own(el).startsWith(text) && el.tagName !== "OPTION" && el.offsetParent);
}

/** Below Fartlek's top bar on a phone, which stays put. */
const topBar = () => document.querySelector<HTMLElement>(".app-topbar")?.offsetHeight ?? 0;

/** Bring the screen to its place, keep it there while charts and cards settle, then tell the page. */
function useStage() {
  useEffect(() => {
    let pressed = !view.press, still = 0, last = -1, frames = 0, raf = 0;
    const step = () => {
      frames++;
      if (!pressed) {
        const button = find(view.press!, "main button");
        if (button) { button.click(); pressed = true; }
      }
      const loading = document.querySelector("main .skeleton") || !document.querySelector("main h1, main h2");
      const target = view.at ? find(view.at) : undefined;
      if (target) window.scrollBy(0, target.getBoundingClientRect().top - topBar() - 28);
      const height = document.documentElement.scrollHeight;
      still = pressed && !loading && (!view.at || target) && height === last ? still + 1 : 0;
      last = height;
      // Shown anyway after about ten seconds: a screen in the wrong place beats an empty frame.
      if (still < 20 && frames < 600) raf = requestAnimationFrame(step);
      else {
        if (frames >= 600) console.warn(`Fartlek demo: ${id} never settled`);
        window.parent.postMessage({ type: READY, screen: id }, location.origin);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
}

function Stage() {
  useStage();
  return (
    <SettingsProvider>
      <SyncProvider enabled={false}>
        <FartlekTours>
          <Shell><Outlet /></Shell>
        </FartlekTours>
      </SyncProvider>
    </SettingsProvider>
  );
}

// The page's theme picker stores the choice; a stored change reaches every other document on the site.
if (!params.has("theme")) {
  addEventListener("storage", (e) => {
    if (e.key !== "theme") return;
    if (e.newValue === "light" || e.newValue === "dark") document.documentElement.dataset.theme = e.newValue;
    else delete document.documentElement.dataset.theme;
  });
}

const router = createMemoryRouter([{ element: <AuthProvider><Stage /></AuthProvider>, children: routes[0].children }], { initialEntries: [view.path] });
createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
