import { useSyncExternalStore } from "react";
import { cn } from "./ui";

/** One short line about what was just done, or what went wrong, at the bottom of the screen wherever one is by then. */
export interface Said { text: string; /** Something that can be done about it, such as taking it back. */ go?: { label: string; run: () => void }; bad?: boolean }
let said: (Said & { n: number }) | null = null, n = 0, timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const show = (s: typeof said) => { said = s; for (const l of listeners) l(); };

export function say(s: Said): void {
  clearTimeout(timer);
  show({ ...s, n: ++n });
  // Longer when there is something to read twice or to press.
  timer = setTimeout(() => show(null), s.bad || s.go ? 7000 : 3000);
}

export function Toast() {
  const s = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => said);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(max(var(--nav,0px),env(safe-area-inset-bottom))+var(--timers,0px)+var(--foot,0px)+0.75rem)] z-40 px-4">
      {/* The region is always there, so that a screen reader hears what comes into it. */}
      <div role="status" className="mx-auto max-w-md">
        {s && (
          <div key={s.n} className={cn("pointer-events-auto flex min-h-13 items-center justify-between gap-4 rounded-md px-4 py-1.5 font-semibold shadow-xl motion-safe:animate-[toast-in_160ms_ease-out]", s.bad ? "bg-danger text-background" : "bg-foreground text-background")}>
            <span className="text-pretty">{s.text}</span>
            {s.go && <button type="button" onClick={() => { show(null); s.go!.run(); }} className="-mr-2 min-h-11 shrink-0 px-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-background">{s.go.label}</button>}
          </div>
        )}
      </div>
    </div>
  );
}
