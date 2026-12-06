import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./http";
import { Button, Card } from "./ui";
import { fmtDay } from "./bits";
import { t } from "./i18n";

interface UploadResult { status: "added" | "detail" | "exists"; id: string; date: string }
type Row = { file: string } & ({ ok: true; result: UploadResult } | { ok: false; error: string });

/** A name worth keeping from the file ("Morning_Run.fit"), or null for Garmin's numbered exports. */
export function nameFromFile(file: string): string | null {
  const stem = file.replace(/\.(fit|zip)$/i, "").replace(/_ACTIVITY$/i, "").replace(/[_]+/g, " ").trim();
  return stem && !/^\d+$/.test(stem) ? stem.slice(0, 200) : null;
}

/** FIT files in by hand, one request per file (docs/decisions/fartlek-connectors.md). */
export function FitUploadCard() {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);

  async function send(files: File[]) {
    const out: Row[] = [];
    setRows([]);
    for (const [i, f] of files.entries()) {
      setProgress({ n: i + 1, total: files.length });
      const q = new URLSearchParams({ file: f.name, name: nameFromFile(f.name) ?? t("upload.unnamed") });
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
    <Card id="addon-upload" className="space-y-3 scroll-mt-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{t("upload.title")}</h3>
          <p className="text-sm text-muted-foreground">{t("upload.what")}</p>
        </div>
        <Button variant="outline" className="h-8 shrink-0 text-xs" disabled={!!progress} onClick={() => input.current?.click()}>
          {progress ? `${t("upload.uploading", progress)}…` : t("upload.choose")}
        </Button>
        <input ref={input} type="file" accept=".fit,.zip,application/zip,application/octet-stream" multiple hidden
          onChange={(e) => { const fs = [...(e.target.files ?? [])]; if (fs.length) void send(fs); }} />
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">{t("upload.howTitle")}</summary>
        <p className="mt-1 text-muted-foreground">{t("upload.how")}</p>
      </details>
      {rows.length > 0 && (
        <ul className="space-y-1 text-sm" aria-live="polite">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-wrap gap-x-2">
              <span className="truncate font-medium">{r.file}</span>
              {r.ok ? (
                <span className="text-muted-foreground">
                  {fmtDay(r.result.date)} · {t(`upload.${r.result.status}`)} · <Link className="underline" to={`/activities/${encodeURIComponent(r.result.id)}`}>{t("upload.open")}</Link>
                </span>
              ) : <span className="text-danger">{t("upload.failed", { error: r.error })}</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
