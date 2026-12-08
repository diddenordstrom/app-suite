import { Navigate, Route, Routes } from "react-router-dom";
import { DemoGate } from "./demo";
import { Admin } from "./pages/Admin";
import { SessionGate } from "./SessionGate";
import { Gang } from "./pages/Gang";
import { Tips } from "./pages/Tips";
import { Match } from "./pages/Match";
import { NewMatch } from "./pages/NewMatch";
import { Statistik } from "./pages/Statistik";
import { Home, Start } from "./pages/Start";
import { Training } from "./pages/Training";
import { TrainingSessionPage } from "./pages/TrainingSession";

export function App() {
  return (
    <DemoGate>
    <SessionGate>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/start" element={<Start />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="/g/:code" element={<Gang />} />
      <Route path="/g/:code/ny" element={<NewMatch />} />
      <Route path="/g/:code/statistik/:playerId?" element={<Statistik />} />
      <Route path="/g/:code/bli-battre/:playerId?" element={<Tips />} />
      <Route path="/g/:code/match/:id" element={<Match />} />
      <Route path="/g/:code/traning" element={<Training />} />
      <Route path="/g/:code/traning/:id" element={<TrainingSessionPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </SessionGate>
    </DemoGate>
  );
}
