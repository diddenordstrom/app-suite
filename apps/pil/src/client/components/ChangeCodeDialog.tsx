import { useState } from "react";
import { Button, Dialog } from "../ui";
import { ApiError } from "../api";
import { t } from "../i18n";

/** The one warning for replacing a gang's code (the old code stops working), used by the gang page's invite sheet and the admin page. */
export function ChangeCodeDialog({ open, onClose, change, onChanged, name }: {
  open: boolean;
  onClose: () => void;
  /** Asks the server for a new code. */
  change: () => Promise<{ code: string }>;
  onChanged: (newCode: string) => void;
  /** Shown above the warning when the dialog isn't about the gang you are looking at. */
  name?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setFailure(null);
    try {
      const res = await change();
      onChanged(res.code);
    } catch (e) {
      setFailure(e instanceof ApiError ? e.message : t("error.generic"));
    }
    setBusy(false);
  }

  return (
    <Dialog open={open} onClose={onClose} title={t("gang.changeCodeTitle")}>
      <div className="flex flex-col gap-3.5">
        {name && <p className="text-sm font-bold">{name}</p>}
        <p className="text-sm text-muted-foreground">{t("gang.changeCodeText")}</p>
        {failure && <p role="alert" className="text-sm font-bold text-danger">{failure}</p>}
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("common.cancel")}</Button>
          <Button onClick={() => void run()} disabled={busy} className="h-12 flex-1 rounded-[14px] text-base font-bold">{t("gang.changeCode")}</Button>
        </div>
      </div>
    </Dialog>
  );
}
