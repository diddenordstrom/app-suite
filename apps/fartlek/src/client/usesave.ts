import { useState } from "react";
import { api, useAction } from "./http";
import { useSettings } from "./prefs";
import type { Settings as SettingsT } from "@/shared/types";

/** Saves the settings, whole or only the keys given (PUT /settings keeps the rest), and keeps the app's copy in step; `saved` is true for two seconds after. */
export function useSave() {
  const { settings, setSettings } = useSettings();
  const [saved, setSaved] = useState(false);
  const a = useAction(async (next: Partial<SettingsT>) => {
    const s = await api<SettingsT>("/settings", { method: "PUT", body: next });
    setSettings(s);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  });
  return { settings, save: a.run, busy: a.busy, error: a.error, saved };
}
