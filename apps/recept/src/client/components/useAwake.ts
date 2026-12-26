import { useEffect } from "react";

/** Keeps the screen lit while the app is open: it lies on a worktop, and the hands are wet. */
export function useAwake() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let left = false;
    // The phone lets go of it whenever the app is put away, so it is asked for again on the way back. Some phones
    // only give it after a tap, and none when the battery is low.
    const ask = () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      navigator.wakeLock.request("screen").then((l) => { if (left) void l.release(); else lock = l; }, () => { /* goes dark as usual */ });
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    document.addEventListener("click", ask);
    return () => { left = true; document.removeEventListener("visibilitychange", ask); document.removeEventListener("click", ask); void lock?.release(); };
  }, []);
}
