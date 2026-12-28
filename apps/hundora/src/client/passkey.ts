import { browserSupportsWebAuthn, startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { api } from "./api";

export const canUsePasskeys = () => browserSupportsWebAuthn();
/** People know it as Face ID on an iPhone, and by many names elsewhere. */
export const hasFaceId = /iPhone|iPad/.test(navigator.userAgent);

/** False when it was called off. Already having one on this phone counts as saved. */
export async function savePasskey(): Promise<boolean> {
  const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>("POST", "/passkeys/options");
  try {
    await api("POST", "/passkeys", await startRegistration({ optionsJSON }));
    return true;
  } catch (e) {
    const { name } = e as Error;
    if (name === "InvalidStateError") return true;
    if (name === "NotAllowedError" || name === "AbortError") return false;
    throw e;
  }
}

export async function enterWithPasskey(): Promise<boolean> {
  const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>("POST", "/passkeys/sign-in/options");
  try {
    await api("POST", "/passkeys/sign-in", await startAuthentication({ optionsJSON }));
    return true;
  } catch (e) {
    const { name } = e as Error;
    if (name === "NotAllowedError" || name === "AbortError") return false;
    throw e;
  }
}
