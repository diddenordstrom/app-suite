/** Stjärnklart's strings on top of the suite's shared ones (@homelab/i18n). What is said about each thing in the sky is in shared/texts.ts. */
import { createI18n } from "@homelab/i18n";
import * as strings from "./strings";

export { lang, LANGS, locale, setLang, type Lang } from "@homelab/i18n";

export const { t, tn } = createI18n({ en: strings.en, sv: strings.sv });
export type MsgKey = Parameters<typeof t>[0];
