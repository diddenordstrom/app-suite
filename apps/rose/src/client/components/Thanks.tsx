import { useState, type FormEvent } from "react";
import { loadCoffee, useLoaded } from "../data";
import { lang, t } from "../i18n";
import { canHand, type MadeFile } from "../files";
import { Dialog } from "../ui";
import { CheckIcon } from "./icons";

type Answer = "email" | "limited" | "other";

function Newsletter() {
  const [email, setEmail] = useState(""), [state, setState] = useState<"idle" | "busy" | "done">("idle"), [error, setError] = useState<Answer | null>(null);
  const join = async (e: FormEvent) => {
    e.preventDefault();
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/newsletter/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, lang }) });
      if (res.ok) { setState("done"); return; }
      setError(res.status === 400 ? "email" : res.status === 429 ? "limited" : "other");
    } catch { setError("other"); }
    setState("idle");
  };
  if (state === "done") return <p role="status" className="flex items-center gap-2.5 font-semibold"><CheckIcon />{t("news.done")}</p>;
  return (
    <form noValidate onSubmit={(e) => void join(e)} className="flex flex-col gap-2">
      <h3 className="text-[1.06rem] font-bold">{t("news.join")}</h3>
      <label htmlFor="email" className="sr-only">{t("news.email")}</label>
      <div className="flex flex-wrap gap-2">
        <input id="email" type="email" inputMode="email" autoComplete="email" value={email} maxLength={254} placeholder={t("news.placeholder")} onChange={(e) => { setEmail(e.target.value); setError(null); }} aria-invalid={error === "email"} aria-describedby="email-about" className="h-12 min-w-0 flex-[1_1_11rem] rounded-[1.4rem_1.8rem_1.5rem_1.9rem] border-[1.5px] border-edge bg-card px-4 text-base outline-none placeholder:text-muted-foreground focus:border-ring focus:shadow-[0_0_0_1px_var(--ring)]" />
        <button type="submit" disabled={state === "busy"} className="rim min-h-12 px-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50">{t("news.button")}</button>
      </div>
      {error && <p role="alert" className="font-semibold text-trail">{t(`news.error.${error}`)}</p>}
      <p id="email-about" className="text-sm leading-snug text-muted-foreground">{t("news.terms")}</p>
    </form>
  );
}

/** After a download: the file is theirs already, so what is asked here can all be left. */
export function Thanks({ file, size, onClose }: { file: MadeFile; size: string; onClose: () => void }) {
  const coffee = useLoaded("config", loadCoffee), url = coffee.state === "ready" ? coffee.value : null, hand = canHand(file), many = (file.pictures?.length ?? 0) > 1;
  // Closing the sheet without picking anything is no error.
  const give = () => { navigator.share({ files: file.pictures! }).catch(() => undefined); };
  return (
    <Dialog open onClose={onClose} title={<span className="font-display text-[1.8rem] leading-tight font-medium tracking-tight">{t(!hand ? "thanks.title" : many ? "thanks.kit.title" : "thanks.phone.title")}</span>} className="rounded-t-[2rem] p-6 sm:max-w-md sm:rounded-[2rem]">
      <div className="flex flex-col gap-6">
        <div>
          <p>{file.pictures ? t(!many ? "thanks.phone.body" : hand ? "thanks.kit.body" : "thanks.kit.zip") : t("thanks.body", { size })}</p>
          {hand && <button type="button" onClick={give} className="dab my-3 inline-flex min-h-13 w-full items-center justify-center px-5 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t(many ? "thanks.kit.save" : "thanks.phone.save")}</button>}
          <a href={file.url} download={file.name} className="inline-flex min-h-11 items-center font-semibold text-signature underline underline-offset-3">{t(hand ? "thanks.phone.file" : "thanks.again")}</a>
        </div>
        {url && (
          <div className="flex flex-col gap-3.5 cut bg-muted p-5">
            <div><h3 className="text-[1.06rem] font-bold">{t("coffee.title")}</h3><p className="text-muted-foreground">{t("coffee.body")}</p></div>
            <a href={url} target="_blank" rel="noopener noreferrer" className="dab inline-flex min-h-13 items-center justify-center px-5 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("coffee.button")}</a>
          </div>
        )}
        <Newsletter />
      </div>
    </Dialog>
  );
}
