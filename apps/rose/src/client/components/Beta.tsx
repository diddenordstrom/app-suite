import { t } from "../i18n";
import { cn } from "../ui";

export const Beta = ({ className }: { className?: string }) =>
  <span className={cn("inline-flex shrink-0 items-center rounded-[0.8rem_1.1rem_0.9rem_1.2rem] bg-signature-soft px-2.5 py-1 font-sans text-sm leading-none font-semibold tracking-normal text-signature-foreground", className)}>{t("beta")}</span>;
