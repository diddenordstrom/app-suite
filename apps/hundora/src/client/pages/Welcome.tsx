import { useState, type FormEvent } from "react";
import { DemoSignIn } from "@homelab/ui";
import type { Me } from "@/shared/api";
import { api, forgetAll, refresh, useAction } from "../api";
import { t } from "../i18n";
import { canUsePasskeys, enterWithPasskey, hasFaceId } from "../passkey";
import { ErrorLine, Marks, Moment } from "../ui/kit";

/** For a phone nobody is signed in on. */
export function Welcome({ me }: { me: Me }) {
  const [link, setLink] = useState("");
  const { run, busy, error } = useAction();
  const key = useAction();
  const failed = error || new URLSearchParams(location.search).get("fel") === "lank";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => { await api("POST", "/recover", { link: link.trim() }); forgetAll(); await refresh(); });
  };
  return (
    <Moment tone="tone-green">
      <div className="flex items-center justify-between"><b className="text-[1.625rem] tracking-[-0.045em]">hundöra</b><Marks onGreen className="w-[65px]" /></div>
      <h1 className="display text-[3.625rem]">{t("welcome.title")}</h1>
      <p className="text-lg leading-snug">{t("welcome.text")}</p>
      <p className="text-lg leading-snug font-bold">{t(me.signedIn ? "welcome.notAdmin" : "welcome.needLink")}</p>
      <div className="mt-auto flex flex-col gap-3 pt-6">
        <h2 className="subheading">{t("welcome.before")}</h2>
        {canUsePasskeys() && <button type="button" className="pill pill-pink" disabled={busy} onClick={() => void key.run(async () => { if (await enterWithPasskey()) { forgetAll(); await refresh(); } })}>{t(hasFaceId ? "keep.enterFace" : "keep.enterKey")}</button>}
        {key.error && <ErrorLine>{t("keep.unknown")}</ErrorLine>}
        <form onSubmit={submit} className="flex flex-col gap-3">
          <input className="box" value={link} onChange={(e) => setLink(e.target.value)} aria-label={t("welcome.paste")} placeholder={t("welcome.paste")} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          {link.trim() && <button className="pill pill-pink" disabled={busy}>{t("welcome.open")}</button>}
          {failed && <ErrorLine>{t("welcome.badLink")}</ErrorLine>}
        </form>
        {me.authMode !== "demo" && <div className="flex flex-col gap-2 text-foreground"><DemoSignIn /></div>}
        <a href="/api/auth/login" className="quiet">{t("welcome.admin")}</a>
      </div>
    </Moment>
  );
}
