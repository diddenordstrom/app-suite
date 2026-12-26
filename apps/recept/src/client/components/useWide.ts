import { useSyncExternalStore } from "react";

/** A phone on its side, a tablet lying down or a computer: room for two columns. */
const wide = window.matchMedia("(min-width: 40rem) and (orientation: landscape)");
const listen = (then: () => void) => { wide.addEventListener("change", then); return () => wide.removeEventListener("change", then); };
export const useWide = () => useSyncExternalStore(listen, () => wide.matches);
