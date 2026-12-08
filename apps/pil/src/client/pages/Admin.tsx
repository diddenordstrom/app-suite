import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BusyButton, Button, Card, Dialog, ErrorText, Input, Logo, Spinner } from "../ui";
import { adminChangeCode, adminDeleteGang, adminGangs, adminRenameGang, ApiError, type AdminGang } from "../api";
import { forgetGang, forgetGangData, migrateGangCode, readGangs, rememberGang } from "../gangs";
import { useDemo } from "../demo";
import { useSession } from "../SessionGate";
import { lastActiveText, loginHref } from "../session";
import { locale, t } from "../i18n";
import { ChangeCodeDialog } from "../components/ChangeCodeDialog";
import { CreateGangForm } from "../components/CreateGangForm";
import { SignOutButton } from "../components/SignOutButton";

const sortGangs = (list: AdminGang[]) => [...list].sort((a, b) => b.lastActive - a.lastActive || a.name.localeCompare(b.name));

/** Notice pages for the visitors who may not manage gangs. */
function Gate({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <Logo className="size-16" />
      <h1 className="text-2xl font-black">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      {children}
      <Link to="/start" className="text-sm font-bold text-muted-foreground underline underline-offset-4">{t("admin.back")}</Link>
    </main>
  );
}

export function Admin() {
  const me = useSession();
  const linkClass = "inline-flex h-12 items-center rounded-[14px] bg-primary px-6 text-base font-bold text-primary-foreground";
  if (!me.user) return <Gate title={t("admin.signInTitle")} text={t("admin.signInText")}><a href={loginHref("/admin")} className={linkClass}>{t("start.adminSignIn")}</a></Gate>;
  if (!me.admin) return <Gate title={t("admin.notAdminTitle")} text={t("admin.notAdminText")}><SignOutButton /></Gate>;
  return <AdminGangs />;
}

type Dialogs = { kind: "rename" | "code" | "delete"; gang: AdminGang } | null;

function AdminGangs() {
  const demo = useDemo();
  const [gangs, setGangs] = useState<AdminGang[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    adminGangs().then(
      (l) => { if (live) setGangs(sortGangs(l)); },
      (e) => { if (live) { setError(e instanceof ApiError ? e.message : t("error.generic")); setGangs([]); } },
    );
    return () => { live = false; };
  }, []);

  const replace = (id: string, patch: Partial<AdminGang>) => setGangs((cur) => cur && cur.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const close = () => setDialog(null);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-5 pb-8">
      <div className="flex items-center gap-3">
        <Logo className="size-11 shrink-0" />
        <h1 className="min-w-0 flex-1 text-[26px] leading-[30px] font-black">{t("admin.title")}</h1>
        <SignOutButton className="shrink-0 font-bold text-muted-foreground" />
      </div>

      <h2 className="text-[15px] font-extrabold">{t("admin.gangs")}</h2>
      {error && <ErrorText>{error}</ErrorText>}
      {!gangs ? (
        <div className="grid place-items-center py-8 text-muted-foreground"><Spinner className="size-6" /></div>
      ) : gangs.length === 0 ? (
        !error && <p className="text-sm text-muted-foreground">{t("admin.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {gangs.map((g) => (
            <li key={g.id}>
              <Card className="flex flex-col gap-3 rounded-2xl">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="min-w-0 break-words text-lg leading-6 font-black">{g.name}</h3>
                  <span className="shrink-0 text-lg font-black tracking-[0.25em] tabular-nums" aria-label={g.code.split("").join(" ")}>{g.code}</span>
                </div>
                <dl className="grid grid-cols-3 gap-2 text-sm">
                  <Stat label={t("admin.players")} value={String(g.players)} />
                  <Stat label={t("admin.matches")} value={String(g.matches)} />
                  <Stat label={t("admin.lastActive")} value={lastActiveText(g.lastActive, now, locale, { today: t("stats.today"), yesterday: t("stats.yesterday") })} />
                </dl>
                <div className="grid grid-cols-4 gap-1.5">
                  <Link to={`/g/${g.code}`} className="inline-flex h-10 items-center justify-center rounded-[14px] bg-primary px-1 text-sm font-bold text-primary-foreground">{t("admin.open")}</Link>
                  <Button variant="outline" onClick={() => setDialog({ kind: "rename", gang: g })} className="h-10 rounded-[14px] px-1 text-sm font-bold">{t("admin.rename")}</Button>
                  <Button variant="outline" onClick={() => setDialog({ kind: "code", gang: g })} className="h-10 rounded-[14px] px-1 text-sm font-bold">{t("admin.newCode")}</Button>
                  <Button variant="ghost" onClick={() => setDialog({ kind: "delete", gang: g })} className="h-10 rounded-[14px] px-1 text-sm font-bold text-danger">{t("admin.delete")}</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Card className="rounded-2xl">
        <CreateGangForm onCreated={async () => setGangs(sortGangs(await adminGangs()))} />
      </Card>

      <Link to="/start" className="text-center text-sm font-bold text-muted-foreground underline underline-offset-4">{t("admin.back")}</Link>

      {dialog?.kind === "rename" && (
        <RenameDialog gang={dialog.gang} onClose={close} onRenamed={(name) => {
          replace(dialog.gang.id, { name });
          if (!demo && readGangs().some((x) => x.code === dialog.gang.code)) rememberGang({ code: dialog.gang.code, name });
          close();
        }} />
      )}
      {dialog?.kind === "code" && (
        <ChangeCodeDialog open onClose={close} name={dialog.gang.name} change={() => adminChangeCode(dialog.gang.id)} onChanged={(code) => {
          migrateGangCode(dialog.gang.code, code);
          replace(dialog.gang.id, { code });
          close();
        }} />
      )}
      {dialog?.kind === "delete" && (
        <DeleteDialog gang={dialog.gang} onClose={close} onDeleted={() => {
          forgetGang(dialog.gang.code);
          forgetGangData(dialog.gang.code);
          setGangs((cur) => cur && cur.filter((x) => x.id !== dialog.gang.id));
          close();
        }} />
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-bold text-muted-foreground">{label}</dt>
      <dd className="truncate font-black tabular-nums">{value}</dd>
    </div>
  );
}

function RenameDialog({ gang, onClose, onRenamed }: { gang: AdminGang; onClose: () => void; onRenamed: (name: string) => void }) {
  const [name, setName] = useState(gang.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = name.trim();
  async function save() {
    if (!next || next === gang.name) return onClose();
    setBusy(true);
    setError(null);
    try {
      const res = await adminRenameGang(gang.id, next);
      onRenamed(res.name);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error.generic"));
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={t("admin.renameTitle", { name: gang.name })}>
      <form className="flex flex-col gap-3.5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Input autoFocus aria-label={t("gang.rename")} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-12 rounded-[14px] text-base font-bold" />
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("common.cancel")}</Button>
          <BusyButton type="submit" busy={busy} disabled={!next} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("common.save")}</BusyButton>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ gang, onClose, onDeleted }: { gang: AdminGang; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await adminDeleteGang(gang.id);
      onDeleted();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error.generic"));
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={t("admin.deleteTitle", { name: gang.name })}>
      <div className="flex flex-col gap-3.5">
        <p className="text-sm text-muted-foreground">{t("admin.deleteText")}</p>
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("common.cancel")}</Button>
          <BusyButton variant="danger" busy={busy} onClick={() => void remove()} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("admin.deleteConfirm")}</BusyButton>
        </div>
      </div>
    </Dialog>
  );
}
