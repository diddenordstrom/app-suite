import { t } from "../i18n";

const ASKED = ["ai", "paper", "phone", "map", "kept"] as const;

/** What people wonder about, each answer under its question. */
export function Questions() {
  return (
    <div className="flex flex-col">
      {ASKED.map((q, i) => (
        <details key={q} open={i === 0} className="group border-b-[1.5px] border-edge/40 last:border-0">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-xl py-3 font-display text-[1.35rem] leading-tight font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            {t(`ask.${q}`)}<span aria-hidden="true" className="text-[1.8rem] leading-none transition-transform group-open:rotate-45">+</span>
          </summary>
          <div className="flex max-w-[62ch] flex-col gap-3 pb-5 text-lg leading-relaxed">{t(`ask.${q}.answer`).split("\n").map((p) => <p key={p}>{p}</p>)}</div>
        </details>
      ))}
    </div>
  );
}
