/** Reviews elsewhere, on the book's page: the list, and the form for putting one there. */
import { useState, type FormEvent } from "react";
import { Dialog } from "@homelab/ui";
import { OUTLET_MAX, QUOTE_MAX, URL_MAX, type BookPage, type Review } from "@/shared/api";
import { api, ApiError, refresh, useAction } from "../api";
import { decimal, t } from "../i18n";
import { PullBookmarks, Spoils } from "./closing";
import { Ask, Bookmarks, ErrorLine } from "./kit";

export function Reviews({ page: { book, reviews, mayReview } }: { page: BookPage }) {
  const [open, setOpen] = useState<Review | "new" | null>(null);
  const shut = () => setOpen(null);
  if (!mayReview) return null;
  return (
    <section className="flex flex-col px-5 pt-8">
      <h2 className="heading">{t("reviews.title")}</h2>
      <p className="mt-1 text-[0.9375rem]">{t(reviews.length ? "reviews.text" : "reviews.none")}</p>
      <ul>
        {reviews.map((r) => (
          <li key={r.id} className="border-b-2 border-foreground py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 break-words"><b>{r.outlet}</b>{r.critic && <span>, {r.critic}</span>}</div>
              {r.rating !== null && <span className="pt-1"><Bookmarks rating={r.rating} color="light-dark(var(--green), var(--mint))" /></span>}
            </div>
            {r.quoteHeld ? <p className="mt-0.5 text-muted-foreground">{t("reviews.held")}</p> : r.quote && <p className="mt-0.5 break-words italic">{r.quote}</p>}
            <div className="-mb-2 flex flex-wrap gap-x-5">
              <a href={r.url} target="_blank" rel="noopener noreferrer" className="quiet">{t("reviews.read")}<span className="sr-only">, {r.outlet}, {t("reviews.newTab")}</span></a>
              {r.mayEdit && <button type="button" className="quiet" onClick={() => setOpen(r)}>{t("common.edit")}<span className="sr-only">, {r.outlet}</span></button>}
            </div>
          </li>))}
      </ul>
      <button type="button" className="pill pill-line mt-4" onClick={() => setOpen("new")}>{t("reviews.add")}</button>
      <Dialog open={open !== null} onClose={shut} title={t(open === "new" ? "reviews.add" : "reviews.change")}>
        {open !== null && <Form bookId={book.id} review={open === "new" ? null : open} onDone={shut} />}
      </Dialog>
    </section>
  );
}

function Form({ bookId, review, onDone }: { bookId: number; review: Review | null; onDone: () => void }) {
  const [url, setUrl] = useState(review?.url ?? "");
  const [outlet, setOutlet] = useState(review?.outlet ?? "");
  const [critic, setCritic] = useState(review?.critic ?? "");
  const [quote, setQuote] = useState(review?.quote ?? "");
  const [spoils, setSpoils] = useState(review?.spoils ?? false);
  const [rating, setRating] = useState(review?.rating ?? 0);
  const { run, busy, error } = useAction();
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const body = { url, outlet, critic, quote, spoils: spoils && quote.trim() !== "", rating: rating || null };
      try { await (review ? api("PUT", `/reviews/${review.id}`, body) : api("POST", `/books/${bookId}/reviews`, body)); } catch (err) {
        throw err instanceof ApiError && err.status === 409 ? new Error(t("reviews.twice")) : err;
      }
      await refresh();
    }).then((ok) => { if (ok) onDone(); });
  };
  const label = "flex flex-col gap-1 font-bold";
  return (
    <form className="tone-page flex flex-col gap-3.5" onSubmit={save}>
      <label className={label}>{t("reviews.url")}<input className="box" type="url" required pattern="https?://.+" placeholder="https://" value={url} maxLength={URL_MAX} onChange={(e) => setUrl(e.target.value)} /></label>
      <label className={label}>{t("reviews.outlet")}<input className="box" required value={outlet} maxLength={OUTLET_MAX} onChange={(e) => setOutlet(e.target.value)} /></label>
      <label className={label}>{t("reviews.critic")}<input className="box" value={critic} maxLength={OUTLET_MAX} onChange={(e) => setCritic(e.target.value)} /></label>
      <div className="flex flex-col gap-2">
        <b>{t("reviews.rating")}</b>
        <p className="text-[0.9375rem]">{t("reviews.ratingText")}</p>
        <PullBookmarks rating={rating} onPick={setRating} height={64} idle="var(--empty)" />
        <div className="flex min-h-11 items-center justify-between gap-3"><b aria-live="polite">{rating ? t("rating.of", { n: decimal(rating / 2) }) : t("reviews.noRating")}</b>{rating > 0 && <button type="button" className="quiet" onClick={() => setRating(0)}>{t("reviews.clear")}</button>}</div>
      </div>
      {review?.quoteHeld ? <p>{t("reviews.heldKept")}</p> : <>
        <label className={label}>{t("reviews.quote")}<textarea className="box" rows={3} value={quote} maxLength={QUOTE_MAX} onChange={(e) => setQuote(e.target.value.replace(/\n/g, " "))} /></label>
        {quote.trim() && <Spoils on={spoils} onFlip={() => setSpoils(!spoils)} />}
      </>}
      <ErrorLine>{error}</ErrorLine>
      <button className="pill" disabled={busy || !url.trim() || !outlet.trim()}>{t("common.save")}</button>
      {review && <Ask label={t("reviews.remove")} title={t("reviews.remove")} text={t("reviews.removeText")} yes={t("reviews.remove")} onYes={async () => { await api("DELETE", `/reviews/${review.id}`); onDone(); await refresh(); }} />}
    </form>
  );
}
