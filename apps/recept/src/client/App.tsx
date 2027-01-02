import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { isNew } from "./components/Intro";
import { TimerBar } from "./components/Timers";
import { useAwake } from "./components/useAwake";
import { EditPage } from "./pages/EditPage";
import { GuestPage } from "./pages/GuestPage";
import { JoinPage } from "./pages/JoinPage";
import { ListPage } from "./pages/ListPage";
import { PickPage } from "./pages/PickPage";
import { PlannedPage, PlanningPage } from "./pages/PlanningPage";
import { RecipePage } from "./pages/RecipePage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShopPage } from "./pages/ShopPage";
import { SignInPage } from "./pages/SignInPage";
import { StaplesPage } from "./pages/StaplesPage";
import { TagsPage } from "./pages/TagsPage";
import { TiredPage, TonightPage } from "./pages/TonightPage";
import { WeekPage } from "./pages/WeekPage";
import { start, useStore } from "./store";
import { Toast } from "./toast";
import { Spinner } from "./ui";

export function App() {
  const { user, state } = useStore();
  const { pathname, key } = useLocation();
  // A new household opens in the cookbook, as there is nothing for tonight. The tab still goes to tonight.
  const first = key === "default";
  const how = useNavigationType();
  useAwake();
  useEffect(() => { void start(); }, []);
  // A page that is opened starts at its top; one that is gone back to is where the browser remembers it.
  useEffect(() => { if (how !== "POP") window.scrollTo(0, 0); }, [pathname, how]);
  if (user === null) return (
    <Routes>
      <Route path="/ga-med/:code" element={<GuestPage />} />
      <Route path="*" element={<SignInPage />} />
    </Routes>
  );
  if (!user || !state) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  return (
    <>
      <Routes>
        <Route path="/" element={first && isNew(state) ? <Navigate to="/recept" replace /> : <TonightPage state={state} />} />
        <Route path="/orkar-inte" element={<TiredPage state={state} />} />
        <Route path="/recept" element={<ListPage state={state} />} />
        <Route path="/recept/ny" element={<EditPage key="ny" state={state} />} />
        <Route path="/recept/:id" element={<RecipePage state={state} />} />
        <Route path="/recept/:id/andra" element={<EditPage state={state} />} />
        <Route path="/veckan" element={<WeekPage state={state} />} />
        <Route path="/veckan/handla" element={<Navigate to="/handla" replace />} />
        <Route path="/handla" element={<ShopPage state={state} />} />
        <Route path="/handla/basvaror" element={<StaplesPage state={state} />} />
        <Route path="/planera" element={<PlanningPage state={state} />} />
        <Route path="/planera/klart" element={<PlannedPage state={state} />} />
        <Route path="/planera/resten" element={<Navigate to="/veckan" replace />} />
        <Route path="/veckan/:day" element={<PickPage state={state} />} />
        <Route path="/installningar" element={<SettingsPage state={state} />} />
        <Route path="/installningar/taggar" element={<TagsPage state={state} />} />
        <Route path="/ga-med/:code" element={user.guest ? <GuestPage /> : <JoinPage state={state} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <TimerBar />
      <Toast />
    </>
  );
}
