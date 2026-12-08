import { Navigate, Route, Routes } from "react-router-dom";
import { Gang } from "./pages/Gang";
import { NewMatch } from "./pages/NewMatch";
import { Home, Start } from "./pages/Start";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/start" element={<Start />} />
      <Route path="/g/:code" element={<Gang />} />
      <Route path="/g/:code/ny" element={<NewMatch />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
