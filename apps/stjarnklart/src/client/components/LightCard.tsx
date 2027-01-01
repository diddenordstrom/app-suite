import { faintest, lightIndex, milkyWay } from "@/shared/light";
import { times } from "../format";
import { t } from "../i18n";

/** The place's own number for how much the lamps take away. */
export function LightBar({ ratio }: { ratio: number }) {
  const n = lightIndex(ratio);
  return (
    <>
      <b className="font-semibold">{t("light.index", { n })}</b>
      <div aria-hidden="true" className="my-2.5 grid grid-cols-10 gap-1">{Array.from({ length: 10 }, (_, i) => <i key={i} className={`h-2.5 rounded-full ${i < n ? "bg-(--clear)" : "bg-border"}`} />)}</div>
    </>
  );
}
export function LightCard({ ratio, at }: { ratio: number; /** The name of the place, when it is not home. */ at: string | null }) {
  const mw = milkyWay(faintest(ratio));
  return (
    <section className="mt-7">
      <h2 className="mb-2 text-xl">{at ? t("light.titleAt", { name: at }) : t("light.title")}</h2>
      <div className="rounded-card bg-card p-4">
        <LightBar ratio={ratio} />
        <p>{ratio < 0.05 ? t("light.natural") : t("light.ratio", { n: times(1 + ratio) })} {mw !== "luck" && t(`light.mw.${mw}`)}</p>
        <p className="mt-2 text-sm text-muted-foreground">{t("light.about")}</p>
      </div>
    </section>
  );
}
