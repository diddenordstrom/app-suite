import { t } from "../i18n";
import { buttonClass } from "../ui";

/*
 * For those who want the whole iPhone red, keyboard and notifications and all: two shortcuts that turn a colour filter
 * on and the brightness down, and back. A web app may not do that itself, and can't tell whether they have been added.
 * They are shared from iCloud, which is the only way to hand a shortcut to somebody.
 */
const ON = { name: "Stjärnklart", add: "https://www.icloud.com/shortcuts/4e8360d3af71419dba7271c345cecf6f" };
const OFF = { name: "Stjärnklart av", add: "https://www.icloud.com/shortcuts/bd100ef160954bcda9c64d5c3914d97c" };
const run = (s: { name: string }) => `shortcuts://run-shortcut?name=${encodeURIComponent(s.name)}`;
export const isIphone = () => /iPhone/.test(navigator.userAgent);

export function PhoneRed() {
  if (!isIphone()) return null;
  const link = "underline underline-offset-4";
  return (
    <section className="mt-7">
      <h2 className="mb-2 text-xl">{t("phone.title")}</h2>
      <div className="rounded-card bg-card p-4">
        <p className="mb-3">{t("phone.text")}</p>
        <div className="grid gap-2">
          <a className={buttonClass("primary", "lg")} href={run(ON)}>{t("phone.on")}</a>
          <a className={buttonClass("outline", "lg")} href={run(OFF)}>{t("phone.offButton")}</a>
        </div>
        <details className="mt-1">
          <summary className={`flex min-h-11 cursor-pointer items-center font-semibold ${link}`}>{t("phone.first")}</summary>
          <ol className="list-decimal space-y-2 pl-5">
            <li>{t("phone.step1")} <a className={`inline-block py-1 ${link}`} href={ON.add} target="_blank" rel="noopener">{t("phone.step1on")}</a>, <a className={`inline-block py-1 ${link}`} href={OFF.add} target="_blank" rel="noopener">{t("phone.step1off")}</a>.</li>
            <li>{t("phone.step2")}</li>
            <li>{t("phone.step3")}</li>
          </ol>
        </details>
      </div>
    </section>
  );
}
