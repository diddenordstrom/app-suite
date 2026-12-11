import type { Db } from "../db";
import { wrappedFor } from "../wrapped";
import { router } from "./util";

/** Fartlek Wrapped: the year in numbers (docs/decisions/fartlek-wrapped.md). `?year=` defaults to this year. */
export function wrappedRoutes(db: Db) {
  const r = router();
  r.get("/wrapped", (c) => c.json(wrappedFor(db, c.get("user").id, c.req.query("year"))));
  return r;
}
