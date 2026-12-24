import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Spinner } from "./ui";
import { Notices } from "./components/Notices";
import { Heap } from "./pages/Heap";
import { NotePage } from "./pages/Note";
import { Settings } from "./pages/Settings";
import { SignIn } from "./pages/SignIn";
import { Talk } from "./pages/Talk";
import { Write } from "./pages/Write";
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
        <Route path="/prata" element={<Talk />} />
        <Route path="/skriv" element={<Write />} />
        <Route path="/lapp/:id" element={<NotePage />} />
        <Route path="/installningar" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Notices />
    </>
  );
}
