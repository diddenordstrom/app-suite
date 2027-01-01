import { useState } from "react";
import type { TomtePerson } from "@/shared/api";
import { t } from "./i18n";
import { share } from "./phone";

/** Sends one person their link. `sent` is the id of the one whose link was copied, where the phone has no share sheet. */
export function useSend() {
  const [sent, setSent] = useState<string | null>(null);
  async function send(p: TomtePerson) {
    const how = await share(t("list.message", { name: p.name }), `${location.origin}/l/${p.token}`);
    if (how === "copied") { setSent(p.id); setTimeout(() => setSent((s) => (s === p.id ? null : s)), 2500); }
    if (how === "failed") window.prompt(p.name, `${location.origin}/l/${p.token}`);
  }
  return { sent, send };
}
