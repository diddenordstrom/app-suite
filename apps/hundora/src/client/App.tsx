import { Navigate, Route, Routes } from "react-router-dom";
import { useEffect } from "react";
import { api, refresh } from "./api";
import { useMe } from "./me";
import { Waiting } from "./ui/kit";
import { Invitation } from "./pages/Invitation";
import { Welcome } from "./pages/Welcome";
import { HomePage } from "./pages/Home";
import { TalkPage } from "./pages/Talk";
import { PickPage } from "./pages/Pick";
import { ClubPage, NewClub } from "./pages/Club";
import { MePage } from "./pages/Me";
import { KeepPage } from "./pages/Keep";
import { SearchPage } from "./pages/Search";
import { BookScreen } from "./pages/Book";
import { SlipScreen } from "./pages/Slip";
import { LogPage, QuickLog } from "./pages/Log";
import { Ritual } from "./pages/Ritual";
import { EditList, ListsPage, NewList } from "./pages/Lists";
import { ListScreen } from "./pages/List";
import { EditSeries, FindSeries, SeriesScreen } from "./pages/Series";
import { ListenPage } from "./pages/Listen";
import { GoodreadsPage } from "./pages/Goodreads";
import { AddPaper, CardPage, HandOver, PaperPage } from "./pages/Loans";
import { LibraryPage } from "./pages/Library";
import { PickedPage } from "./pages/Picked";
import { ChooseFour, EverybodyPage, PersonPage } from "./pages/People";
import { DiaryPage, LikedPage } from "./pages/Diary";
import { DrawPage } from "./pages/Draw";
import { DaysPage, StatisticsPage } from "./pages/Statistics";
import { DayGoalPage, ReadPage } from "./pages/Read";
import { ThinkPage } from "./pages/Think";
import { TimesPage } from "./pages/Times";
import { Earlier, GoalScreen, TheirShelf } from "./pages/Goal";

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
  // Opened, or looked at again: ask the reader's Audiobookshelf how far they have come since.
  const listens = data?.listens ?? false;
  useEffect(() => {
    if (!listens) return;
    let last = 0;
    const ask = () => { if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return; last = Date.now(); void api("POST", "/listening/sync").then(refresh, () => { /* it is asked again in a while */ }); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, [listens]);
  if (!data) return <Waiting error={error} />;
  if (!data.me) return <Welcome me={data} />;
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/klubb/:id" element={<ClubPage />} />
      <Route path="/klubb/:id/valj/:month" element={<PickPage />} />
      <Route path="/snacket" element={<TalkPage />} />
      <Route path="/ny-klubb" element={<NewClub />} />
      <Route path="/jag" element={<MePage />} />
      <Route path="/lasare/:id" element={<PersonPage />} />
      <Route path="/folk" element={<EverybodyPage />} />
      <Route path="/las" element={<ReadPage />} />
      <Route path="/bok/:id/tank" element={<ThinkPage />} />
      <Route path="/tid" element={<TimesPage />} />
      <Route path="/lasmal" element={<DayGoalPage listens={data.listens} />} />
      <Route path="/statistik" element={<StatisticsPage />} />
      <Route path="/statistik/tid" element={<DaysPage />} />
      <Route path="/dra" element={<DrawPage />} />
      <Route path="/dagbok" element={<DiaryPage />} />
      <Route path="/hjartan" element={<LikedPage />} />
      <Route path="/fyra" element={<ChooseFour />} />
      <Route path="/lyssna" element={<ListenPage />} />
      <Route path="/goodreads" element={<GoodreadsPage />} />
      <Route path="/spara" element={<KeepPage />} />
      <Route path="/sok" element={<SearchPage />} />
      <Route path="/bok/:id" element={<BookScreen />} />
      <Route path="/logga" element={<LogPage />} />
      <Route path="/bok/:id/logga" element={<QuickLog />} />
      <Route path="/bok/:id/klar" element={<Ritual />} />
      <Route path="/bok/:id/lapp" element={<SlipScreen />} />
      <Route path="/bibliotek" element={<LibraryPage />} />
      <Route path="/klubb/:id/bok/:month" element={<PickedPage />} />
      <Route path="/hos-mig" element={<PaperPage />} />
      <Route path="/hos-mig/ny" element={<AddPaper />} />
      <Route path="/lanekort/:id" element={<CardPage />} />
      <Route path="/lanekort/:id/lamna" element={<HandOver />} />
      <Route path="/listor" element={<ListsPage />} />
      <Route path="/listor/ny" element={<NewList />} />
      <Route path="/listor/:id" element={<ListScreen />} />
      <Route path="/listor/:id/andra" element={<EditList />} />
      <Route path="/mal" element={<GoalScreen />} />
      <Route path="/mal/tidigare" element={<Earlier />} />
      <Route path="/mal/:year" element={<GoalScreen />} />
      <Route path="/hylla/:reader/:year" element={<TheirShelf />} />
      <Route path="/serie/:id" element={<SeriesScreen />} />
      <Route path="/serie/:id/ratta" element={<EditSeries />} />
      <Route path="/bok/:id/serie" element={<FindSeries />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
