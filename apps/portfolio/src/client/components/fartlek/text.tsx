import type { ReactNode } from "react";
import { cn } from "../../ui";

/** The Fartlek page's headline and its body text; the colour follows the theme or the dark band they sit in. */
export function H2({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return <h2 id={id} className={cn("text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.06] font-[650] tracking-[-0.035em] text-balance text-foreground", className)}>{children}</h2>;
}

/** On a phone a tall screen is cut and fades out, so the page stays short. */
export const CROP = "max-md:h-[440px] max-md:overflow-hidden max-md:px-1 max-md:pt-1 max-md:mask-[linear-gradient(#000_74%,transparent)]";

export function Lead({ className, children }: { className?: string; children: ReactNode }) {
  return <p className={cn("text-[19px] leading-normal text-pretty text-muted-foreground", className)}>{children}</p>;
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} className="inline-flex min-h-11 items-center rounded-lg text-[17px] font-semibold text-primary underline decoration-[1.5px] underline-offset-[5px] focus-visible:outline-2 focus-visible:outline-ring">{children}</a>;
}
