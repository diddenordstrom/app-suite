import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { BusyButton, Card, DemoSignIn, ErrorText, Field, Input, Logo } from "../ui";
import { ApiError, getGang } from "../api";
import { CreateGangForm } from "../components/CreateGangForm";
import { SignOutButton } from "../components/SignOutButton";
import { loginHref } from "../session";
import { useSession } from "../SessionGate";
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
  const me = useSession();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const g = await getGang(code);
      if (!demo) rememberGang({ code: g.code, name: g.name });
      navigate(`/g/${g.code}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error.generic"));
      setBusy(false);
    }
  }

  const joinable = isCode(code);
  const label = "flex flex-col gap-1.5 text-[13px] font-bold text-muted-foreground";
  const textLink = "inline-flex min-h-11 items-center justify-center text-sm font-bold underline underline-offset-4";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pt-12 pb-6">
      <div className="flex flex-col items-center gap-2.5 pb-2 text-center">
        <Logo className="size-[72px]" />
        <h1 className="text-[34px] leading-[38px] font-black">Pil</h1>
        <p className="max-w-[300px] text-base text-muted-foreground">{t("start.intro")}</p>
      </div>

      <Card className="flex flex-col gap-2.5 rounded-2xl">
        <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); if (joinable) void join(); }}>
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
          {error && <ErrorText>{error}</ErrorText>}
          <BusyButton type="submit" busy={busy} disabled={!joinable} className="h-12 rounded-[14px] text-base font-bold">{t("start.joinButton")}</BusyButton>
        </form>
      </Card>

      {me.admin && (
        <>
          <div className="flex items-center gap-2.5 text-[13px] text-muted-foreground" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />{t("start.or")}<span className="h-px flex-1 bg-border" />
          </div>
          <Card className="rounded-2xl">
            <CreateGangForm onCreated={(g) => { if (!demo) rememberGang({ code: g.code, name: g.name }); navigate(`/g/${g.code}`); }} />
          </Card>
          <Link to="/admin" className={`${textLink} text-foreground`}>{t("start.manage")}</Link>
        </>
      )}

      <p className="text-center text-[13px] text-muted-foreground">{t("start.noSignIn")}</p>
      {!me.admin && me.user && (
        <div role="note" className="flex flex-col items-center gap-1 rounded-2xl border border-border px-4 py-3 text-center text-[13px] text-muted-foreground">
          <p>{t("start.notAdmin")}</p>
          <SignOutButton />
        </div>
      )}
      {!demo && <DemoSignIn />}
      {!me.user && <a href={loginHref("/admin")} className={`${textLink} text-muted-foreground`}>{t("start.adminSignIn")}</a>}
    </main>
  );
}
