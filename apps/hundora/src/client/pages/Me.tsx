import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { SuiteLink, ThemePicker, SegmentedControl } from "@homelab/ui";
import { api, forgetAll, refresh, useAction } from "../api";
import { useMe } from "../me";
import { lang, LANGS, setLang, t } from "../i18n";
import { Ask, ErrorLine, Face, Screen } from "../ui/kit";

export function MePage() {
  const data = useMe().data!;
  const me = data.me!;
  const out = async (path: string) => { await api("POST", path); forgetAll(); location.assign("/"); };
  return (
    <Screen className="gap-8 px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-8">
      <h1 className="display flex items-end gap-3 text-[3.125rem]"><Face person={me} size={52} />{me.name}</h1>
      <section className="flex flex-col gap-3">
        <h2 className="heading">{t("me.clubs")}</h2>
        {data.clubs.map((c) => <Link key={c.id} to={`/klubb/${c.id}`} className="pill pill-line">{c.name}</Link>)}
        {data.mayStartClub ? <Link to="/ny-klubb" className="quiet">{t("club.new")}</Link> : <p>{t("welcome.outside")}</p>}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="heading">{t("me.find")}</h2>
        <SecretLink />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="heading">{t("me.app")}</h2>
        <NameForm name={me.name} />
        <div><span className="mb-1 block font-bold">{t("settings.theme")}</span><ThemePicker className="flex w-full" /></div>
        <div><span className="mb-1 block font-bold">{t("settings.language")}</span><SegmentedControl className="flex w-full" value={lang} onChange={setLang} options={LANGS} aria-label={t("settings.language")} /></div>
        {data.authMode !== "demo" && (data.signedIn
          ? <button type="button" className="quiet" onClick={() => void out("/auth/logout")}>{t("me.adminOut")}</button>
          : <Ask label={t("me.forget")} title={t("me.forget")} text={t("me.forgetText")} yes={t("settings.signOut")} onYes={() => out("/me/forget")} />)}
        <SuiteLink />
      </section>
    </Screen>
  );
}

function NameForm({ name: now }: { name: string }) {
  const [name, setName] = useState(now);
  const { run, busy, error } = useAction();
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api("PATCH", "/me", { name }); await refresh(); }); };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor="name" className="font-bold">{t("me.name")}</label>
      <input id="name" className="box" value={name} maxLength={30} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
      <ErrorLine>{error}</ErrorLine>
      {name.trim() && name.trim() !== now && <button className="pill tone-page" disabled={busy}>{t("common.save")}</button>}
    </form>
  );
}

export function SecretLink() {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { run, error } = useAction();
  const fetchLink = (method: string) => async () => { setUrl((await api<{ url: string }>(method, "/me/link")).url); setCopied(false); };
  return (
    <div className="flex flex-col gap-3">
      <p>{t("me.linkText")}</p>
      {url ? <>
        <p className="border-2 border-dashed border-muted-foreground p-4 text-lg font-bold [overflow-wrap:anywhere]">{url}</p>
        <button type="button" className="pill tone-page" onClick={() => void run(async () => { await navigator.clipboard.writeText(url); setCopied(true); })}>{t(copied ? "common.copied" : "common.copy")}</button>
        <Ask label={t("me.linkNew")} title={t("me.linkNew")} text={t("me.linkNewText")} yes={t("me.linkNew")} onYes={fetchLink("POST")} />
      </> : <button type="button" className="pill pill-line" onClick={() => void run(fetchLink("GET"))}>{t("me.linkShow")}</button>}
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}
