/** What is remembered on this phone. Storage can be full or blocked; then it is simply not remembered. */
export function load<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; } catch { return null; }
}
export function save(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not remembered */ }
}
export function drop(key: string): void {
  try { localStorage.removeItem(key); } catch { /* nothing to drop */ }
}
