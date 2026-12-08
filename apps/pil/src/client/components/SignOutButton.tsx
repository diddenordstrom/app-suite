import { Button } from "../ui";
import { signOutOnServer } from "../api";
import { endDemo, useDemo } from "../demo";
import { t } from "../i18n";

/** Signs out and returns to the start page; in the demo that is ending the demo (it deletes the visitor's throwaway data). */
export function SignOutButton({ className }: { className?: string }) {
  const demo = useDemo();
  async function signOut() {
    if (demo) return endDemo();
    try { await signOutOnServer(); } catch { /* the session expires on its own */ }
    location.href = "/start";
  }
  return <Button variant="ghost" onClick={() => void signOut()} className={className ?? "font-bold"}>{t("auth.signOut")}</Button>;
}
