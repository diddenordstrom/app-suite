import { locale, t } from "../i18n";
import { fmtNum, sharePct } from "../statsFormat";
import type { DartByDartTip, DoublesTip, SpreadTip, Tip, TipBasis } from "@/shared/tips";
import { SpreadFan } from "./SpreadFan";

const card = "flex flex-col gap-2.5 rounded-2xl border border-card-edge bg-card px-4 py-3.5 shadow-card";
const pct = (n: number) => String(sharePct(n));
const dec = (n: number) => fmtNum(n, 1, locale);

function Card({ tag, title, basedOn, period, children }: { tag: string; title: string; basedOn: TipBasis; period: string; children: React.ReactNode }) {
  return (
    <section className={card}>
      <div>
        <div className="inline-block rounded-full bg-signature-soft px-2.5 py-0.5 text-xs font-extrabold text-signature-foreground">{tag}</div>
        <h2 className="mt-2 text-[17px] font-black">{title}</h2>
      </div>
      {children}
      <p className="text-xs text-muted-foreground">{t("tips.basedOn", { n: basedOn.darts, period })}</p>
    </section>
  );
}

function Spread({ tip, period }: { tip: SpreadTip; period: string }) {
  const n = tip.numbers;
  const big = n.pull === 1 ? { n: 1, share: n.one } : { n: 5, share: n.five };
  const small = n.pull === 1 ? { n: 5, share: n.five } : { n: 1, share: n.one };
  return (
    <Card tag={t("tips.tag.darts", { period })} title={n.pull === 1 ? t("tips.spread.right") : n.pull === 5 ? t("tips.spread.left") : t("tips.spread.even")} basedOn={tip.basedOn} period={period}>
      <p className="text-[13px] text-muted-foreground">{t("tips.spread.intro", { n: tip.basedOn.darts })}</p>
      <SpreadFan
        label={t("tips.spread.aria", { five: pct(n.five), twenty: pct(n.twenty), one: pct(n.one), other: pct(n.other) })}
        slices={[
          { n: 5, share: n.five, pct: `${pct(n.five)} %` },
          { n: 20, share: n.twenty, pct: `${pct(n.twenty)} %` },
          { n: 1, share: n.one, pct: `${pct(n.one)} %` },
        ]}
      />
      <p className="text-center text-xs text-muted-foreground">{t("tips.spread.other", { n: pct(n.other) })} · {t("tips.spread.treble", { n: pct(n.treble20) })}</p>
      <p className="text-sm leading-5">
        {n.pull
          ? t("tips.spread.pull", { big: big.n, a: pct(big.share), small: small.n, b: pct(small.share), side: n.pull === 1 ? t("tips.spread.pull.right") : t("tips.spread.pull.left") })
          : t("tips.spread.evenText", { one: pct(n.one), five: pct(n.five) })}
      </p>
      {n.pull && <p className="text-[13px] text-muted-foreground">{t("tips.spread.try")}</p>}
    </Card>
  );
}

function Doubles({ tip, period }: { tip: DoublesTip; period: string }) {
  const { best, worst, leave } = tip.numbers;
  return (
    <Card tag={t("tips.tag.doubles", { period })} title={leave ? t("tips.doubles.leave", { better: leave.better, usual: leave.usual }) : t("tips.doubles.best", { dart: best.dart })} basedOn={tip.basedOn} period={period}>
      <p className="text-sm leading-5">
        {t("tips.doubles.text", { best: best.dart, bestPct: pct(best.rate), bestHits: best.hits, bestAttempts: best.attempts, worst: worst.dart, worstPct: pct(worst.rate), worstHits: worst.hits, worstAttempts: worst.attempts })}
      </p>
      <p className="text-[13px] text-muted-foreground">{leave ? t("tips.doubles.leaveTry", { better: leave.better, usual: leave.usual }) : t("tips.doubles.try", { best: best.dart })}</p>
    </Card>
  );
}

function DartByDart({ tip, period }: { tip: DartByDartTip; period: string }) {
  const { avg, weakest, slowStart } = tip.numbers;
  const best = avg.indexOf(Math.max(...avg)) + 1;
  const ord = (n: number) => t(`tips.dbd.ord.${n}` as "tips.dbd.ord.1");
  return (
    <Card tag={t("tips.tag.dbd", { period })} title={weakest ? t(`tips.dbd.weak.${weakest.dart}` as "tips.dbd.weak.1") : t("tips.dbd.slow")} basedOn={tip.basedOn} period={period}>
      {weakest && (
        <>
          <p className="text-sm leading-5">{t("tips.dbd.weakText", { low: dec(avg[weakest.dart - 1]), lowOrd: ord(weakest.dart), high: dec(avg[best - 1]), highOrd: ord(best) })}</p>
          <p className="text-[13px] text-muted-foreground">{t(`tips.dbd.try.${weakest.dart}` as "tips.dbd.try.1")}</p>
        </>
      )}
      {slowStart && <p className={weakest ? "text-[13px] text-muted-foreground" : "text-sm leading-5"}>{t("tips.dbd.slowText", { first: dec(slowStart.first), rest: dec(slowStart.rest) })}</p>}
    </Card>
  );
}

/** One card per tip, in the order the analysis returns them. */
export function PersonalTips({ tips, period }: { tips: Tip[]; period: string }) {
  return (
    <>
      {tips.map((tip) =>
        tip.kind === "spread20" ? <Spread key={tip.id} tip={tip} period={period} />
        : tip.kind === "doubles" ? <Doubles key={tip.id} tip={tip} period={period} />
        : <DartByDart key={tip.id} tip={tip} period={period} />)}
    </>
  );
}
