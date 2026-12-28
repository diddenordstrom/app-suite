import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Start } from "./pages/Start";
import { Names, RulesStep, When } from "./pages/Setup";
import { List } from "./pages/List";
import { Join, Leave, LeavePick, Tell } from "./pages/Change";
import { SlipPage } from "./pages/SlipPage";
import { Helper, HomeScreen, Wishes } from "./pages/SlipForms";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Start />} />
        <Route path="/ny" element={<Names />} />
        <Route path="/ny/regler" element={<RulesStep />} />
        <Route path="/ny/datum" element={<When />} />
        <Route path="/t/:token" element={<List />} />
        <Route path="/t/:token/lagg-till" element={<Join />} />
        <Route path="/t/:token/ta-bort" element={<LeavePick />} />
        <Route path="/t/:token/ta-bort/:id" element={<Leave />} />
        <Route path="/t/:token/klart" element={<Tell />} />
        <Route path="/l/:token" element={<SlipPage />} />
        <Route path="/l/:token/onskningar" element={<Wishes />} />
        <Route path="/l/:token/vem-kopte" element={<Helper />} />
        <Route path="/l/:token/hemskarmen" element={<HomeScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
