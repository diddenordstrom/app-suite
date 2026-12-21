---
title: Fartlek's calculators are open to everyone, and the settings are a hub of sections
summary: A pace calculator at /tools/pace and a race fuel calculator at /tools/fuel that anyone can use without signing in, worked out in the browser (time ↔ pace, a negative split as even halves or a steadily quickening pace, splits); a signed-in runner gets the next race and its prediction filled in. the fuel calculator takes stations at exact km, can turn the gel-before-station move off and shows the plan as a timeline above the form. Settings became a hub of grouped rows, each opening one section, with Räknare under Verktyg; the portfolio's Fartlek page shows the calculator live
type: decision
status: accepted
updated: 2026-12-21
---

# Fartlek's calculators

Asked for on 2026-12-20: a simple calculator page, such as the pace a sub-3 marathon takes. Mocked on a design canvas first (phone: profile → Verktyg → Räknare → the pace calculator, signed out and signed in), then built.

## What was built

- **Where:** `/tools` lists the calculators, `/tools/pace` is the pace calculator ([`pages/Tools.tsx`](../../apps/fartlek/src/client/pages/Tools.tsx)). It is reached from Settings, group "Verktyg", row "Räknare". Prediction and training paces are listed as "Senare".
- **Open to everyone:** `/tools` and `/tools/*` render without signing in, in a small shell (the mark and "Logga in") instead of the sign-in card (`isPublic` in `App.tsx`). The server already serves the client for any path; only `/api` needs a session. A visitor's calculator makes no API calls.
- **The calculator:** a distance (5 km, 10 km, half, marathon, own), then either a goal time or a pace per km. It shows the other one large, km/h and min/mile beside it, and the sum written out ("3:00:00 ÷ 42,195 km = 4:16 per km"). Splits every km up to 10 km, every 5 km beyond.
- **Negative split:** 0–5 % in half-percent steps, the second half that much faster than the first. Two ways to run it, a toggle under the slider: **even halves** (a step at halfway) or **steadily faster** (the pace quickens linearly from start to finish). Both give the same half times for the same %, so the toggle only changes how the halves are run; the steady one shows its start and finish pace. The maths is in [`shared/pacecalc.ts`](../../apps/fartlek/src/shared/pacecalc.ts).
- **Signed in:** the next race with a goal time and no result (A before B before C, then the nearest) fills in the distance and the goal, with a line saying so and "Rensa". When the distance matches that race, "Mot din form i dag" shows the race's prediction and the gap in s/km, as a direction, not a verdict.
- **Portfolio:** the Fartlek page has a section "Räknare, öppna för alla" ([`Tools.tsx`](../../apps/portfolio/src/client/components/fartlek/Tools.tsx)) that lists the calculators as cards, each a link straight to it in the app, plus "Alla räknare" to `/tools`. *Changed 2026-12-20:* the first version showed the pace calculator live in a phone frame; a list of cards scales to more calculators and sends the visitor to the real one.

## Race fuel

Suggested by the user on 2026-12-20 and mocked on the same canvas before building. `/tools/fuel` ([`pages/ToolsFuel.tsx`](../../apps/fartlek/src/client/pages/ToolsFuel.tsx), maths in [`shared/fuelcalc.ts`](../../apps/fartlek/src/shared/fuelcalc.ts)), open to everyone like the pace calculator.

