import { useState } from "react";

export type InputMode = "board" | "keys";
const KEY = "pil.input";

function read(): InputMode {
  try { return localStorage.getItem(KEY) === "keys" ? "keys" : "board"; } catch { return "board"; }
}

/** Board or key input; the board is the default and the last choice is remembered on this device. */
export function useInputMode(): [InputMode, (m: InputMode) => void] {
  const [mode, setMode] = useState<InputMode>(read);
  return [mode, (m) => {
    setMode(m);
    try { localStorage.setItem(KEY, m); } catch { /* blocked storage: not fatal */ }
  }];
}
