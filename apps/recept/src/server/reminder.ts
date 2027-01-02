import { type AuthEnv, dailyDue, parseTime, type Push } from "@homelab/server-kit";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { toThaw } from "../shared/keeping";
import { toPlanFor } from "../shared/trips";
import { addDays } from "../shared/week";
import type { Db } from "./db";
import { reminders } from "./db/schema";
import { bad } from "./http";
import type { Kitchen } from "./kitchen";

export const FIRST_TIME = "19:00";

/** The evening before a meal from the freezer: what to take out. Nothing on other evenings, nor when somebody has done it. */
export function createReminder(db: Db, kitchen: Kitchen, push: Push, timeZone: string, now: () => Date) {
  const of = (userId: number) => db.select().from(reminders).where(eq(reminders.userId, userId)).get();
  const save = (userId: number, v: { time?: string; sentOn?: string }) => { db.insert(reminders).values({ userId, time: FIRST_TIME, ...v }).onConflictDoUpdate({ target: reminders.userId, set: v }).run(); };

  async function tick(): Promise<void> {
    for (const userId of push.subscribedUsers()) {
      const r = of(userId), { due, date } = dailyDue(now(), timeZone, r?.time ?? FIRST_TIME, r?.sentOn ?? null);
      if (!due) continue;
      // Asked once an evening: a dish put in later gives no late notification.
      save(userId, { sentOn: date });
      const hid = kitchen.householdOf(userId), recipes = kitchen.list(hid), { frozen, shopping } = kitchen.prefsOf(hid), meals = kitchen.mealsOf(hid);
      const shop = toPlanFor(shopping, meals, kitchen.notesOf(hid), date);
      if (shop) await push.sendTo(userId, (lang) => lang === "en"
        ? { title: "Time to plan the next menu", body: "There is a suggestion to look at. You shop the day after tomorrow.", url: "/planera", tag: `plan-${shop}` }
        : { title: "Dags att planera nästa matsedel", body: "Det finns ett förslag att titta på. I övermorgon brukar ni handla.", url: "/planera", tag: `plan-${shop}` });
      for (const m of meals.filter((x) => x.date === addDays(date, 1) && !x.thawed)) {
        const dish = recipes.find((x) => x.id === m.recipeId), things = toThaw(m, dish, frozen);
        if (!dish || !things.length) continue;
        await push.sendTo(userId, (lang) => lang === "en"
          ? { title: `Take out ${things.join(" and ")}`, body: `For tomorrow: ${dish.title}`, tag: `thaw-${m.id}` }
          : { title: `Ta fram ${things.join(" och ")}`, body: `Till i morgon: ${dish.title}`, tag: `thaw-${m.id}` });
      }
    }
  }

  function routes() {
    const r = new Hono<AuthEnv>();
    r.get("/reminder", (c) => c.json({ time: of(c.get("user").id)?.time ?? FIRST_TIME }));
    r.put("/reminder", async (c) => {
      const time = parseTime(((await c.req.json().catch(() => null)) as { time?: unknown } | null)?.time);
      if (!time) throw bad("time must be HH:MM");
      save(c.get("user").id, { time });
      return c.json({ time });
    });
    return r;
  }
  return { tick, routes };
}
