import { createContext, type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DemoBanner, Spinner } from "./ui";
import { endDemoOnServer, getDemo } from "./api";
import { forgetGang, forgetGangData } from "./gangs";

/** The demo gang the server seeds (server/demo.ts). */
export const DEMO_CODE = "DARTS";

const DemoContext = createContext(false);
/** True while the visitor is in the demo. Pil has no users, so the server says so on /api/health. */
export const useDemo = () => useContext(DemoContext);

/** Ending deletes the visitor's demo database (server-kit) and what this device cached about the demo gang. */
export async function endDemo() {
  try { await endDemoOnServer(); } catch { /* the demo expires on its own */ }
  forgetGang(DEMO_CODE);
  forgetGangData(DEMO_CODE);
  location.href = "/start";
}

/** Asks the server once whether this is a demo; renders the banner above the app when it is. */
export function DemoGate({ children }: { children: ReactNode }) {
  const [demo, setDemo] = useState<boolean | null>(null);
  useEffect(() => { getDemo().then(setDemo, () => setDemo(false)); }, []);
  const banner = useRef<HTMLDivElement>(null);
  // The match screen fills the viewport exactly; it needs to know how much the banner takes (--demo-h).
  useLayoutEffect(() => {
    const el = banner.current;
    const root = document.documentElement.style;
    if (!el) { root.removeProperty("--demo-h"); return; }
    const ro = new ResizeObserver(() => root.setProperty("--demo-h", `${el.offsetHeight}px`));
    ro.observe(el);
    root.setProperty("--demo-h", `${el.offsetHeight}px`);
    return () => { ro.disconnect(); root.removeProperty("--demo-h"); };
  }, [demo]);
  if (demo === null) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  return (
    <DemoContext.Provider value={demo}>
      {demo && <div ref={banner} className="mx-auto flow-root max-w-md px-4 pt-4"><DemoBanner onEnd={() => void endDemo()} /></div>}
      {children}
    </DemoContext.Provider>
  );
}
