import crypto from "node:crypto";

/** No 0/O, 1/I or L, so a code read aloud or off a screen is hard to get wrong. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 5;

export function randomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return code;
}

export const normalizeCode = (raw: string) => raw.trim().toUpperCase();

export const isCode = (code: string) => code.length === CODE_LENGTH && [...code].every((ch) => CODE_ALPHABET.includes(ch));
