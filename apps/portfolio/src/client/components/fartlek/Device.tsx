import { useEffect, useRef, useState } from "react";
import { READY, screenUrl, type ScreenId } from "../../fartlek-demo/screens";
import { t } from "../../i18n";
import { cn } from "../../ui";

/**
 * Fartlek itself, at `width` × `height` CSS pixels and scaled to the room it gets: the app lays out for the
 * device drawn around it, whatever the visitor's own screen is. Loads when it comes near the viewport, and
 * fades in once the screen is in place. To look at, not to use: the demo is one press away.
 */
function Screen({ id, width, height, dark }: { id: ScreenId; width: number; height: number; dark?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(0);
  const [ready, setReady] = useState<ScreenId | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [width]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && e.data?.type === READY) setReady(e.data.screen);
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, []);
  return (
    <div ref={box} role="img" aria-label={t(`fartlek.landing.screen.${id}`)} className="relative w-full overflow-hidden bg-background" style={{ aspectRatio: `${width} / ${height}` }}>
      {/* A hidden frame has no width, so nothing loads for a device this screen size does not show. */}
      {scale > 0 && (
        <iframe key={id} ref={frame} src={screenUrl(id, dark ? "dark" : undefined)} title={t(`fartlek.landing.screen.${id}`)} loading="lazy" inert tabIndex={-1} aria-hidden
          className={cn("pointer-events-none absolute top-0 left-0 max-w-none origin-top-left border-0 transition-opacity duration-500 motion-reduce:transition-none", ready === id ? "opacity-100" : "opacity-0")}
          style={{ width, height, transform: `scale(${scale})` }} />
      )}
    </div>
  );
}

/** A phone; its width comes from `className`. `dark`: the app stays dark whatever the page's theme is. */
export function Phone({ screen, dark, className }: { screen: ScreenId; dark?: boolean; className?: string }) {
  return (
    <div className={cn("@container shrink-0", dark && "wr-dark", className)}>
      <div className="rounded-[16.5cqw] bg-phone p-[2.7cqw] shadow-[0_0_0_1.5px_var(--phone-edge),0_30px_60px_-20px_rgb(20_12_40/0.45)]">
        <div className="overflow-hidden rounded-[14cqw] bg-background">
          <div className="relative h-[11.5cqw]"><div className="absolute top-[26%] left-[35%] h-[58%] w-[30%] rounded-full bg-phone" /></div>
          <Screen id={screen} width={390} height={797} dark={dark} />
        </div>
      </div>
    </div>
  );
}

/** A browser window on a computer, as wide as its parent. */
export function Browser({ screen, path, width = 1060, height = 720, className }: { screen: ScreenId; path: string; width?: number; height?: number; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl shadow-[0_0_0_1.5px_var(--phone-edge),0_30px_60px_-24px_rgb(20_12_40/0.45)] md:rounded-[20px]", className)}>
      <div aria-hidden className="wr-dark relative flex h-11 items-center gap-2 bg-card px-4">
        {[0, 1, 2].map((i) => <span key={i} className="size-2.5 rounded-full bg-muted-foreground/40" />)}
        <span className="absolute left-1/2 -translate-x-1/2 rounded-full bg-background px-5 py-1 text-sm text-muted-foreground">fartlek.didrik.dev{path}</span>
      </div>
      <Screen id={screen} width={width} height={height} />
    </div>
  );
}
