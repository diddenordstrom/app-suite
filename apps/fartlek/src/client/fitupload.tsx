import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./http";
import { Button } from "./ui";
import { ConnectionRow, FileIcon } from "./connectionrow";
import { fmtDay } from "./bits";
import { t, tn } from "./i18n";
import { useSettings } from "./prefs";

interface UploadResult { status: "added" | "detail" | "exists"; id: string; date: string; /** A triathlon's file: how many legs beside this one. */ more?: number }
type Row = { file: string } & ({ ok: true; result: UploadResult } | { ok: false; error: string });

/** A name worth keeping from the file ("Morning_Run.fit"), or null for Garmin's numbered exports. */
export function nameFromFile(file: string): string | null {
  const stem = file.replace(/\.(fit|zip)$/i, "").replace(/_ACTIVITY$/i, "").replace(/[_]+/g, " ").trim();
  return stem && !/^\d+$/.test(stem) ? stem.slice(0, 200) : null;
}

/** FIT files in by hand, one request per file (docs/decisions/fartlek-connectors.md). */
export function FitUploadRow() {
  const { settings } = useSettings();
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);

  async function send(files: File[]) {
    const out: Row[] = [];
    setRows([]);
    for (const [i, f] of files.entries()) {
      setProgress({ n: i + 1, total: files.length });
      const q = new URLSearchParams({ file: f.name, name: nameFromFile(f.name) ?? t(settings.sports.length ? "tri.activities.upload.unnamed" : "upload.unnamed") });
      try {
        out.push({ file: f.name, ok: true, result: await api<UploadResult>(`/activities/upload?${q}`, { file: f }) });
      } catch (e) {
        out.push({ file: f.name, ok: false, error: (e as Error).message });
      }
      setRows([...out]);
    }
    setProgress(null);
    if (input.current) input.current.value = "";
  }

  return (
    <ConnectionRow
      id="addon-upload" icon={<FileIcon />} title={t("upload.title")} summary={t("upload.what")}
      action={<>
        <Button variant="outline" className="h-9 text-xs" disabled={!!progress} onClick={() => input.current?.click()}>
          {progress ? `${t("upload.uploading", progress)}…` : t("upload.choose")}
        </Button>
        <input ref={input} type="file" accept=".fit,.zip,application/zip,application/octet-stream" multiple hidden
          onChange={(e) => { const fs = [...(e.target.files ?? [])]; if (fs.length) void send(fs); }} />
      </>}
      open={open} onToggle={() => setOpen((o) => !o)}
      notice={rows.length > 0 && (
        <ul className="space-y-1 text-sm" aria-live="polite">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-wrap gap-x-2">
              <span className="truncate font-medium">{r.file}</span>
              {r.ok ? (
                <span className="text-muted-foreground">
                  {fmtDay(r.result.date)} · {t(`upload.${r.result.status}`)}{r.result.more ? ` ${tn("tri.activities.upload.more", r.result.more)}` : ""} · <Link className="underline" to={`/activities/${encodeURIComponent(r.result.id)}`}>{t("upload.open")}</Link>
                </span>
              ) : <span className="text-danger">{t("upload.failed", { error: r.error })}</span>}
            </li>
          ))}
        </ul>
      )}
    >
      <p className="text-sm text-muted-foreground">{t("upload.how")}</p>
    </ConnectionRow>
  );
}
