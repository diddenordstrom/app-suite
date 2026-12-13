import type { Db } from "../db";
import * as shoes from "../shoes";
import { getSettings } from "../repo";
import { todayIn } from "../../shared/dates";
import { BadRequest, body, date, num, optNum, optStr, router } from "./util";

/** The runner's own shoes, under Inställningar → Utrustning (docs/decisions/fartlek-manual-shoes.md). */
export function shoeRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  function input(b: Record<string, unknown>): shoes.ShoeInput {
    const name = optStr(b.name, "name", 60);
    if (!name) throw new BadRequest("name is required");
    return {
      name, model: optStr(b.model, "model", 60),
      km: Math.round(num(b.km ?? 0, "km", 0, 100000) * 10) / 10,
      limitKm: optNum(b.limitKm, "limitKm", 1, 100000),
      retired: b.retired === true, isDefault: b.isDefault === true,
    };
  }

  const today = (c: { get: (k: "user") => { id: number } }) => todayIn(getSettings(db, uid(c)).timezone);

  r.get("/shoes", (c) => c.json(shoes.listShoes(db, uid(c))));

  /** A suggestion for a new pair's km from the day it was first used: the runs Fartlek has since then. */
  r.get("/shoes/estimate", (c) => {
    const from = date(c.req.query("from"), "from");
    const now = today(c);
    if (from > now) throw new BadRequest("from can't be in the future");
    return c.json(shoes.estimateKm(db, uid(c), from, now));
  });

  r.post("/shoes", async (c) => {
    const v = input(await body(c));
    if (shoes.listShoes(db, uid(c)).length >= shoes.MAX_SHOES) throw new BadRequest(`at most ${shoes.MAX_SHOES} pairs`);
    return c.json({ id: shoes.createShoe(db, uid(c), v, today(c)) }, 201);
  });

  r.put("/shoes/:id", async (c) => {
    if (!shoes.updateShoe(db, uid(c), c.req.param("id"), input(await body(c)))) return c.json({ error: "not found" }, 404);
    return c.json({ ok: true });
  });

  r.delete("/shoes/:id", (c) => {
    if (!shoes.deleteShoe(db, uid(c), c.req.param("id"))) return c.json({ error: "not found" }, 404);
    return c.json({ ok: true });
  });

  return r;
}
