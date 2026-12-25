import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Spinner } from "./ui";
import { Notices } from "./components/Notices";
import { Heap } from "./pages/Heap";
import { Lists, NewList } from "./pages/Lists";
import { TellPage } from "./pages/TellPage";
import { NotePage } from "./pages/NotePage";
import { People } from "./pages/People";
import { PersonPage } from "./pages/Person";
import { ProjectPage } from "./pages/ProjectPage";
import { RulesPage } from "./pages/RulesPage";
import { Settings } from "./pages/Settings";
import { TrashPage } from "./pages/TrashPage";
import { SignIn } from "./pages/SignIn";
import { start, useStore } from "./store";

export function App() {
  const { user } = useStore();
  useEffect(() => { void start(); }, []);
  if (user === undefined) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  if (!user) return <SignIn />;
  return (
    <>
      <Routes>
        <Route path="/" element={<Heap />} />
        <Route path="/listor" element={<Lists />} />
        <Route path="/prata-om" element={<TellPage />} />
        <Route path="/listor/ny" element={<NewList />} />
        <Route path="/projekt/:name" element={<ProjectPage />} />
        <Route path="/folk" element={<People />} />
        <Route path="/folk/:name" element={<PersonPage />} />
        <Route path="/lapp/:id" element={<NotePage />} />
        <Route path="/regler" element={<RulesPage />} />
        <Route path="/papperskorg" element={<TrashPage />} />
        <Route path="/installningar" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Notices />
    </>
  );
}
