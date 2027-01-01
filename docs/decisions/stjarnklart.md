---
title: Stjärnklart, learning the sky by finding it
summary: A dark drawn sky that lights up with what one finds by pointing the phone at it, with the bare eye only; why there are no arrows unless asked for, how the compass is set, the red mode, when the one notification comes, and what runs on the phone and on the server
type: decision
status: accepted
updated: 2027-01-01
---

# Stjärnklart: learning the sky by finding it

An app for going out and learning what is up there, without a telescope (`apps/stjarnklart`, `stjarnklart.<domain>`). There are good star maps that name whatever the phone is held up to. This is the other way round: the sky starts empty, and each thing lights up once it has been found.

## What there is to find

- **59 things for the bare eye** (`shared/items.ts`): the five planets one can see, 26 clear constellations and not all 88, 15 stars, Andromeda and the Milky Way, five blurry things, and six moments such as the space station and northern lights. Uranus and Neptune are left out, since nobody finds them by eye.
- **No streaks and nothing that is lost.** The sky comes back next year.
- **Moments are ticked off by hand.** Times for the space station are not built.

## Pointing the phone

- **The way is not shown.** What has not been found looks like any other star on the map, and the screen for aiming is black with a ring. One finds it with the eyes, points the back of the phone at it and holds for six seconds. Only what was lit before is there to steer by.
- **Three hints, each asked for:** the direction, the height in fists at arm's length, and the way there star by star.
- **The ring is as large as the thing,** with a radius of 6.5 to 16 degrees, and never finer than a compass can tell.
- **The compass is set against something known** (the moon, Polaris, or what has been found). A phone's compass is often ten degrees wrong, and this takes that away for the evening. Skipped, the smallest rings get wider instead. An iPhone's compass is only trusted while it lies flat, so it is asked to lie flat first (`client/sky/compass.ts`).
- **No camera.** It sees next to nothing at night, and a picture on the screen ruins what the eyes have got used to.
- **Nobody checks that it was really seen** through the clouds. One would only fool oneself.
- **Practice** by day, or by dragging where there is no sensor; nothing is lit then.

## Red

- **Aiming turns the app red, and it stays red** until it is turned off by hand, through a reload too, and from the first frame. In the mock it went back to its ordinary colours after aiming, which was a torch in the face.
- **Everything is drawn by us**, calendar and slider included, since the phone's own are white. Only the keyboard is out of reach.
- **The whole iPhone red** is offered to those who want it, with two shortcuts shared from iCloud: colour filter on and brightness down, and back. A web app can't change the screen or tell if the shortcuts have been added.
- **An iPhone can't buzz** for a web app, so what is lit is shown by rings going out, and by a faint sound that can be turned off.
- There is no light mode.

## Clouds and the notification

- **Suggestions follow the clouds.** Overcast: stay in, and which night looks clear next. A gap: between which hours to go out, and only what is up then.
- **One notification a night at most,** 45 minutes ahead, and only when it is dark and clear (at most 35 % cloud) for an hour and something not found is up before the hour chosen in Settings. Nothing when it is overcast, or when the forecast couldn't be had. Looked at every five minutes, because forecasts change.
- **Cloud cover is from Open-Meteo,** like Fartlek's weather. It is asked about a town from a list, never about where somebody is, and everybody in a town shares an answer for half an hour.

## The phone and the server

The sky, the suggestions and the aiming are reckoned on the phone, and what is found is kept there first and sent when there is network, since dark places seldom have any. The server keeps a copy, fetches the clouds and sends the notification, which a web app on an iPhone can't do by itself. Doing without a server was considered: everything but the notification would have worked, but a lost phone would have taken the collection with it.

Planets and the moon follow Paul Schlyter's method, within a tenth of a degree of an almanac from 1905 to 2049.

## The look

Dusk in flat colours over a spruce forest with a cabin, chosen over a picture book and a printed star atlas. Photo-like 3D skies were mocked first and passed over: a drawn one is easier to learn from.

## Open

- A large picture of one's own sky on the TV.
- When the space station passes.
- No demo mode, and not in the portfolio yet.
