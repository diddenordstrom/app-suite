/** The player last viewed in a gang, shared by Statistik and "Bli bättre". */
const key = (code: string) => `pil.statPlayer.${code}`;
export const readLastPlayer = (code: string): string | null => { try { return localStorage.getItem(key(code)); } catch { return null; } };
export const writeLastPlayer = (code: string, id: string): void => { try { localStorage.setItem(key(code), id); } catch { /* not fatal */ } };
