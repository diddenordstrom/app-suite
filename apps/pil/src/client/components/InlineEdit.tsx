import { useState } from "react";
import { Input } from "../ui";
import { t } from "../i18n";

/** Text that turns into an input on `editing`; Enter or blur saves, Escape cancels. */
export function InlineEdit({ value, label, maxLength, onSave, onCancel }: {
  value: string;
  label: string;
  maxLength: number;
  onSave: (v: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(value);
  const save = () => {
    const v = text.trim();
    if (!v || v === value) onCancel();
    else onSave(v);
  };
  return (
    <form className="min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Input
        autoFocus
        aria-label={label}
        value={text}
        maxLength={maxLength}
        enterKeyHint="done"
        placeholder={t("start.name")}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }}
        className="h-11 rounded-[14px] font-bold"
      />
    </form>
  );
}
