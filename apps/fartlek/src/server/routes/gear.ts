import type { Db } from "../db";
import * as gear from "../gear";
import { getSettings } from "../repo";
import { todayIn } from "../../shared/dates";
import { GEAR_KINDS, GEAR_SPORTS, GEAR_UNITS } from "../../shared/gear";
import { BadRequest, body, date, num, oneOf, optNum, optStr, router } from "./util";

/** The runner's equipment, under Inställningar → Utrustning (docs/decisions/fartlek-equipment.md). */
export function gearRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  function input(b: Record<string, unknown>): gear.GearInput {
    const name = optStr(b.name, "name", 60);
    if (!name) throw new BadRequest("name is required");
    const sports = Array.isArray(b.defaultFor) ? b.defaultFor : [];
    return {
      name, model: optStr(b.model, "model", 60),
      amount: Math.round(num(b.amount ?? 0, "amount", 0, 200000) * 10) / 10,
      limit: optNum(b.limit, "limit", 0.1, 200000),
      retired: b.retired === true, defaultFor: GEAR_SPORTS.filter((s) => sports.includes(s)), hostId: optStr(b.hostId, "hostId", 80),
    };
  }

  const today = (c: { get: (k: "user") => { id: number } }) => todayIn(getSettings(db, uid(c)).timezone);
  const room = (userId: number) => { if (gear.listGear(db, userId).length >= gear.MAX_GEAR) throw new BadRequest(`at most ${gear.MAX_GEAR} things`); };

  r.get("/gear", (c) => c.json(gear.listGear(db, uid(c))));

  /** A suggestion for a new thing's amount from the day it was first used: the sessions Fartlek has since then. */
  r.get("/gear/estimate", (c) => {
    const kind = oneOf(c.req.query("kind"), ["shoes", "goggles", "bike"] as const, "kind");
    const from = date(c.req.query("from"), "from"), now = today(c);
    if (from > now) throw new BadRequest("from can't be in the future");
    return c.json(gear.estimateGear(db, uid(c), kind, from, now));
  });

  r.post("/gear", async (c) => {
    const b = await body(c), v = input(b), kind = oneOf(b.kind, GEAR_KINDS, "kind");
    const unit = kind === "other" ? oneOf(b.unit, GEAR_UNITS, "unit") : "km";
    room(uid(c));
    const id = gear.createGear(db, uid(c), kind, unit, v, today(c));
    if (!id) throw new BadRequest("unknown bike");
    return c.json({ id }, 201);
  });

  r.put("/gear/:id", async (c) => {
    const res = gear.updateGear(db, uid(c), c.req.param("id"), input(await body(c)));
    if (res === "missing") return c.json({ error: "not found" }, 404);
    if (res === "host") throw new BadRequest("unknown bike");
    return c.json({ ok: true });
  });

  /** A new part in the old one's place, from 0. */
  r.post("/gear/:id/replace", (c) => {
    room(uid(c));
    const id = gear.replacePart(db, uid(c), c.req.param("id"), today(c));
    return id ? c.json({ id }, 201) : c.json({ error: "not found" }, 404);
  });

  r.delete("/gear/:id", (c) => {
    if (!gear.deleteGear(db, uid(c), c.req.param("id"))) return c.json({ error: "not found" }, 404);
    return c.json({ ok: true });
  });

  return r;
}
