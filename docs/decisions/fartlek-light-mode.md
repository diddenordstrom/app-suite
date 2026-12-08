---
title: Fartlek without a watch: light mode, a start wizard with runner profiles, and manual logging
summary: Fartlek works without Garmin or intervals.icu; a three-step start wizard (profile, race, data source) replaces the first-login tour; runs can be logged by hand from the plan or the activity list; Garmin wins over a manual log on the same day
type: decision
status: accepted
updated: 2026-12-08
---

# Fartlek without a watch

Settled in a chat on 2026-12-08, when friends started asking to use Fartlek towards a spring half marathon. Several of them have no Garmin key, and a first-login tour that walks to Settings and waits for a key loses them. Not built yet; the order is below.

This reverses "Garmin is required" in [Mål till plan](fartlek-goal-to-plan.md). That rule held because a plan on self-reported km is guesswork, which is still true. Now a self-reported start is the honest beginning, and the plan gets better as runs come in, from a watch or by hand.

## Light mode

- Without a connection (Garmin or intervals.icu), Fartlek still plans, shows the plan and counts load from what is logged.
- Values that need a watch (Dagsform's HRV and sleep parts, threshold estimates, best efforts and their curve, the race prediction from them, durability) are **greyed out, not hidden**, under one line: "Fartlek fungerar bäst kopplad till en klocka. Utan den ser vi inte de värden som visar hur kroppen tar belastningen." with a link to Connections. Greyed out shows what a watch would add; hidden would make the app look smaller than it is.
- Load without a heart rate is sRPE × minutes, the same session-RPE the activity log already stores.

## The start wizard

Replaces the first-login tour. Three short steps in a dialog with no close button: the runner can't click it away by mistake, but every step has a default, so "Nästa" all the way works.

1. **Profil**: two choices on one screen.
   - **Level**: *Nybörjare*, *Medel* or *Van löpare*. Sets the starting volume (km a week, longest run) and the run days the engine starts from when there is no history. All editable later.
   - **Approach**: *Varsam* or *Vanlig*. Varsam builds in a 2:1 rhythm with smaller weekly steps; vanlig is today's 3:1. Race blocks are counted back from the race in 3:1 blocks today ([race blocks](fartlek-race-blocks.md)), so varsam needs `raceChunks` to count in 2:1 as well.
2. **Lopp**: distance and date (a half marathon as the suggestion). Leads into [Mål till plan](fartlek-goal-to-plan.md).
3. **Data**: Garmin key, intervals.icu key, or "Jag loggar själv". The only step that can be skipped. intervals.icu has been tried against a real account and works ([connections](fartlek-connectors.md)); it is the easiest way in for someone with a Garmin who doesn't want a personal API key.

Then the plan, straight away.

## Logging by hand

- **From the plan**: tapping a planned session offers *Registrera pass*. The form starts filled from the planned session (sport, planned time or distance) and asks for time, distance (pace is worked out; easier than typing a pace), average heart rate if known, sRPE and a note. The logged run is linked to the planned one, so it is ticked off.
- **From the activity list**: the same form under "Lägg till pass", without a planned session.
- A manual run is an activity like any other, with its own id prefix (`manual:`), so notes, races and the plan link work as for a synced one.

## Duplicates: Garmin wins

When a synced activity (Garmin, or intervals.icu carrying Garmin's id) lands on the same day as a manual one, the synced one stays and the manual one goes. What only the manual log had (sRPE, note, stomach) moves to the synced run, as a FIT upload's log follows it when it is renamed to Garmin's id.

## Order

1. Backups off the data disk (done: [deploy/backup.sh](../../deploy/backup.sh), nightly to a separate disk, 14 days).
2. Manual logging and light mode.
3. The start wizard with profiles.
4. Garmin's Connect Developer Program only if Fartlek becomes an open hosted instance or passes 20–30 users ([roadmap](fartlek-roadmap.md)). The FIT SDK from developer.garmin.com, which Fartlek already uses to read FIT files, needs no programme.

## Open

- "Same day" or "same day and same sport" for the duplicate rule. Doubles exist, so a plain same-day rule could drop a real second run when the watch only has one of the two. Leaning towards same day and same sport.
