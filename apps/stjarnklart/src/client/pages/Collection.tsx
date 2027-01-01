import { ITEMS, KINDS } from "@/shared/items";
import { Progress } from "../components/bits";
import { Picture } from "../components/Picture";
import { text } from "../format";
import { type MsgKey, t } from "../i18n";
import { go } from "../nav";

export function Collection({ found }: { found: ReadonlySet<string> }) {
  return (
    <>
      <h1 className="min-h-11 text-3xl md:text-4xl">{t("all.title", { n: found.size, all: ITEMS.length })}</h1>
      <Progress n={found.size} all={ITEMS.length} />
      {KINDS.map((k) => {
        const items = ITEMS.filter((x) => x.kind === k);
        return (
          <section key={k}>
            <h2 className="mt-6 mb-2.5 text-xl">{t("kind.count", { kind: t(`kind.${k}` as MsgKey), n: items.filter((x) => found.has(x.id)).length, all: items.length })}</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-2">
              {items.map((x) => {
                const lit = found.has(x.id), { name } = text(x);
                return (
                  <button key={x.id} type="button" aria-label={lit ? t("all.lit", { name }) : name} onClick={() => go({ item: x.id })}
                    className={`flex flex-col items-center gap-1.5 rounded-card border px-1 py-2.5 text-sm leading-tight focus-visible:outline-2 focus-visible:outline-ring ${lit ? "border-transparent bg-card font-semibold" : "border-border text-muted-foreground"}`}>
                    <Picture x={x} lit={lit} className={`size-13 ${lit ? "" : "opacity-60"}`} />{name}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
