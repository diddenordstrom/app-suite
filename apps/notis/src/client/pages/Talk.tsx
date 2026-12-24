import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MAX_SECONDS } from "@/shared/api";
import { parseTag } from "@/shared/tags";
import { CloseIcon, PenIcon } from "../components/icons";
import { IconAction, inkButton, Page, TagList, textButton, Title } from "../components/Page";
import { clock } from "../format";
import { t } from "../i18n";
import { BARS, useRecorder } from "../recorder";
import { act } from "../store";

export function Talk() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tag = parseTag(params.get("tagg") ?? "");
  const query = tag ? `?tagg=${encodeURIComponent(tag)}` : "";
  /** Where to go once the sound is saved; null when the page was left another way (a swipe back). */
  const next = useRef<string | null>(null);
  useEffect(() => { next.current = `/${query}`; return () => { next.current = null; }; }, [query]);
  const { state, seconds, levels, finish, discard } = useRecorder((r) => {
    if (r) void act({ kind: "voice", id: crypto.randomUUID(), tags: tag ? [tag] : [], createdAt: Date.now() - Math.round(r.seconds * 1000), mime: r.mime, data: r.data });
    if (next.current) navigate(next.current, { replace: true });
  });
  const leave = (to: string) => {
    if (state !== "recording") return navigate(to, { replace: true });
    next.current = to;
    discard();
  };
  const problem = state === "denied" ? t("talk.denied") : state === "unsupported" ? t("talk.unsupported") : null;

  return (
    <Page>
      <div><IconAction label={t("talk.cancel")} onClick={() => leave(`/${query}`)}><CloseIcon /></IconAction></div>
      <Title className="mt-8 text-5xl">{t("talk.title")}</Title>
      {tag
        ? <p className="mt-4 text-base text-muted-foreground">{t("talk.landsOn")} <TagList tags={[tag]} /></p>
        : <p className="mt-4 font-display text-xl leading-7 text-muted-foreground text-pretty">{t("talk.lead")}</p>}

      {problem ? <p role="alert" className="rule-double mt-12 pt-6 font-display text-xl leading-7">{problem}</p> : (
        <div className="my-auto py-8">
          <div className="rule-double border-b border-b-foreground py-9">
            <div aria-hidden="true" className="wave flex h-24 items-center justify-between">
              {Array.from({ length: BARS }, (_, i) => <span key={i} style={{ height: i < levels.length ? `${Math.max(4, levels[i] * 96)}px` : "3px", opacity: i < levels.length ? 1 : 0.25 }} />)}
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span role="timer" className="font-display text-5xl font-medium lining-nums tabular-nums">{clock(seconds)}</span>
            <span className="text-base text-muted-foreground">{state === "starting" ? t("talk.starting") : t("talk.max", { time: clock(MAX_SECONDS) })}</span>
          </div>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-3">
        {!problem && <button type="button" className={inkButton} disabled={state !== "recording"} onClick={finish}><span aria-hidden="true" className="size-3 bg-primary-foreground" />{t("talk.done")}</button>}
        <button type="button" className={`${textButton} justify-center`} onClick={() => leave(`/skriv${query}`)}><PenIcon />{t("talk.instead")}</button>
        {!problem && <p className="text-sm text-muted-foreground">{t("talk.offline")}</p>}
      </div>
    </Page>
  );
}
