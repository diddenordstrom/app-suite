import { useState, type ReactNode } from "react";
import { SegmentedControl } from "../ui";
import { t } from "../i18n";
import { type Fingers, GripDrawing } from "./GripDrawing";
import { StanceDrawing } from "./StanceDrawing";
import { ThrowDrawing } from "./ThrowDrawing";

interface Step {
  title: string;
  text: string;
}

const card = "flex flex-col gap-2.5 rounded-2xl border border-card-edge bg-card px-4 py-3.5 shadow-card";

function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="flex flex-col gap-1.5">
      {steps.map((s, i) => (
        <li key={s.title} className="flex items-start gap-2.5 text-sm leading-5">
          <span className="inline-flex size-[22px] flex-none items-center justify-center rounded-full bg-signature-soft text-xs font-black text-signature-foreground">{i + 1}</span>
          <span><b>{s.title}</b> {s.text}</span>
        </li>
      ))}
    </ol>
  );
}

function TechniqueCard({ id, title, intro, children, steps }: { id: string; title: string; intro: string; children: ReactNode; steps: Step[] }) {
  return (
    <section className={card} aria-labelledby={id}>
      <div>
        <h2 id={id} className="text-[17px] font-black">{title}</h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{intro}</p>
      </div>
      {children}
      <StepList steps={steps} />
    </section>
  );
}

export function StanceCard() {
  const steps = [1, 2, 3, 4].map((n) => ({ title: t(`tips.stance.${n}.title` as "tips.stance.1.title"), text: t(`tips.stance.${n}.text` as "tips.stance.1.text") }));
  return (
    <TechniqueCard id="stance-title" title={t("tips.stance.title")} intro={t("tips.stance.intro")} steps={steps}>
      <StanceDrawing label={t("tips.stance.aria")} side={t("tips.stance.side")} above={t("tips.stance.above")} line={t("tips.stance.line")} board={t("tips.stance.board")} />
    </TechniqueCard>
  );
}

/** Step 4 is the one that changes with the number of fingers. */
function gripSteps(f: Fingers): Step[] {
  const fourth = f === 2
    ? { title: t("tips.grip.4.two.title"), text: t("tips.grip.4.two.text") }
    : f === 3
      ? { title: t("tips.grip.4.three.title"), text: t("tips.grip.4.three.text") }
      : { title: t("tips.grip.4.four.title"), text: t("tips.grip.4.four.text") };
  return [
    { title: t("tips.grip.1.title"), text: t("tips.grip.1.text") },
    { title: t("tips.grip.2.title"), text: t("tips.grip.2.text") },
    { title: t("tips.grip.3.title"), text: t("tips.grip.3.text") },
    fourth,
    { title: t("tips.grip.5.title"), text: t("tips.grip.5.text") },
  ];
}

export function GripCard() {
  const [fingers, setFingers] = useState<Fingers>(3);
  const suits = fingers === 2
    ? { title: t("tips.grip.two.suits"), text: t("tips.grip.two.suitsText"), aria: t("tips.grip.two.aria") }
    : fingers === 3
      ? { title: t("tips.grip.three.suits"), text: t("tips.grip.three.suitsText"), aria: t("tips.grip.three.aria") }
      : { title: t("tips.grip.four.suits"), text: t("tips.grip.four.suitsText"), aria: t("tips.grip.four.aria") };
  return (
    <section className={card} aria-labelledby="grip-title">
      <div>
        <h2 id="grip-title" className="text-[17px] font-black">{t("tips.grip.title")}</h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{t("tips.grip.intro")}</p>
      </div>
      <SegmentedControl
        className="w-full [&>button]:flex-1"
        aria-label={t("tips.grip.fingers")}
        value={String(fingers) as "2" | "3" | "4"}
        onChange={(v) => setFingers(Number(v) as Fingers)}
        options={[{ value: "2", label: t("tips.grip.two") }, { value: "3", label: t("tips.grip.three") }, { value: "4", label: t("tips.grip.four") }]}
      />
      <p className="text-[13px] leading-[18px] text-muted-foreground"><b className="text-foreground">{suits.title}</b> {suits.text}</p>
      <GripDrawing fingers={fingers} label={suits.aria} />
      <StepList steps={gripSteps(fingers)} />
    </section>
  );
}

export function ThrowCard() {
  const steps = [1, 2, 3, 4].map((n) => ({ title: t(`tips.throw.${n}.title` as "tips.throw.1.title"), text: t(`tips.throw.${n}.text` as "tips.throw.1.text") }));
  return (
    <TechniqueCard id="throw-title" title={t("tips.throw.title")} intro={t("tips.throw.intro")} steps={steps}>
      <ThrowDrawing label={t("tips.throw.aria")} />
    </TechniqueCard>
  );
}
