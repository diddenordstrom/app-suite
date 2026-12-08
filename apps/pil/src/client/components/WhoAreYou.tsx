import { useState } from "react";
import { BusyButton, Button, Dialog, ErrorText, Input } from "../ui";
import { ApiError, addPlayer, type Player } from "../api";
import { writeMe } from "../me";
import { t } from "../i18n";
import { PlusIcon } from "./icons";

/**
 * "Vem är du?": which of the gang's players this phone belongs to, or a new one. Remembered per gang. Closing
 * asks again next time; "Skip" remembers that this phone is nobody's (a shared scoring phone).
 */
export function WhoAreYou({ open, code, players, current, onClose, onPlayersChange }: {
  open: boolean; code: string; players: Player[]; current?: string | null;
  onClose: (me: string | null) => void; onPlayersChange?: (players: Player[]) => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = players.filter((p) => !p.archived);

  function pick(id: string) {
    writeMe(code, id);
    onClose(id);
  }

  async function create() {
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    setError(null);
    try {
      const p = await addPlayer(code, n);
      onPlayersChange?.([...players, p]);
      setName("");
      pick(p.id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error.generic"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={() => onClose(null)} title={t("me.title")}>
      <p className="mb-3 text-sm text-muted-foreground">{t("me.text")}</p>
      {shown.length > 0 && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          {shown.map((p) => (
            <button key={p.id} type="button" aria-pressed={current === p.id} onClick={() => pick(p.id)} className={`min-h-12 truncate rounded-[14px] border px-3 text-[15px] font-bold shadow-control focus-visible:outline-2 focus-visible:outline-ring ${current === p.id ? "border-signature bg-signature-soft text-signature-foreground" : "border-card-edge bg-card"}`}>{p.name}</button>
          ))}
        </div>
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <Input value={name} maxLength={30} aria-label={t("me.newPlayer")} placeholder={t("me.newPlayer")} onChange={(e) => setName(e.target.value)} className="h-11 rounded-[14px] font-bold" />
        <BusyButton type="submit" variant="outline" busy={busy} disabled={!name.trim()} className="h-11 shrink-0 rounded-[14px] px-3 font-bold"><PlusIcon />{t("me.create")}</BusyButton>
      </form>
      {error && <div className="mt-2"><ErrorText>{error}</ErrorText></div>}
      <Button variant="ghost" onClick={() => { writeMe(code, "skip"); onClose(null); }} className="mt-3 w-full font-bold text-muted-foreground">{t("me.skip")}</Button>
    </Dialog>
  );
}
