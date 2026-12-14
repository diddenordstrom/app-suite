---
title: Fartlek without a watch: light mode, a start wizard with runner profiles, and manual logging
summary: Fartlek works without Garmin or intervals.icu; a three-step start wizard (profile, race, data source) replaces the first-login tour; runs can be logged by hand from the plan or the activity list; Garmin wins over a manual log on the same day
type: decision
status: accepted
updated: 2026-12-11
---

# Fartlek without a watch

Settled in a chat on 2026-12-08, when friends started asking to use Fartlek towards a spring half marathon. Several of them have no Garmin key, and a first-login tour that walks to Settings and waits for a key loses them. Not built yet; the order is below.

This reverses "Garmin is required" in [Mål till plan](fartlek-goal-to-plan.md). That rule held because a plan on self-reported km is guesswork, which is still true. Now a self-reported start is the honest beginning, and the plan gets better as runs come in, from a watch or by hand.

## Light mode

- Without a connection (Garmin or intervals.icu), Fartlek still plans, shows the plan and counts load from what is logged.
- Values that need a watch (Dagsform's HRV and sleep parts, threshold estimates, best efforts and their curve, the race prediction from them, durability) are **greyed out, not hidden**, under one line: "Fartlek fungerar bäst kopplad till en klocka. Utan den ser vi inte de värden som visar hur kroppen tar belastningen." with a link to Connections. Greyed out shows what a watch would add; hidden would make the app look smaller than it is.
- *Built 2026-12-08:* light mode is on when no source is connected and no activity came from a watch (`light` on `GET /api/garmin`), so the demo and a runner who only uploads FIT files are not greyed out. The note is on Home and Utveckling; greyed out there are threshold, VO2max, best efforts, HRV and resting heart rate ([lightmode.tsx](../../apps/fartlek/src/client/lightmode.tsx)), and Dagsform's list says "Kräver klocka" for HRV, resting heart rate, sleep and Body Battery.
- Load without pace against a threshold or a heart rate comes from the session RPE the activity log already stores: RPE sets the intensity (0.5 + 0.06 × RPE, so 3 ≈ easy, 8 ≈ threshold) in the same TSS formula as the rest, so it adds up with synced runs. Only without an RPE too does the duration fallback apply ([load.ts](../../apps/fartlek/src/shared/load.ts) `rpeIntensity`).

## The start wizard

*Built 2026-12-08* ([startwizard.tsx](../../apps/fartlek/src/client/startwizard.tsx), profiles in [profile.ts](../../apps/fartlek/src/shared/profile.ts)). A new account gets it instead of the first-login tour, and so does every demo visitor (decided 2026-12-08: the demo runs the same flow as a real account, so people trying the app see the real start; only the Garmin key is refused there, as everything leaving the database file is in a demo); finishing marks the tour seen, so accounts that already saw the tour never get it. Anyone can start it again under Settings → "Starta guiden igen", and there it can be closed. A welcome page without a question ("Några snabba frågor, sedan är du igång"), then one question per page (decided 2026-12-08), five or six of them: level ("Var står du nu?"), approach ("Ska vi ta det varsamt?": injury-prone, injured before or wants to build slower), race, **the week** (run days, long-run day, gym and other days, with the same day editor as Settings, filled from the level; the gym routine is not asked: the gym module suggests A, B or C on its own), **gym** (only when no gym day was picked on the week page: "Ska du gymma också?", with a day suggested that is neither a run day nor the day before the long run, Wednesday first, and "Nej, bara löpning"; added 2026-12-08 to nudge people towards strength training), data source. Only the approach is stored, never why it was chosen. A last page asks about the tour (the first-login tour is no longer started on its own for a new account): **Visa mig runt** saves and starts it at once, without its own welcome step, walking to the Garmin key if Garmin was chosen; **Jag hittar själv** ends in Plan with Skapa block open for "Jag loggar själv", else in Settings. The tour can still be replayed under Settings, the wizard too, in the demo as well. The race step needs a date or "Inget lopp än"; a race can be picked from the [race catalogue](fartlek-race-catalog.md). *Since 2026-12-11* finishing makes the first block straight away ([onboarding](fartlek-onboarding.md)), and "Jag loggar själv" ends on Home. *Since 2026-12-13* the data source is asked first, right after the welcome page, and a watch is connected in the wizard itself (see [onboarding](fartlek-onboarding.md#the-watch-first-2026-12-13)).

| Level | Runs now | Start km/week | Longest run | Run days |
|---|---|---|---|---|
| Nybörjare | 0–1 times a week, up to ~5 km | 8 | 4 km | 3 |
| Springer då och då | 2–3 times a week, ~15–20 km | 15 | 8 km | 3 |
| Springer mycket redan | 4+ times a week, 30–40 km | 30 | 14 km | 4 |

Each level says how often and how much the runner runs **now**, so someone at one 5 km run a week doesn't pick the top one. The start is at or a little under what they run: 5 km spread over three run days would be runs under 2 km, so beginners start at 8 (decided 2026-12-08, replacing 10 / 25 / 40).

The level only matters without history: the block engine starts from its km (`BlockSeed.startKm`, instead of `NEXT.startKm`) and its longest run. Once runs come in, history decides as before. Varsam makes race blocks 2:1 (`raceChunks(weeks, careful)`) and Skapa block's rhythm start at 2:1; its smaller weekly steps are not built (the 2:1 rhythm gives more lighter weeks).

Originally planned as three short steps in a dialog with no close button: the runner can't click it away by mistake, but every step has a default, so "Nästa" all the way works.

1. **Profil**: two choices on one screen.
   - **Level**: *Nybörjare*, *Medel* or *Van löpare*. Sets the starting volume (km a week, longest run) and the run days the engine starts from when there is no history. All editable later.
   - **Approach**: *Varsam* or *Vanlig*. Varsam builds in a 2:1 rhythm with smaller weekly steps; vanlig is today's 3:1. Race blocks are counted back from the race in 3:1 blocks today ([race blocks](fartlek-race-blocks.md)), so varsam needs `raceChunks` to count in 2:1 as well.
2. **Lopp**: distance and date (a half marathon as the suggestion). Leads into [Mål till plan](fartlek-goal-to-plan.md).
3. **Data**: Garmin key, intervals.icu key, or "Jag loggar själv". The only step that can be skipped. intervals.icu has been tried against a real account and works ([connections](fartlek-connectors.md)); it is the easiest way in for someone with a Garmin who doesn't want a personal API key.

Then the plan, straight away.

## Logging by hand

- **From the plan**: tapping a planned session offers *Registrera pass*. The form starts filled from the planned session (sport, planned time or distance) and asks for time, distance (pace is worked out; easier than typing a pace), average heart rate if known, sRPE and a note. The logged run is linked to the planned one, so it is ticked off.
- **From the activity list**: the same form under "Lägg till pass", without a planned session.
- A manual run is an activity like any other, with its own id prefix (`manual:`), so notes, races and the plan link work as for a synced one. Without a start time it is stored at 12:00. Only manual activities can be deleted; deleting one opens its planned session again.
- *Built 2026-12-08* (`POST /api/activities/manual`, [manuallog.tsx](../../apps/fartlek/src/client/manuallog.tsx)). In the plan the session dialog opens with *Registrera pass* at the top for a planned session up to today that has no activity yet.

## Duplicates: Garmin wins

When a synced or uploaded activity (Garmin, intervals.icu or a FIT file) lands on the same day **and sport** as a manual one, the synced one stays and the manual one goes. What only the manual log had (sRPE, note, stomach) and the plan link move to the synced run, as a FIT upload's log follows it when it is renamed to Garmin's id (`manualTwin` and `renameActivity` in [repo.ts](../../apps/fartlek/src/server/repo.ts)). With several manual runs that day the earliest is taken over, so a second run on a double day that the watch doesn't have stays.

## Order

1. Backups off the data disk (done: [deploy/backup.sh](../../deploy/backup.sh), nightly to a separate disk, 14 days).
2. Manual logging and light mode.
3. The start wizard with profiles.
4. Garmin's Connect Developer Program only if Fartlek becomes an open hosted instance or passes 20–30 users ([roadmap](fartlek-roadmap.md)). The FIT SDK from developer.garmin.com, which Fartlek already uses to read FIT files, needs no programme.

## Open

- Varsam's smaller weekly steps (a lower ramp), beyond the 2:1 rhythm.

**The approach is the runner's profile (2026-12-13).** A third level, "Mycket försiktig" (`veryCareful`), joined "careful" and "normal", and the careful levels now also tighten the planner's guards (weekly growth, the spike rule, the quality budget, the form floor). It can be changed in Settings too. See [training styles](fartlek-training-styles.md).
