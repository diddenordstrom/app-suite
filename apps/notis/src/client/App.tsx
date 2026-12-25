import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Spinner } from "./ui";
import { LockScreen } from "./components/LockScreen";
import { Notices } from "./components/Notices";
import { useLock } from "./lock";
import { Heap } from "./pages/Heap";
import { BuyPage, Lists, NewList } from "./pages/Lists";
import { TimePage } from "./pages/TimePage";
import { TellPage } from "./pages/TellPage";
import { NotePage } from "./pages/NotePage";
import { People } from "./pages/People";
import { PersonPage } from "./pages/Person";
import { TagPage } from "./pages/TagPage";
import { RulesPage } from "./pages/RulesPage";
import { Settings } from "./pages/Settings";
import { TrashPage } from "./pages/TrashPage";
import { SignIn } from "./pages/SignIn";
import { start, useStore } from "./store";

export function App() {
  const { user } = useStore();
  const { phase } = useLock();
  // Nothing is drawn before it has been opened once; after that what is under way stays, behind the lock.
  const [seen, setSeen] = useState(phase === "open");
  if (phase === "open" && !seen) setSeen(true);
  useEffect(() => { void start(); }, []);
  if (user === undefined) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  if (!user) return <SignIn />;
  if (!seen) return <LockScreen />;
  return (
    <>
      {phase !== "open" && <LockScreen />}
      <Routes>
        <Route path="/" element={<Heap />} />
        <Route path="/listor" element={<Lists />} />
        <Route path="/prata-om" element={<TellPage />} />
        <Route path="/listor/ny" element={<NewList />} />
        <Route path="/inkop" element={<BuyPage />} />
        <Route path="/tagg/:name" element={<TagPage />} />
        <Route path="/tid" element={<TimePage />} />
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
