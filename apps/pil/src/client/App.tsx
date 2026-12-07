import { t } from "./i18n";
import { Header } from "./components/Header";
import { SuiteLink } from "./ui";

export function App() {
  return (
    <div className="min-h-dvh pb-10">
      <Header />
      <main className="mx-auto max-w-[1180px] px-4 pt-10 sm:px-6">
        <p className="text-lg text-muted-foreground">{t("app.soon")}</p>
      </main>
      <footer className="mx-auto mt-8 flex max-w-[1180px] justify-center px-4 sm:px-6">
        <SuiteLink />
      </footer>
    </div>
  );
}
