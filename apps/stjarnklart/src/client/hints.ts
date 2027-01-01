import type { Item } from "@/shared/items";
import type { Best } from "@/shared/night";
import { height, text, windIn } from "./format";
import { t } from "./i18n";

/** Three, each giving away more than the last: the direction, the height, and the way there (which the map then shows). */
export const hintsFor = (x: Item, at: Pick<Best, "alt" | "az">): string[] => [t("hint.wind", { wind: windIn(at.az) }), t("hint.height", { height: height(at.alt) }), x.kind === "planet" ? t("hint.map") : text(x).how];
