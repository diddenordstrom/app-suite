import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MAX_TEXT } from "@/shared/api";
import { findTags, parseTag, uniqueTags } from "@/shared/tags";
import { CloseIcon, MicIcon } from "../components/icons";
import { IconLink, inkButton, Page, proseField, TagList, Title } from "../components/Page";
import { t } from "../i18n";
import { knownTags } from "../ops";
import { act, useStore } from "../store";

const DRAFT = "notis:draft";
const readDraft = () => { try { return localStorage.getItem(DRAFT) ?? ""; } catch { return ""; } };
const saveDraft = (s: string) => { try { if (s) localStorage.setItem(DRAFT, s); else localStorage.removeItem(DRAFT); } catch { /* storage blocked */ } };

export function Write() {
  const navigate = useNavigate();
  const { notes } = useStore();
  const [params] = useSearchParams();
  const tag = parseTag(params.get("tagg") ?? "");
  const query = tag ? `?tagg=${encodeURIComponent(tag)}` : "";
  // What was half written survives the phone closing the app.
  const [text, setText] = useState(readDraft);
  const tags = uniqueTags([...(tag ? [tag] : []), ...findTags(text, knownTags(notes))]);
  const save = () => {
    saveDraft("");
    void act({ kind: "text", id: crypto.randomUUID(), text: text.trim(), tags: tag ? [tag] : [], createdAt: Date.now() });
    navigate(`/${query}`, { replace: true });
  };
  return (
    <Page className="h-dvh">
      <div className="flex justify-between">
        <IconLink to={`/${query}`} replace label={t("common.close")}><CloseIcon /></IconLink>
        <IconLink to={`/prata${query}`} replace label={t("write.talk")}><MicIcon className="size-[22px]" /></IconLink>
      </div>
      <Title className="mt-3">{t("write.title")}</Title>
      {/* The size sits on the label: the suite sets fields on phones to 16px or what they inherit, whichever is larger. */}
      <label className="rule-double mt-4 flex min-h-24 flex-1 pt-4 font-display text-2xl leading-8">
        <span className="sr-only">{t("write.label")}</span>
        <textarea autoFocus value={text} maxLength={MAX_TEXT} placeholder={t("write.placeholder")} onChange={(e) => { setText(e.target.value); saveDraft(e.target.value); }}
          className={`${proseField} resize-none`} />
      </label>
      <div className="border-t border-border py-3">
        <p className="text-sm text-muted-foreground">{t("write.landsOn")}</p>
        <p className="mt-0.5 min-h-6 text-base whitespace-pre-wrap" aria-live="polite">{tags.length ? <TagList tags={tags} /> : <span className="text-muted-foreground">{t("write.noTags")}</span>}</p>
      </div>
      <button type="button" className={inkButton} disabled={!text.trim()} onClick={save}>{t("write.save")}</button>
    </Page>
  );
}
