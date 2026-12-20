---
title: Fartlek's calculators are open to everyone, and the settings are a hub of sections
summary: A pace calculator at /tools/pace that anyone can use without signing in, worked out in the browser (time ↔ pace, a negative split as even halves or a steadily quickening pace, splits); a signed-in runner gets the next race and its prediction filled in. Settings became a hub of grouped rows, each opening one section, with Räknare under Verktyg; the portfolio's Fartlek page shows the calculator live
type: decision
status: accepted
updated: 2026-12-20
---

# Fartlek's calculators

Asked for on 2026-12-20: a simple calculator page, such as the pace a sub-3 marathon takes. Mocked on a design canvas first (phone: profile → Verktyg → Räknare → the pace calculator, signed out and signed in), then built.

## What was built

- **Where:** `/tools` lists the calculators, `/tools/pace` is the pace calculator ([`pages/Tools.tsx`](../../apps/fartlek/src/client/pages/Tools.tsx)). It is reached from Settings, group "Verktyg", row "Räknare". Prediction and training paces are listed as "Senare".
- **Open to everyone:** `/tools` and `/tools/*` render without signing in, in a small shell (the mark and "Logga in") instead of the sign-in card (`isPublic` in `App.tsx`). The server already serves the client for any path; only `/api` needs a session. A visitor's calculator makes no API calls.
- **The calculator:** a distance (5 km, 10 km, half, marathon, own), then either a goal time or a pace per km. It shows the other one large, km/h and min/mile beside it, and the sum written out ("3:00:00 ÷ 42,195 km = 4:16 per km"). Splits every km up to 10 km, every 5 km beyond.
- **Negative split:** 0–5 % in half-percent steps, the second half that much faster than the first. Two ways to run it, a toggle under the slider: **even halves** (a step at halfway) or **steadily faster** (the pace quickens linearly from start to finish). Both give the same half times for the same %, so the toggle only changes how the halves are run; the steady one shows its start and finish pace. The maths is in [`shared/pacecalc.ts`](../../apps/fartlek/src/shared/pacecalc.ts).
- **Signed in:** the next race with a goal time and no result (A before B before C, then the nearest) fills in the distance and the goal, with a line saying so and "Rensa". When the distance matches that race, "Mot din form i dag" shows the race's prediction and the gap in s/km, as a direction, not a verdict.
- **Portfolio:** the Fartlek page has a section "Räknare, öppna för alla" with the calculator itself, live in a phone frame (`PaceCalculatorForm`, the calculator without sign-in or router), and a link to `/tools/pace` on the app.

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

- Race prediction (one time to another distance) and training paces from a race time, the two "Senare" rows.
- Imperial units: the calculator is per km with min/mile shown beside it.
