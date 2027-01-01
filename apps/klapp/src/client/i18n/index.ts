/** Klapp's strings on top of the suite's shared ones (@homelab/i18n). `en` is the source of truth for the keys. */
import { createI18n } from "@homelab/i18n";
import * as strings from "./strings";

export { lang, locale, setLang } from "@homelab/i18n";
export const { t, tn } = createI18n({ en: strings.en, sv: strings.sv });
export type MsgKey = Parameters<typeof t>[0];
