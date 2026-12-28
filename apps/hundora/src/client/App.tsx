import { Navigate, Route, Routes } from "react-router-dom";
import { useMe } from "./me";
import { Waiting } from "./ui/kit";
import { Invitation } from "./pages/Invitation";
import { Welcome } from "./pages/Welcome";
import { Home } from "./pages/Home";
import { ClubPage, NewClub } from "./pages/Club";
import { MePage } from "./pages/Me";

export function App() {
  return (
    <Routes>
      <Route path="/in/:code" element={<Invitation />} />
      <Route path="*" element={<Inside />} />
    </Routes>
  );
}

function Inside() {
  const { data, error } = useMe();
  if (!data) return <Waiting error={error} />;
  if (!data.me) return <Welcome me={data} />;
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/klubb/:id" element={<ClubPage />} />
      <Route path="/ny-klubb" element={<NewClub />} />
      <Route path="/jag" element={<MePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
