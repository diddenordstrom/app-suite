---
title: Stjärnklart, learning the sky by finding it
summary: A black sky of one's own that fills with the real stars as one finds things by pointing the phone at it, with the bare eye only; why there are no arrows unless asked for, how the compass is set, the red mode, when the one notification comes, and what the lamps, the clouds and the rare things do to the suggestions, and what runs on the phone and on the server
type: decision
status: accepted
updated: 2027-01-01
---

# Stjärnklart: learning the sky by finding it

An app for going out and learning what is up there, without a telescope (`apps/stjarnklart`, `stjarnklart.<domain>`). There are good star maps that name whatever the phone is held up to. This is the other way round: the sky starts black, and each thing lights its own part of it once it has been found.

## What there is to find

- **60 things for the bare eye** (`shared/items.ts`): the five planets one can see, 26 clear constellations and not all 88, 15 stars, Andromeda and the Milky Way, five blurry things, and seven moments such as the space station and northern lights. Uranus and Neptune are left out, since nobody finds them by eye.
- **No streaks and nothing that is lost.** The sky comes back next year.
- **Moments are ticked off by hand.**
- **The space station** has its times: when it comes, from where to where, how high, and whether it goes out in the shadow of the earth, with its path on the map. It is only shown when it can be seen, so there are weeks without; then the app says about when it is back. Its orbit is from CelesTrak twice a day, and its times are trusted for ten days after it was measured. Checked against PyEphem. The notification mentions it, but it is no reason of its own for one.

## Pointing the phone

- **The way is not shown.** What has not been found is dark on the map, and the screen for aiming is black with a ring. One finds it with the eyes, points the back of the phone at it and holds for six seconds. Only what was lit before is there to steer by.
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
- **One notification a night,** and one more for something rare, 45 minutes ahead, and only when it is dark and clear (at most 35 % cloud) for an hour and something not found is up before the hour chosen in Settings. Nothing when it is overcast, or when the forecast couldn't be had. Looked at every five minutes, because forecasts change.
- **Cloud cover is from Open-Meteo,** like Fartlek's weather. Everybody in the same place shares an answer for half an hour.

## Where one is

A town from a list, or the phone's own position, asked for from a tap. It was only the list at first, so as not to ask, but clouds and lamps differ within a few kilometres of a town. The position is rounded to two decimals, about a kilometre, on the phone, and nothing finer is sent or kept. It has to be in or around Sweden, since the times are Swedish.

## How hard things are

- **It depends on the lamps.** The first version had three levels set by hand, the same for everybody. Now each thing has a brightness (`mag` in `shared/items.ts`, set by hand: for a constellation its faintest star that is needed), and the place has a faintest star that can be seen; the difference says how hard it is *from there* (`shared/light.ts`). Three things are still a matter of luck.
- **An index of our own, 0 to 10,** half a magnitude a step: 0 is a natural sky, 10 the middle of a large city. It is not the Bortle scale, which is judged by eye over the whole sky.
- **From David Lorenz's light pollution atlas,** worked out from a year of satellite pictures. He expects others to use it and asks that it isn't called Bortle. The server fetches the square it needs and keeps only the number for the place; nothing of the atlas is in the repo. The Falchi atlas it follows is licensed for non-commercial use only.
- **What drowns in the light isn't suggested** while there is something else, unless it is rare (below).
- The moon isn't counted in, only mentioned.

## Places to go to

Most of what is hard from a town is easy a few kilometres outside it, so the app says where and what for (`shared/spots.ts`).

