import { Navigate, Route, Routes } from "react-router-dom";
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
import { GoodreadsPage } from "./pages/Goodreads";
import { ChooseFour, EverybodyPage, PersonPage } from "./pages/People";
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
      <Route path="/fyra" element={<ChooseFour />} />
      <Route path="/goodreads" element={<GoodreadsPage />} />
      <Route path="/spara" element={<KeepPage />} />
      <Route path="/sok" element={<SearchPage />} />
      <Route path="/bok/:id" element={<BookScreen />} />
      <Route path="/logga" element={<LogPage />} />
      <Route path="/bok/:id/logga" element={<QuickLog />} />
      <Route path="/bok/:id/klar" element={<Ritual />} />
      <Route path="/bok/:id/lapp" element={<SlipScreen />} />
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
