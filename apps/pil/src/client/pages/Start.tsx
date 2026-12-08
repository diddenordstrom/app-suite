import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { BusyButton, Card, DemoSignIn, ErrorText, Field, Input, Logo } from "../ui";
import { ApiError, createGang, getGang } from "../api";
import { isCode, normalizeCode } from "../codes";
import { readGangs, rememberGang } from "../gangs";
import { DEMO_CODE, useDemo } from "../demo";
import { t } from "../i18n";

/** "/" goes straight to the latest gang; "/start" is always the start screen. In the demo it is the demo gang; a refused /demo (?demo=full) shows the start screen with why. */
export function Home() {
  const demo = useDemo();
  const [params] = useSearchParams();
  const [latest] = readGangs();
  if (demo) return <Navigate to={`/g/${DEMO_CODE}`} replace />;
  return latest && !params.has("demo") ? <Navigate to={`/g/${latest.code}`} replace /> : <Start />;
}

export function Start() {
  const navigate = useNavigate();
  const demo = useDemo();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<"join" | "create" | null>(null);
  const [error, setError] = useState<{ on: "join" | "create"; text: string } | null>(null);

  async function run(on: "join" | "create", action: () => Promise<{ code: string; name: string }>) {
    setBusy(on);
    setError(null);
    try {
      const g = await action();
      if (!demo) rememberGang({ code: g.code, name: g.name });
      navigate(`/g/${g.code}`);
    } catch (e) {
      setError({ on, text: e instanceof ApiError ? e.message : t("error.generic") });
      setBusy(null);
    }
  }

  const joinable = isCode(code);
  const label = "flex flex-col gap-1.5 text-[13px] font-bold text-muted-foreground";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pt-12 pb-6">
      <div className="flex flex-col items-center gap-2.5 pb-2 text-center">
        <Logo className="size-[72px]" />
        <h1 className="text-[34px] leading-[38px] font-black">Pil</h1>
        <p className="max-w-[300px] text-base text-muted-foreground">{t("start.intro")}</p>
      </div>

      <Card className="flex flex-col gap-2.5 rounded-2xl">
        <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); if (joinable) void run("join", () => getGang(code)); }}>
          <h2 className="text-base font-extrabold">{t("start.join")}</h2>
          <Field label={t("start.code")} className={label}>
            <Input
              value={code}
              onChange={(e) => setCode(normalizeCode(e.target.value))}
              placeholder="KX7QP"
              maxLength={5}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="h-12 rounded-[14px] text-center text-[26px] font-black tracking-[0.4em] uppercase"
            />
          </Field>
          {error?.on === "join" && <ErrorText>{error.text}</ErrorText>}
          <BusyButton type="submit" busy={busy === "join"} disabled={!joinable} className="h-12 rounded-[14px] text-base font-bold">{t("start.joinButton")}</BusyButton>
        </form>
      </Card>

      <div className="flex items-center gap-2.5 text-[13px] text-muted-foreground" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />{t("start.or")}<span className="h-px flex-1 bg-border" />
      </div>

      <Card className="rounded-2xl">
        <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run("create", () => createGang(name.trim())); }}>
          <h2 className="text-base font-extrabold">{t("start.create")}</h2>
          <Field label={t("start.name")} className={label}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("start.namePlaceholder")} maxLength={60} className="h-12 rounded-[14px] text-base font-bold" />
          </Field>
          {error?.on === "create" && <ErrorText>{error.text}</ErrorText>}
          <BusyButton type="submit" variant="outline" busy={busy === "create"} disabled={!name.trim()} className="h-12 rounded-[14px] text-base font-bold">{t("start.createButton")}</BusyButton>
        </form>
      </Card>

      <p className="text-center text-[13px] text-muted-foreground">{t("start.noSignIn")}</p>
      {!demo && <DemoSignIn />}
    </main>
  );
}
