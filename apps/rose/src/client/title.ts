import { useEffect } from "react";

/** What the tab is called, and what a bookmark or a shared link is named after. */
export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} – Röse`; return () => { document.title = "Röse"; }; }, [title]);
}
