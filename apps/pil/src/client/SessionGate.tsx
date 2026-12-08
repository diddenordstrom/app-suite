import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Spinner } from "./ui";
import { getMe, type Me } from "./api";
import { ANONYMOUS, parseMe } from "./session";

const SessionContext = createContext<Me>(ANONYMOUS);
/** Who is signed in (read once at app start): `admin` may create and manage gangs; playing needs no account. */
export const useSession = () => useContext(SessionContext);

export function SessionGate({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { getMe().then((v) => setMe(parseMe(v)), () => setMe(ANONYMOUS)); }, []);
  if (!me) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  return <SessionContext.Provider value={me}>{children}</SessionContext.Provider>;
}
