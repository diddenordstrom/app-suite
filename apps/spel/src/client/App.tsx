import { useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { CODE } from "@/shared/api";
import { t } from "./i18n";
import { MainPhone } from "./pages/Main";
import { Join, Player } from "./pages/Player";
import { Code, Setup, Start } from "./pages/Start";
import { Tv } from "./pages/Tv";
import { seatIn } from "./store";
import { Fault, Foot, LinkButton, Screen, Title } from "./ui/kit";
import { useRoom } from "./useRoom";

/** /KUL7: what is there depends on who this phone is in that game. */
function Game({ code, tv }: { code: string; tv?: boolean }) {
  const [seat, setSeat] = useState(() => (tv ? null : seatIn(code)));
  const { room, error, busy, send } = useRoom(code, seat?.key ?? null);
  if (error === "gone" || !room) return (
    <Screen ground="sun" name={t("loading")}>
      <Title>{error ? t("start.premiar") : t("loading")}</Title>
      <Fault code={error} />
      {error === "gone" && <Foot><LinkButton to="/" fill="pink">{t("error.home")}</LinkButton></Foot>}
    </Screen>
  );
  if (tv) return <Tv room={room} />;
  if (room.me) return <Player room={room} me={room.me} error={error} busy={busy} send={send} />;
  if (room.host) return <MainPhone room={room} error={error} busy={busy} send={send} />;
  // Nobody yet, or somebody the main phone took away.
  return <Join code={code} joined={() => setSeat(seatIn(code))} />;
}
function ByCode({ tv }: { tv?: boolean }) {
  const code = (useParams().code ?? "").toUpperCase();
  return CODE.test(code) ? <Game key={code} code={code} tv={tv} /> : <Navigate to={tv ? "/tv" : "/"} replace />;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Start />} />
        <Route path="/premiar" element={<Setup />} />
        <Route path="/kod" element={<Code />} />
        <Route path="/tv" element={<Code tv />} />
        <Route path="/tv/:code" element={<ByCode tv />} />
        <Route path="/:code" element={<ByCode />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
