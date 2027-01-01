import type { ButtonHTMLAttributes } from "react";
import type { Item } from "@/shared/items";
import type { Best, Night } from "@/shared/night";
import { clock, easeText, text } from "../format";
import { t } from "../i18n";
import { go } from "../nav";
import { Picture } from "./Picture";

export const TextButton = ({ className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={`min-h-11 text-left underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring ${className}`} {...p} />;

/** Something to go and find. It says when, but not where: that is what the hints are for. */
export function Pick({ x, best, night, limit }: { x: Item; best: Best | null; night: Night; limit: number | null }) {
  return (
    <button type="button" onClick={() => go({ item: x.id })} className="mt-2.5 grid w-full grid-cols-[4rem_minmax(0,1fr)] items-center gap-3.5 rounded-card bg-card p-3 text-left focus-visible:outline-2 focus-visible:outline-ring">
      <Picture x={x} lit={false} className="size-16" />
      <span>
        <b className="block font-display text-xl leading-tight font-normal">{text(x).name}</b>
        <span className="text-muted-foreground">{best ? t("pick.best", { at: clock(night.steps[best.step]!.t) }) : t("pick.not")} {easeText(x, limit)}.</span>
      </span>
    </button>
  );
}
export function Progress({ n, all }: { n: number; all: number }) {
  return <div className="my-2 h-2 overflow-hidden rounded-full bg-card" role="progressbar" aria-valuenow={n} aria-valuemin={0} aria-valuemax={all}><i className="block h-full bg-primary" style={{ width: `${(n / all) * 100}%` }} /></div>;
}
