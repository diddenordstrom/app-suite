import { useState } from "react";
import { BusyButton, Card, ErrorText, IconButton, Input } from "../ui";
import { ApiError, addPlayer, updatePlayer, type Player } from "../api";
import { t } from "../i18n";
import { InlineEdit } from "./InlineEdit";
import { ArchiveIcon, ChevronIcon, PencilIcon, PlusIcon, RestoreIcon } from "./icons";

/** Players of a gang: add, rename, archive and restore. `onChange` gets the new list. */
export function PlayerList({ code, players, onChange }: { code: string; players: Player[]; onChange: (p: Player[]) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const active = players.filter((p) => !p.archived);
  const archived = players.filter((p) => p.archived);
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : t("error.generic"));
  const replace = (p: Player) => onChange(players.map((x) => (x.id === p.id ? p : x)));

  async function patch(p: Player, change: { name?: string; archived?: boolean }) {
    setError("");
    try {
      replace(await updatePlayer(code, p.id, change));
      setEditing(null);
    } catch (e) {
      fail(e);
    }
  }

  async function add() {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    setError("");
    try {
      onChange([...players, await addPlayer(code, name)]);
      setNewName("");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const row = (p: Player) => (
    <li key={p.id} className="flex min-h-12 items-center gap-1 border-t border-border py-1 first:border-t-0">
      {editing === p.id ? (
        <InlineEdit value={p.name} label={t("gang.renamePlayer", { name: p.name })} maxLength={30} onSave={(name) => void patch(p, { name })} onCancel={() => setEditing(null)} />
      ) : (
        <>
          <span className={`flex-1 truncate text-base font-extrabold ${p.archived ? "text-muted-foreground" : ""}`}>{p.name}</span>
          {!p.archived && <IconButton label={t("gang.renamePlayer", { name: p.name })} onClick={() => setEditing(p.id)}><PencilIcon /></IconButton>}
          <IconButton label={t(p.archived ? "gang.unarchive" : "gang.archive", { name: p.name })} onClick={() => void patch(p, { archived: !p.archived })}>
            {p.archived ? <RestoreIcon /> : <ArchiveIcon />}
          </IconButton>
        </>
      )}
    </li>
  );

  return (
    <Card className="rounded-2xl">
      <h2 className="mb-1 text-[15px] font-extrabold">{t("gang.players")}</h2>
      {active.length ? <ul>{active.map(row)}</ul> : <p className="py-2 text-sm text-muted-foreground">{t("gang.noPlayers")}</p>}

      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Input value={newName} maxLength={30} aria-label={t("gang.playerName")} placeholder={t("gang.playerName")} onChange={(e) => setNewName(e.target.value)} className="h-11 rounded-[14px] font-bold" />
        <BusyButton type="submit" variant="outline" busy={busy} disabled={!newName.trim()} className="h-11 shrink-0 rounded-[14px] px-3 font-bold" aria-label={t("gang.addPlayer")}>
          <PlusIcon />
          <span className="max-[360px]:hidden">{t("common.add")}</span>
        </BusyButton>
      </form>
      <div className="mt-2"><ErrorText>{error}</ErrorText></div>

      {archived.length > 0 && (
        <div className="mt-3 border-t border-border pt-1">
          <button type="button" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)} className="flex min-h-11 w-full items-center gap-1 text-sm font-bold text-muted-foreground">
            <ChevronIcon open={showArchived} />
            {t("gang.archived", { count: archived.length })}
          </button>
          {showArchived && <ul>{archived.map(row)}</ul>}
        </div>
      )}
    </Card>
  );
}
