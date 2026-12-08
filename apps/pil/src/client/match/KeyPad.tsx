import { useState } from "react";
import { MISS, type Dart } from "@/shared/dart";
import { t } from "../i18n";

const X01_KEYS = Array.from({ length: 20 }, (_, i) => i + 1);
const CRICKET_KEYS = [15, 16, 17, 18, 19, 20];

const key = "h-[52px] rounded-xl border border-card-edge bg-card text-[19px] font-extrabold tabular-nums shadow-control transition focus-visible:outline-2 focus-visible:outline-ring enabled:active:scale-[0.97] disabled:opacity-45";
const on = "!border-signature !bg-signature-soft !text-signature-foreground";

/** Key input: Double / Treble toggles (reset after each dart), the numbers, 25, Bull and Miss. */
export function KeyPad({ cricket, disabled, onDart }: { cricket: boolean; disabled?: boolean; onDart: (d: Dart) => void }) {
  const [mod, setMod] = useState<1 | 2 | 3>(1);
  const prefix = mod === 2 ? "D" : mod === 3 ? "T" : "";
  const throwDart = (d: Dart) => { setMod(1); onDart(d); };

  return (
    <div className="flex flex-1 flex-col justify-end gap-2 px-3 py-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={disabled} aria-pressed={mod === 2} onClick={() => setMod(mod === 2 ? 1 : 2)} className={`${key} !text-base ${mod === 2 ? on : ""}`}>{t("match.double")}</button>
        <button type="button" disabled={disabled} aria-pressed={mod === 3} onClick={() => setMod(mod === 3 ? 1 : 3)} className={`${key} !text-base ${mod === 3 ? on : ""}`}>{t("match.treble")}</button>
      </div>
      <div className={`grid gap-2 ${cricket ? "grid-cols-3" : "grid-cols-5"}`}>
        {(cricket ? CRICKET_KEYS : X01_KEYS).map((n) => (
          <button key={n} type="button" disabled={disabled} onClick={() => throwDart({ segment: n, multiplier: mod })} className={key}>{prefix}{n}</button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" disabled={disabled || mod === 3} onClick={() => throwDart({ segment: 25, multiplier: mod === 2 ? 2 : 1 })} className={key}>25</button>
        <button type="button" disabled={disabled} onClick={() => throwDart({ segment: 25, multiplier: 2 })} className={`${key} !text-base`}>{t("match.bull")}</button>
        <button type="button" disabled={disabled} onClick={() => throwDart({ ...MISS })} className={`${key} !text-base`}>{t("match.miss")}</button>
      </div>
    </div>
  );
}