- **The need:** rate (g/h) × goal time. A visitor sets the rate (30–120 g/h, with the usual ranges as a hint). A signed-in runner starts from the rate the stomach has trained on: the highest logged session with symptoms up to 3, rounded down to 5 g/h, over the last 180 days (`trainedFuel` in `shared/activitylog.ts`, `GET /api/fuel/trained`). Going above it is allowed and says so in one quiet line, never red.
- **Before the start:** on by default, 20 g 15 minutes before, counted in the total. It covers the first minutes (grams ÷ rate), so the first intake in the race comes after that.
- **The course:** stations from a first km, then every N km, with grams each (a cup of sports drink is about 8–10 g), taken off what is carried.
- **What is carried:** gels (20 g, 30 g or another size), flasks (count × grams, a sip every N minutes, flask 1 first; says how many grams short when they hold too little) or a mix with no packet size (grams per intake).
- **Gels round up:** better a gel too many than one too few (the user's call). They spread evenly from the first intake to 15 minutes before the finish, then a gel within 10 minutes of a station moves to a minute before it, for water to take it with, unless that falls in the last 15 minutes.
- The schedule lists time, km on an even pace, what and grams, the stations included.

*Added 2026-12-21* (mocked on the design canvas first, the owner signed off):

- **Own km:** the course card has a choice "Var … km" / "Egna km". Own km is a list of chips (each removable), a field that takes several numbers at once ("4, 8,5, 13", comma as decimal mark), and "Börja från var N km", which fills the list from the every-N settings. Duplicates are dropped, the list is sorted, and values at 0 or below, or at the race distance or beyond, are ignored. `course` in `fuelPlan` is `{ firstKm, everyKm, g }` or `{ kms, g }`. The default stays every 5 km.
- **Gels before stations:** a switch at the bottom of the course card, on by default (today's behaviour). Off keeps the gels evenly spread (`snapToStations: false`).
- **Timeline:** a card under the page head that follows the page while scrolling ([`fueltimeline.tsx`](../../apps/fartlek/src/client/fueltimeline.tsx)): the race as a line, stations as cups on it, gels above with the clock time they are taken, the gel before the start left of it, the total grams, a legend and a sentence on why (which gel moved to which station, and what the stations cover). A gel moved to a station stands right above its cup. Flasks and mix are drawn as dots instead of numbered gels. It is the same plan as the schedule, drawn.
- **Goal time as a slider** on this page (the pace calculator keeps its fields): 5 min steps, with the pace beside the time; ranges 0:25–1:40 for 10 km, 0:55–3:30 for the half, 2:00–6:00 for the marathon and 2:30–8:00 for 50 km. A goal filled in from the runner's race can be restored with a text button, shown only when the value differs. The rate slider's button now reads "Återställ till ditt värde (60 g/h)", also only when it differs.

**Three questions:** it teaches (the sum is written out: rate × time, minus before the start and the course, what is carried, and where the trained rate comes from); ignoring it costs nothing (nothing saved, going over the trained rate is allowed); it works for a runner who never touches it (distance and goal time give a plan on the defaults).

**Three questions (own km, the snap toggle, the timeline and the sliders):** it teaches (the timeline shows where each gel lands and why, and own km make the course grams exact instead of a guess); ignoring it costs nothing (every 5 km and the gel move stay the defaults, nothing is saved, every added thing can be removed or switched off); it works for a runner who never touches it (distance and goal time give the same plan as before).

## Settings in sections

The settings page had become one long list of cards. It is now a hub: the profile (initial and name) and rows in four groups, each row with a line on what is inside, each opening its own page at `/settings/<section>`:

- **Träning:** training preferences, heart rate and pace (max HR, zones, threshold, critical speed), weight, equipment.
- **Kopplingar och notiser:** connections (Garmin, intervals.icu, calendar, Apple Health), notifications.
- **Verktyg:** Räknare.
- **App:** language and appearance, data, developer settings (admins).

Signing out stays at the bottom of the hub. Links that pointed at a card with a hash now point at its section (`/settings/equipment#equipment`); an old `/settings#…` link is redirected there. The onboarding tour's Garmin steps go to `/settings/connections`.

## Three questions

1. **It teaches:** yes. The sum behind the pace is written out, the negative split is told in seconds and s/km, and a filled-in number says where it came from.
2. **Ignoring it costs nothing:** yes. Nothing is saved and nothing in the plan changes; "Rensa" clears what was filled in.
3. **Works for a runner who never touches it:** yes. It is a separate page, and works without an account; signing in only fills in starting values.

## Open

- Real courses: own km can be typed in now; still open is filling the stations in from the race catalogue, with a line saying where the list comes from and "Rensa".
- Race prediction (one time to another distance) and training paces from a race time, the two "Senare" rows.
- Imperial units: the calculator is per km with min/mile shown beside it.
