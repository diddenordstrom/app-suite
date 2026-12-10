---
title: Fartlek weather add-on
summary: Weather during each outdoor run from Open-Meteo, sampled every 10 minutes from start to finish; an opt-in add-on in Connections; what leaves the server and what is stored
type: decision
status: accepted
updated: 2026-12-10
---

# Fartlek weather add-on

## Why

Heat, humidity and wind explain why a run felt heavy or why heart rate drifted. Picked as the next connection after the calendar feed (see [fartlek-calendar-feed](fartlek-calendar-feed.md)). The weather is stored and shown; its first use in the analysis is the heat card on Utveckling ([fartlek-heat](fartlek-heat.md)). A heat allowance on pace or heart rate and threshold and critical-speed readings on hot days are later steps.

## How

- **An add-on** like the calendar and intervals.icu: a row "Väder" in Settings → Connections, under "Hämta pass och återhämtning" ([weatheraddon.tsx](../../apps/fartlek/src/client/weatheraddon.tsx)). **Off until turned on**, as consent is the legal basis (see [fartlek-privacy](fartlek-privacy.md)), and the privacy text says what goes to Open-Meteo.
- **Where and when** come from the kept FIT file ([fit.ts](../../apps/fartlek/src/server/providers/fit.ts) `fitPlace`): the session's start position (else the first record with one), its start and elapsed time. The stream holds no GPS, and Fartlek doesn't store a position. Treadmill runs, runs without GPS and manual entries get none.
- **Source: [Open-Meteo](https://open-meteo.com/)**, free, no key, model weather on a 1–11 km grid ([weather.ts](../../apps/fartlek/src/server/weather.ts)). Runs that ended within 80 days use the forecast API (it keeps 92 past days at full resolution); older ones the archive (ERA5 and others, coarser, about five days behind). The position is rounded to two decimals (about 1 km) for the request and not stored.
- **Samples, not one value.** Open-Meteo gives hourly values; Fartlek interpolates them to a sample every 10 minutes from start to finish, the finish always included ([shared/weather.ts](../../apps/fartlek/src/shared/weather.ts)): temperature, dew point, humidity, feels-like, wind, gusts, direction (interpolated the short way round) and cloud. Precipitation is each hour's amount times the share of that hour the run covers. The summary keeps the mean, the start and end temperature, the strongest gust and the wind's speed-weighted mean direction. Samples are stored as JSON with the summary in columns (`activity_weather`), so later analysis can query them.
- **The position along the route is not followed**: the start point is used for the whole run. Weather varies little within a run's distance on the models' grid; following the route would need GPS in the stream.
- **When:** after each sync, in the background, the 20 newest runs without weather, one request at a time; older runs follow on later syncs. "Hämta nu" in the row runs a batch and waits for it. An upload looks up straight away. A failed lookup is tried again after 6 hours, at most three times. Status per run: ok, none or error.
- **Shown** as a card on the run's page (temperature, start → end when it changed 2 °C or more, feels-like, dew point and humidity, wind with direction and gusts, rain and cloud) with a note that it is model weather, not the watch's thermometer (which reads body heat). °F, mph and inches with imperial units. Also in the MCP tool `get_activity`.
- **No server switch:** always offered, never in the demo. As each user turns it on, nothing is looked up (tests included) until someone does.

Passed over: the watch's own temperature sensor (biased by body heat); Garmin Connect's weather per activity (not in the personal API); a paid weather API (Open-Meteo is free for non-commercial use, which a self-hosted Fartlek is; a hosted paid service would need its commercial plan); minute-level data (`minutely_15` is only real in Central Europe and North America and hourly changes slowly enough).

**Not yet tried against the real API** (the development sandbox couldn't reach it): built from Open-Meteo's documentation. Check on the first lookups that the hourly field names match and that a run's weather looks right next to a local weather station.
