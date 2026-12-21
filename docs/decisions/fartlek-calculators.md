---
title: Fartlek's calculators are open to everyone, and the settings are a hub of sections
summary: A pace calculator at /tools/pace and a race fuel calculator at /tools/fuel that anyone can use without signing in, worked out in the browser (time ↔ pace, a negative split as even halves or a steadily quickening pace, splits); a signed-in runner gets the next race and its prediction filled in. the fuel calculator takes stations at exact km, can turn the gel-before-station move off and shows the plan as a timeline above the form. Settings became a hub of grouped rows, each opening one section, with Räknare under Verktyg; the fuel page has a second tab, a homemade mix with salt from weight and race-day temperature and the sugars for what the runner carries; a third calculator at /tools/race takes one race time to the other distances (Riegel) and to training paces (the pace for the hour Riegel allows, then the app's pace zones); the portfolio's Fartlek page lists the calculators as cards
type: decision
status: accepted
updated: 2026-12-21
---

# Fartlek's calculators

Asked for on 2026-12-20: a simple calculator page, such as the pace a sub-3 marathon takes. Mocked on a design canvas first (phone: profile → Verktyg → Räknare → the pace calculator, signed out and signed in), then built.

## What was built

- **Where:** `/tools` lists the calculators, `/tools/pace` is the pace calculator ([`pages/Tools.tsx`](../../apps/fartlek/src/client/pages/Tools.tsx)). It is reached from Settings, group "Verktyg", row "Räknare".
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
- **Timeline:** a card under the page head that follows the page while scrolling ([`fueltimeline.tsx`](../../apps/fartlek/src/client/fueltimeline.tsx)): the race as a line, stations as cups on it, gels above with the clock time they are taken, the gel before the start left of it, the total grams, a legend and a sentence on why (which gel moved to which station, and what the stations cover). A gel moved to a station stands right above its cup. Flasks and mix are drawn as dots instead of numbered gels. It is the same plan as the schedule, drawn. *Changed 2026-12-21:* pinned in full it took too much of a phone screen, so once the page is scrolled down the legend and the sentence fold away and only the head line and the drawing stay pinned; scrolling up a little keeps it folded, and it unfolds only back at the top. Tapping the folded card scrolls smoothly to the top, which unfolds it (one rule, instead of a card that unfolds over the form).
- **Goal time as a slider** on this page (the pace calculator keeps its fields): 5 min steps, with the pace beside the time; ranges 0:25–1:40 for 10 km, 0:55–3:30 for the half, 2:00–6:00 for the marathon and 2:30–8:00 for 50 km. A goal filled in from the runner's race can be restored with a text button, shown only when the value differs. The rate slider's button now reads "Återställ till ditt värde (60 g/h)", also only when it differs.

**Three questions:** it teaches (the sum is written out: rate × time, minus before the start and the course, what is carried, and where the trained rate comes from); ignoring it costs nothing (nothing saved, going over the trained rate is allowed); it works for a runner who never touches it (distance and goal time give a plan on the defaults).

**Three questions (own km, the snap toggle, the timeline and the sliders):** it teaches (the timeline shows where each gel lands and why, and own km make the course grams exact instead of a guess); ignoring it costs nothing (every 5 km and the gel move stay the defaults, nothing is saved, every added thing can be removed or switched off); it works for a runner who never touches it (distance and goal time give the same plan as before).

## From a race

Added 2026-12-21 (mocked on the design canvas first, the owner signed off). `/tools/race` ([`pages/ToolsRace.tsx`](../../apps/fartlek/src/client/pages/ToolsRace.tsx), maths in [`shared/fromrace.ts`](../../apps/fartlek/src/shared/fromrace.ts)), open to everyone. It replaced the two "Senare" rows on `/tools` with one row, and has a card on the portfolio's Fartlek page.

- **Your race:** a distance (5 km, 10 km, half, marathon), the time big with round − and + buttons and a range slider; tapping the time opens exact entry (`44:37`, `1:39:20`), so exact seconds are always possible. Ranges, from just under the world record to slow: 5 km 12:00–45:00, 10 km 25:00–1:40:00, half 55:00–3:30:00, marathon 2:00:00–6:30:00. Slider step 15 s (5 and 10 km) or 60 s (half, marathon); − and + step 1 s or 5 s. Defaults 22:00, 45:00, 1:40:00, 3:30:00.
- **Other distances:** Riegel, T₂ = T₁ × (D₂ / D₁)^1.06 (`riegel` and `RIEGEL_EXPONENT` in [`shared/bestefforts.ts`](../../apps/fartlek/src/shared/bestefforts.ts)), the sum written out with the runner's numbers. A quiet line says a marathon from a shorter race is often too fast without the long runs.
- **Training paces:** the threshold is the pace for the distance the runner could cover in an hour by the same formula: d₆₀ = D × (3600 / T)^(1 / 1.06), pace = 3600 / d₆₀ (10 km in 45:00 gives 13.1 km and 4:34 /km). The five zones are `paceZonesFromThreshold` (78, 88, 95 and 102 % of that speed), with the app's existing zone names and colours, and a line on what each is for.
- **Signed in:** the latest race with a result on a standard distance fills in the form (a line says so, and "Återställ till ditt lopp" shows only when changed); a column "Appen" shows the app's own prediction per distance (`GET /api/predictions/standard`, the same models as the race predictions, "–" with none); a line says the app's zones come from the runner's training and that this changes nothing. A visitor makes no API calls.
- **Changes nothing:** no settings, zones or predictions are saved or touched.

**Three questions (from a race):** (1) it teaches: the Riegel formula is written with the runner's numbers, the threshold is explained as one hour's pace and the zones as shares of it; (2) ignoring it costs nothing: nothing is saved, the app's zones and predictions are untouched, "Återställ" brings the race back; (3) it works for a runner who never touches it: open to all, signed in only fills in the latest race and adds the app column.

## Homemade mix

Added 2026-12-21 (mocked on the design canvas first, the owner signed off). A second tab on `/tools/fuel`, "Plan" | "Egen blandning" (`?tab=mix` links to it), that turns the plan into a recipe: sugars, salt and water for what the runner carries. Maths in [`shared/fuelmix.ts`](../../apps/fartlek/src/shared/fuelmix.ts), the tab in [`fuelmix.tsx`](../../apps/fartlek/src/client/fuelmix.tsx). The form state stays above both tabs, so the mix reads the plan's distance, goal time, rate, carried grams, intake times and station count; the mix's own choices also survive a tab switch. Nothing is saved.

- **Sweat** (a rule of thumb for running, not a measurement): litres per hour = weight × ml/kg/h by air temperature: under 10 °C 10, under 15 °C 12, under 20 °C 13, under 25 °C 16, otherwise 19.
- **Sodium in sweat**, the runner's own call: Utan 0, Lite 500, Normalt 900, Mycket 1400 mg/l. Sweat sodium varies roughly four times between people, so the page says it is a start and points to white streaks on a cap as the sign to pick Mycket.
- **The chain**, written out on the page: loss per hour = sweat × concentration (to 10 mg); replace about half, to the nearest 50 mg/h; × race hours = total; minus the stations (when the course is on: stations × 50 mg, a cup of sports drink; 0 with Utan); the rest goes in the mix, never below 0. Salt = sodium ÷ 393 (salt is 39.3 % sodium), one decimal, shown as ¼, ⅓, ½, ¾ … tsk at about 6 g.
- **Sugars** for the grams carried in the plan: "Malto + fruktos" at glucose : fructose = 1 : r with r from 0.5 to 1.0 in steps of 0.1 and **0.8 as the default (the owner's choice)**; maltodextrin = round(C ÷ (1 + r)), fructose = the rest. "Strösocker" is C grams of table sugar, already 1 : 1. Two sources for why two sugars and why about 0.8: [Rowlands et al. 2015, review in Sports Medicine](https://pubmed.ncbi.nlm.nih.gov/26373645/) and [O'Brien and Rowlands 2011](https://pubmed.ncbi.nlm.nih.gov/21071509/); 2:1 is the older classic ratio and stays the end of the slider. Both are linked from the page. A text button returns to 1 : 0,8 when the slider has moved.
- **Kitchen measures:** maltodextrin about 7 g per msk, fructose 12 g, table sugar 13 g, to the nearest half spoon. Water: a gel takes 1 ml per gram of carbohydrate, a drink a 5 dl bottle. The last step uses the plan's real intake times (half the flask at 0:16 and the rest at 2:35, as gel 1 and 2). A plan that carries 0 g shows no recipe and says why.
- **Defaults with no data:** 70 kg and 15 °C.
- **Weight:** a signed-in runner's latest weigh-in ([body weight](fartlek-body-weight.md)), with a line saying so; editable, with a text button back to it. A visitor gets 70 kg and a line saying so.
- **Temperature from the weather** (signed in only; a visitor makes no API calls and types it): the runner's next race with a goal is matched to the race catalogue by distance (within 300 m) and name (`matchCatalog` in [`shared/racecatalog.ts`](../../apps/fartlek/src/shared/racecatalog.ts)); races have no location of their own. Every catalogue race now has the city centre as `lat`/`lon` with two decimals. `GET /api/fuel/weather?raceId=` ([`server/weather.ts`](../../apps/fartlek/src/server/weather.ts)) answers only when the runner has [weather](fartlek-weather.md) turned on (else `{ weather: null, reason: "off" }`; no match, a race in the past or a failed lookup also give `null` with a reason, and the page then asks for a typed temperature). A race at most 14 days away gets the Open-Meteo forecast for the race day; a later one the archive for the same date a year earlier ("lastYear"; 29 February becomes the 28th). The mean temperature and dew point over the local hours 10–13 (`timezone=auto`) come back with the city and date. Nothing goes in the database, only a small in-memory cache per place and day (6 h). The page says where the number came from ("Stockholm Marathon förra året, kl 10–13: 16 °C. Prognosen tar över när loppet är högst 14 dagar bort.", "Prognos för loppdagen, kl 10–13: 18 °C.") and "Din egen temperatur." once typed, with a button back.
- **Privacy:** only the catalogue city's coordinates are ever sent to Open-Meteo, never the runner's position and never anything from their runs.

**Three questions (homemade mix):** (1) it teaches: the whole chain, weight × sweat → sodium → half replaced → minus the stations, is written out line by line, and the page says why two sugars and links the research; (2) ignoring it costs nothing: it is its own tab, nothing is saved, "Utan" turns the salt off, and weight and temperature can be overridden and reset; (3) it works for a runner who never touches it: 70 kg and 15 °C are the defaults and the amounts come from the plan.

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
- The sweat-rate table and the 50 mg per cup are rules of thumb; check them against sources (e.g. Baker 2017, Sports Medicine, on sweat sodium) before trusting the numbers further.
- Imperial units: the calculator is per km with min/mile shown beside it.
