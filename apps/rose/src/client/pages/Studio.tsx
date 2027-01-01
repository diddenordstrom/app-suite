import { useCallback, useMemo } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { bordersOf, placeOf, routePoints, type Place } from "@/shared/places";
import { Workshop } from "../components/Workshop";
import { loadGrid, useLoaded } from "../data";
import { factsOf, underOf } from "../format";
import { t } from "../i18n";
import type { Ground } from "../studio";

export function StudioPage() {
  const place = placeOf(useParams().place);
  // A new place is a new page, so nothing of the one before stays.
  return place ? <Studio key={place.id} place={place} /> : <Navigate to="/" replace />;
}

/** A print of one of the places on the wall. */
function Studio({ place }: { place: Place }) {
  const [query] = useSearchParams(), led = query.get("led");
  // What is chosen here comes along to a print of several.
  const along = new URLSearchParams({ berg: `${place.id}${led ? `.${led}` : ""}` });
  for (const k of ["farg", "motiv", "vag", "vagfarg", "toppar", "namn", "storlek", "lage", "format"]) { const v = query.get(k); if (v) along.set(k, v); }
  const near = useLoaded(`${place.id}-near`, () => loadGrid(place.id, "near"));
  const ground = useMemo<Ground | null>(() => near.state === "ready" ? {
    id: place.id, name: place.name, under: "", view: place.view, grid: near.value, borders: bordersOf(place.id), standard: place.standard, peaks: place.peaks,
    tracks: place.routes.map((r) => ({ slug: r.slug, title: t(`route.${r.id}`), facts: factsOf(r), note: t(`route.${r.id}.note`), under: underOf(r), lines: [routePoints(r.id)] })),
  } : null, [near, place]);
  const land = useCallback(() => loadGrid(place.id, "far"), [place]);
  return <Workshop ground={ground} name={place.name} sami={place.sami} keep={place.id} failed={near.state === "failed"} onAgain={near.again} land={land}
    more={<Link to={`/flera?${along}`} className="inline-flex min-h-11 items-center self-start rounded-xl px-1 font-semibold underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-ring">{t("several.link")}</Link>} />;
}
