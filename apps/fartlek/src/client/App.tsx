import { useEffect, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, type RouteObject } from "react-router-dom";
import { ActiveGymBar } from "./gympill";
import { AppShell, Badge, Button, Card, DemoBanner, DemoSignIn, Logo, WhatsNew, type NavItem } from "./ui";
import { GearIcon } from "./bits";
import { AuthProvider, useAuth } from "./auth";
import { t } from "./i18n";
import { SettingsProvider } from "./prefs";
import { NewRunBanner, SyncProvider } from "./garminSync";
import { RevealSheet } from "./reveal";
import { FartlekTours, OnboardingAuto } from "./guide";
import { NEWS } from "./news";
import { Home } from "./pages/Home";
import { Plan } from "./pages/Plan";
import { Races } from "./pages/Races";
import { Compare } from "./pages/Compare";
import { Activities, ActivityPage } from "./pages/Activities";
import { Stats } from "./pages/Stats";
import { Wrapped } from "./pages/Wrapped";
import { Settings, SettingsSection } from "./pages/Settings";
import { PaceCalculator, Tools } from "./pages/Tools";
import { FuelCalculator } from "./pages/ToolsFuel";
import { RaceCalculator } from "./pages/ToolsRace";
import { Gym } from "./pages/Gym";
import { GymHistory } from "./pages/GymHistory";
import { GymRoutines } from "./pages/GymRoutines";
import { GymStats } from "./pages/GymStats";
import { useSettings } from "./prefs";
import { useGymUser } from "./gymlog";
import { ScrollMemory } from "./scrollmemory";

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

/** A runner, mid-stride: a head and a body line, so it does not read as the trends chart. */
const RunnerIcon = () => (
  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="15" cy="4.5" r="1.8" /><path d="M13.5 8.5l-2.5 5 3.5 3-1 4.5M11 13.5l-3 3.5-3.5.5M13.5 8.5l-3.5 1.5-1.5 3M13.5 8.5l3.5 2.5 2.5-1" />
  </svg>
);

/** A dumbbell: two plates each side of a bar. */
const GymIcon = () => <Icon d="M6 7v10M3 9.5v5M18 7v10M21 9.5v5M6 12h12" />;

/**
 * The phone's tabs: Today, Plan, Activities, Progress. Gym is a quick action on Today (a desktop sidebar
 * entry, only for a runner who uses the gym: gymlog.ts, useGymUser), and the profile is the circle in
 * Today's header, which leads to the settings.
 */