- **Places of one's own:** a name and a position, pasted from a map or taken on the spot. Each says how dark it is there, what shows from there that is hard from home, and whether it is clear there tonight, and opens the way in the phone's map app. They are kept exactly, unlike where one lives, or there would be no finding back to them; the clouds and the light are still asked about to a kilometre.
- **They are kept in the settings,** under where one lives. Tonight only suggests from them and links there; a page of its own behind a button at the bottom of tonight was not found.
- **They are part of tonight:** "worth a trip", "shows better from", and the place by name in the notifications.
- **"Look from here"** reckons everything from a place for the rest of the night. Home stays home, for the notifications and for tomorrow.
- **Darker nearby** goes on as long as it pays: so far that way, what it opens, then farther and what that adds, and last a step that adds nothing, so one knows where to stop. It always gets as far as the Milky Way.
- **A direction and never a spot.** Each way is judged by the middle one of many points, over land only (Natural Earth's lakes, or it would send people out on Vättern), since the app knows nothing of roads or of whose land it is.
- **No map in the app.** It would need a tile service and would not work without network, and is only of use while one looks for a place. There is a link to the light map instead.

## What is rare goes first

Jupiter can wait until tomorrow; northern lights can't. So what is only tonight stands above the suggestions, in a card of its own, **also when it needs a darker place**, and then it says that it is worth the trip (`shared/rare.ts`).

- **Eclipses of the moon,** worked out from where the sun and the moon are and checked against the known ones. A graze of the shadow isn't counted.
- **Northern lights,** when NOAA's forecast of the magnetic field (Kp) is high enough for how far south one is: about 5 in Stockholm, 6.5 in Malmö, and never less than 4, or it would be every night in the north.
- **Eclipses of the sun,** when there is one to be seen from there (`sunEclipse`, right to a few minutes). It is in the middle of the day, so it has its own rules: on top two weeks ahead and told the evening before, clouds or not, because proper glasses take time to find. The app says never to look without them, and how to do with a hole in a piece of card.
- **Three nights of shooting stars:** the Quadrantids, the Perseids and the Geminids. The weaker showers are left out.
- **They get a notification of their own,** besides the one a night, also to one who has found them before. It still has to be clear. It comes at the latest hour chosen in Settings if the thing itself is later: whether to stay up is not for us to say.
- **What is about to leave** comes earlier among the ordinary suggestions, planets above all. That is how Mercury gets its turn.

## What is coming up

The notification says that it is tonight. What can be told long ahead is in a calendar (`shared/events.ts`), reckoned on the phone for where one lives.

- **Five kinds, each can be left out:** the three rich showers of shooting stars, eclipses, planets (Jupiter, Mars and Saturn at their nearest, and the weeks Mercury shows in the evening), dark nights (the week around each new moon, the last truly dark night of spring and the first of August) and the season for northern lights.
- **Northern lights have a season and no dates.** The chance is greatest within two weeks of the equinoxes. Which night is not known more than three days ahead, so that stays with the notification. So do the clouds.
- **The next three are on tonight,** and the whole calendar is a page under it, not a tab of its own. A month at a time, with the moon for each night, since that is what decides how dark it gets.
- **The phone's own calendar can subscribe** through a secret link, as in [Fartlek](fartlek-calendar-feed.md) (`server/calendar.ts`), made from the page and linked from the settings. Everything is whole days, so that nothing collides with what is planned, and the hour is in the text. It follows the kinds that are chosen and where one lives.
- **The token is encrypted with the session secret,** so the app needed no new secret. Should that be changed, calendars that subscribe go on working, but the link can't be shown again and a new one has to be made.
- Dates are checked against the almanac's for 2027.

## The phone and the server

The sky, the suggestions and the aiming are reckoned on the phone, and what is found is kept there first and sent when there is network, since dark places seldom have any. The server keeps a copy, fetches the clouds and sends the notification, which a web app on an iPhone can't do by itself. Doing without a server was considered: everything but the notification would have worked, but a lost phone would have taken the collection with it.

Planets and the moon follow Paul Schlyter's method, within a tenth of a degree of an almanac from 1905 to 2049.

## The look

- **The suite's own Skymning,** plum, lavender and apricot with Newsreader for headings, dark only. The first release had blue-green colours and a typeface of its own, picked among three mocked styles, one of which was confusingly called Skymning too. Seen beside it the real one was chosen: it belongs with the other apps, and is the darkest.
- **A black sky with the real stars** (`client/sky/stars.ts`): all 6,700 that the eye can see from Sweden, each where it stands, as bright as it is and in its own colour. All are hidden at first. What is found lights its part, from the middle and out, so that one's own space fills up, and with every constellation found the whole sky is there. A star in a constellation there is nothing to tick off in belongs to the nearest one that has.
- **It was a painted dusk at first,** in flat plum and apricot with clouds and a cabin, where what was not found yet was already there as dots. Black says better what is left, and looks like what one sees outside. What is left of the drawing is the edge of the forest and the points of the compass. The clouds are gone from the sky, not from the suggestions and the notification.
- **Press a star and it says what it is:** name, distance, colour and about what year its light left. A star to find that has not been ticked off only says that it is one, also inside a constellation that has been found, and the Pleiades are not given away by the Bull.
- **Names and lines are faint and can be turned off.** Of two names in the same place only the more important is written.
- **The other pages keep Skymning,** and the red look makes every star red.
- **A screen each.** On a phone the sky, tonight, the collection and the settings are four tabs at the thumb. At first the sky took the upper half of every page, which left too little to read on. The page is the sky as well, dark where the words are and lightest low down, with the edge of the forest over the tabs. Where there is room the sky stands beside the page.
- **The icon has a name of its own** (`stjarnklart-icon…`): phones keep an old icon for as long as its address is the same.

## Open

- A large picture of one's own sky on the TV.
- No demo mode, and not in the portfolio yet.
