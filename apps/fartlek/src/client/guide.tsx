import { useCallback, useEffect, useState, type ReactNode } from "react";
import { TourProvider, useAutoTour, useTour, type Tour, type TourStep } from "./ui";
import { api } from "./http";
import { t } from "./i18n";
import { StartWizard } from "./startwizard";

/** Which tours the user has seen live on the server, so they don't come back on a new phone. */
export function FartlekTours({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState<string[] | null>(null);
  useEffect(() => {
    api<{ seen: string[] }>("/tours").then((r) => setSeen(r.seen)).catch(() => setSeen([]));
  }, []);
  const onSeen = useCallback((id: string) => {
    void api<{ seen: string[] }>(`/tours/${id}`, { method: "PUT" }).then((r) => setSeen(r.seen)).catch(() => {});
  }, []);
  return <TourProvider seen={seen} onSeen={onSeen}>{children}</TourProvider>;
}

const s = (target: string | undefined, key: string, extra: Partial<TourStep> = {}): TourStep => ({
  target, title: t(`tour.${key}Title` as never), body: t(`tour.${key}Body` as never), ...extra,
});

/**
 * The first-login tour: a few steps only, in page order. Without Garmin it walks the user to
 * Settings, waits for the key (GarminCard signals "garmin-connected") and shows the sync that then
 * starts by itself; those steps replace the tour of the week, since setting up comes first.
 */
export function onboardingTour({ needsGarmin, welcome = true }: { needsGarmin: boolean; welcome?: boolean }): Tour {
  const home = { route: "/" };
  const steps: TourStep[] = [
    // After the start wizard, which already said welcome, the tour goes straight to the app.
    ...(welcome ? [s(undefined, "welcome", home)] : []),
    s("home-form", "form", home),
    ...(needsGarmin
      ? [
          s("nav-settings", "settings", { advance: "click" }),
          s("settings-garmin", "key", { route: "/settings", advance: { signal: "garmin-connected" } }),
          s("settings-sync", "sync", { route: "/settings", optional: true }),
        ]
      : [s("home-week", "week", home), s("nav-plan", "plan")]),
  ];
  return { id: "onboarding", steps };
}

/** Statistik's Trender view, top to bottom (HRV and critical speed explain themselves with ⓘ). Started from
 *  the view itself, so no route: a route with a query string would never match the pathname. */
export const trendsTour = (): Tour => ({
  id: "trends",
  steps: [
    s("trends-load", "tLoad"),
    s("trends-threshold", "tThreshold", { optional: true }),
  ],
});

/** The first login: the start wizard for a new account, the tour in the demo. */
export function OnboardingAuto({ demo }: { demo: boolean }) {
  const { seen, markSeen } = useTour();
  const [tour, setTour] = useState<Tour | null>(null);
  const pending = seen != null && !seen.includes("onboarding");
  useEffect(() => {
    if (!pending || tour || !demo) return;
    setTour(onboardingTour({ needsGarmin: false }));
  }, [pending, tour, demo]);
  useAutoTour(tour);
  // A new account gets the start wizard instead (docs/decisions/fartlek-light-mode.md); finishing it counts as the tour seen.
  if (pending && !demo) return <StartWizard onDone={() => markSeen("onboarding")} />;
  return null;
}
