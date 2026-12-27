import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { t } from "../i18n";
import { Logo } from "../ui";

/** Where the link in every newsletter goes. It asks first, since mail programs open links on their own to check them. */
export function Leave() {
  const { token } = useParams(), [state, setState] = useState<"ask" | "busy" | "done" | "failed">("ask");
  const leave = async () => {
    setState("busy");
    const res = await fetch("/api/newsletter/leave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => null);
    setState(res?.ok ? "done" : "failed");
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 py-10">
      <Link to="/" className="inline-flex min-h-11 items-center gap-2 self-start font-display text-2xl font-medium"><Logo className="size-7" />Röse</Link>
      <h1 className="font-display text-[2.6rem] leading-none font-medium tracking-tight">{state === "done" ? t("leave.done") : t("leave.title")}</h1>
      {state !== "done" && <>
        <p className="text-lg">{t("leave.body")}</p>
        {state === "failed" && <p role="alert" className="font-semibold text-trail">{t("leave.failed")}</p>}
        <button type="button" disabled={state === "busy"} onClick={() => void leave()} className="min-h-14 rounded-full bg-primary px-6 text-lg font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50">{t("leave.button")}</button>
      </>}
    </main>
  );
}