const nav = (gym: boolean, statsNew: boolean): NavItem[] => [
  { to: "/", tour: "nav-home", label: t("nav.today"), icon: <Icon d="M12 3v2M12 19v2M5 12H3M21 12h-2M7 7l-1.4-1.4M18.4 18.4 17 17M7 17l-1.4 1.4M18.4 5.6 17 7M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" /> },
  { to: "/plan", tour: "nav-plan", label: t("nav.plan"), icon: <Icon d="M4 5h16v15H4zM4 9h16M8 3v4M16 3v4" /> },
  { to: "/activities", tour: "nav-activities", label: t("nav.activities"), icon: <RunnerIcon /> },
  ...(gym ? [{ to: "/gym", tour: "nav-gym", label: t("nav.gym"), icon: <GymIcon />, desktopOnly: true }] : []),
  { to: "/stats", tour: "nav-stats", label: t("nav.progress"), badge: statsNew ? t("nav.new") : undefined, icon: <Icon d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
  { to: "/settings", tour: "nav-settings", label: t("nav.settings"), icon: <GearIcon className="size-5" />, desktopOnly: true },
];

/**
 * The app's routes, for a data router (main.tsx): only a data router runs navigations as view
 * transitions, Back included (docs/decisions/fartlek-transitions.md). App is the layout around them.
 */
export const routes: RouteObject[] = [{
  element: <AuthProvider><App /></AuthProvider>,
  children: [
    { path: "/", element: <Home /> },
    { path: "/plan", element: <Plan /> },
    { path: "/plan/races", element: <Races /> },
    { path: "/plan/compare", element: <Compare /> },
    { path: "/activities", element: <Activities /> },
    { path: "/activities/:id", element: <ActivityPage /> },
    { path: "/stats", element: <Stats /> },
    { path: "/trends", element: <TrendsRedirect /> },
    { path: "/settings", element: <Settings /> },
    { path: "/settings/:section", element: <SettingsSection /> },
    { path: "/tools", element: <Tools /> },
    { path: "/tools/pace", element: <PaceCalculator /> },
    { path: "/tools/fuel", element: <FuelCalculator /> },
    { path: "/tools/race", element: <RaceCalculator /> },
    { path: "/gym", element: <GymRoutines /> },
    { path: "/gym/history", element: <GymHistory /> },
    { path: "/gym/stats", element: <GymStats /> },
    { path: "/gym/session", element: <Gym /> },
    { path: "/wrapped", element: <Wrapped /> },
    { path: "*", element: <NotFound /> },
  ],
}];

/** On the Vite dev server (`/demo` there included) the start wizard, the news dialog and the demo banner stay away: they only cover what is being worked on. */
const local = import.meta.env.DEV;

export function App() {
  const { user, loading, devMode, demoMode, logout } = useAuth();
  const { pathname } = useLocation();
  if (loading) return null; // a split second before sign-in is known; the page skeletons take over after
  if (!user) return isPublic(pathname) ? <PublicShell /> : <SignIn />;
  return (
    <SettingsProvider>
    <SyncProvider enabled={!demoMode}>
    <FartlekTours>
    {!local && <OnboardingAuto />}
    {!local && <WhatsNew app="Fartlek" entries={NEWS} />}
      <Shell
        footer={
          <div className="space-y-2 text-xs text-muted-foreground">
            {devMode && <Badge tone="warning">{t("shell.devMode")}</Badge>}
            {demoMode ? <Badge tone="signature">{t("demo.mode")}</Badge> : <div>{user.name ?? user.email}</div>}
            {/* Signing out is rare: a quiet link, not a button with the weight of a main action. */}
            {!devMode && <Button variant="ghost" className="h-7 w-fit px-2 -ml-2 text-xs text-muted-foreground hover:text-foreground" onClick={logout}>{demoMode ? t("demo.end") : t("settings.signOut")}</Button>}
          </div>
        }
      >
        <ScrollMemory />
        {demoMode && !local && <DemoBanner onEnd={logout} />}
        <NewRunBanner />
        <RevealSheet />
        <Outlet />
        <ActiveGymBar />
      </Shell>
    </FartlekTours>
    </SyncProvider>
    </SettingsProvider>
  );
}

/** The app's shell; inside the settings, which say whether the gym tab shows. The portfolio's Fartlek page renders it too, around the same pages. */
export function Shell({ footer, children }: { footer?: ReactNode; children: ReactNode }) {
  const { settings, loaded } = useSettings();
  const gym = useGymUser(settings.gymDays, loaded);
  const statsNew = useNewUntilSeen("/stats");
  return <AppShell title="Fartlek" logo={Logo} nav={nav(gym, statsNew)} mainClassName="max-w-7xl" viewTransition footer={footer}>{children}</AppShell>;
}

/** A "New" tag that stays until the runner has opened the page once (per device). */
function useNewUntilSeen(path: string): boolean {
  const key = `fartlek.seen:${path}`;
  const { pathname } = useLocation();
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } });
  useEffect(() => {
    if (seen || !pathname.startsWith(path)) return;
    try { localStorage.setItem(key, "1"); } catch { /* private mode: the tag just stays */ }
    setSeen(true);
  }, [pathname, path, key, seen]);
  return !seen;
}

function NotFound() {
  return <p className="text-muted-foreground">{t("app.notFound")}</p>;
}

/** Pages anyone may open without signing in: the calculators (docs/decisions/fartlek-calculators.md). */
const isPublic = (path: string) => path === "/tools" || path.startsWith("/tools/");

/** The calculators for a visitor: the mark, a sign-in link and the page, without the app's nav or settings. */
function PublicShell() {
  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center justify-between border-b border-border px-4">
        <a href="/tools" className="flex items-center gap-2 font-semibold"><Logo className="size-7" />Fartlek</a>
        <a href="/api/auth/login" className="inline-flex min-h-11 items-center text-[15px] font-medium text-primary hover:underline">{t("tools.signIn")}</a>
      </header>
      <main className="px-4 py-5"><Outlet /></main>
    </div>
  );
}

function SignIn() {
  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-sm space-y-4 text-center">
        <h1 className="text-lg font-semibold">Fartlek</h1>
        <p className="text-sm text-muted-foreground">{t("app.tagline")}</p>
        <Button className="w-full" onClick={() => (location.href = "/api/auth/login")}>{t("app.signIn")}</Button>
        <DemoSignIn />
      </Card>
    </div>
  );
}

/** Trender is a view of Statistik now (docs/decisions/fartlek-period-stats.md); old links and bookmarks land there. */
function TrendsRedirect() {
  const { hash } = useLocation();
  return <Navigate replace to={{ pathname: "/stats", hash }} />;
}
