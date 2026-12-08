/** Same alphabet as the server (no 0/O, 1/I or L): ambiguous characters are dropped while typing. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 5;

export function normalizeCode(raw: string): string {
  return [...raw.toUpperCase()].filter((ch) => CODE_ALPHABET.includes(ch)).join("").slice(0, CODE_LENGTH);
}

export const isCode = (code: string) => code.length === CODE_LENGTH && normalizeCode(code) === code;
