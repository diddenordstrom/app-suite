---
title: Spel, party games by code, with Premiär as the first
summary: One phone runs a game and the others join by QR code, like Kahoot; Premiär plays film music and asks for the year; why Spotify is only a link, what tickets do, and how it is played alone
type: decision
status: accepted
updated: 2026-12-31
---

# Spel: party games by code

An app for several games (`apps/spel`, `spel.<domain>`), with a first page where one is chosen. The first is **Premiär**: hear music from a film and place the film by year on a timeline, as in the card game Hitster but with films. The screens were drawn as clickable mocks in three styles first, and the popcorn one was chosen.

## Everybody on their own phone

- **One phone is the main phone.** It shows a QR code and a four-character code, plays the music and starts each film. The others join by a name. No accounts.
- **Everyone guesses the same film at the same time**, each on their own timeline. Passing one phone around, team by team, was the first idea and was dropped: people waited, and could see the answer.
- **A team shares a phone** and writes its team name. There is no team mode.
- **The TV is optional** (`/tv`): the QR code, who has locked in, then the answer and the standings. It gets nothing that is secret.
- **Nobody holds a round up.** One who has answered can show the answer without waiting for the rest.
- **The server judges.** A surname is enough and small slips are forgiven, but a wrong first name is wrong.

## Spotify is a link and nothing more

- **No Spotify API or player.** [Spotify's developer policy](https://developer.spotify.com/policy) doesn't allow games or quizzes that use them, so playing the music inside the app was ruled out. The app opens an ordinary link to the song.
- **Previews of 30 seconds** from Apple's search API would keep the answer hidden, but are for promoting the store and not for entertainment. Passed over.
- **What it costs:** Spotify shows the song's name. So the main phone's whole screen is one button, to be pressed and then turned face down, and it is only turned up again when the answer has been shown. Someone starts each film by hand.
- **"With the film's name"** is a mode that needs no music at all.
- **Songs are looked up, never guessed at.** `npm run tracks -w apps/spel` checks that every track exists and can be played from where it is run. A song that fails in the middle of a game can be changed for another film.

## Rules of Premiär

- First to ten films wins, the one everybody starts with included. Several can win together.
- **Tickets** ("biobiljetter"): film and director give one, and whoever made or performs the music gives another. With the film's name shown, the director is enough.
- **What they buy:** one shows the decade, three take a film that was put in the wrong place. Stealing a place from another team, as in the card game, means nothing when everyone has the same film on a timeline of their own.
- The year is when the film was first shown anywhere, not when it came to Sweden.

## Alone

Three misses and it is over; the score is the number of films, and the best is kept on the phone. There is no goal, since there is nobody to be first against. Three tickets take back a miss, the last one too.

## What is stored

Names and the game, deleted a day after the last press. It is in SQLite only so that a restart doesn't end an evening, and is left out of the backups. Pages are kept out of search engines.

## The look

A popcorn party: flat bright colours, thick ink outlines, Titan One and Fredoka. It is not Skymning and is the same in light and dark mode, like a toy. Text is ink on a bright colour, so it stays AA.

## Open questions

- **Does Spotify start the song by itself?** A link opens it, but whether it also plays, or needs a press on play, has to be tried on real iPhones and Android phones.
- **Which songs can't be played in Sweden** has to be checked from there with `npm run tracks`.
- **The look may change.** The mock with a drive-in cinema at dusk, in Skymning's colours, is a candidate for a later redesign. The rules and the server would stay as they are.
