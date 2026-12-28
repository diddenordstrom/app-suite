---
title: Klapp, a Secret Santa by link
summary: Planned app where one person sets up a gift draw and everyone else opens a link of their own; no accounts, pairs that don't give to each other, wishes, and how the draw is repaired when someone leaves or joins
type: decision
status: open
updated: 2026-12-28
---

# Klapp: a Secret Santa by link

One person (the *tomte*) writes down who takes part, the app draws, and each of the others (*nissar*) gets a link that shows whom they give to and what that person wishes for. It is for families and groups of friends, so the oldest one in the family must manage it on a phone zoomed to 200 %.

Nothing is built. The screens are drawn as clickable mocks. The rules marked *asked for* come from the owner; the rest are proposals that hold until someone objects. The name is a proposal too: short and Swedish like the others ([app-names.md](app-names.md)). "Julklappsleken" is also a well-known game with dice, so it is not used as the name.

## Links instead of accounts

- **Nobody signs in** (*asked for*), the tomte included. The app can then be handed to any group. Pil asks for an account to create a group ([pil-darts.md](pil-darts.md)); here that would stop the people it is for.
- **Two kinds of secret links.** The tomte's link opens the list. A nisse's link opens one person's slip. Both are long random tokens.
- **The tomte's link is saved by mailing it to oneself**, through the phone's own mail app (`mailto:`). The phone also remembers it. The server sends no mail and stores no address. A lost link can't be recovered, and the page says so.
- **Nisse links are sent one by one** with the phone's share sheet. One shared link where each picks their name was passed over: one wrong tap shows someone else's slip.
- **Against strangers filling the database:** a limit per IP on new draws, and at most 40 people in each.

## The slip

- **Closed until its owner presses "Öppna lappen" or the slip itself** (*a gift card by link, asked for*). The slip is pressable too, so nobody is stuck when the button is below the edge of the screen. Closed is red, open is white, so the name of the one who opens is never taken for the one to give to.
- **Opening is a press, never a page load.** Chat apps fetch links to make previews, which must neither open a slip nor show a name.
- **It is opened once.** After that the link goes straight to the open slip. If somebody looked first, the owner finds it already open.
- **The tomte takes part too** and sees who has opened, never who got whom. The tomte holds everyone's links and could look; the mark shows that it happened, but nothing prevents it. Whoever runs the server could also read the database. This is a game among people who trust each other.
- **Finding the way back needs no saving.** The slip says to press the same link in the message again, since that is where it already is.
- **"Lägg på hemskärmen" is an extra.** On Android the button can bring up the browser's own question. An iPhone has no way to do that from a page, so there it opens a short guide with pictures. No browser lets a page add a bookmark. The button is hidden where it can't work, such as in the browser inside a chat app. The shortcut must open that person's own slip, not the first page.

## Who may get whom

- **People who don't give to each other** are chosen as a pair or a larger set, like a household (*asked for*). It goes both ways; one-way rules were passed over as harder to explain and rarely meant.
- **An impossible set of rules is caught when it is made**, with the name of the person who has nobody left, not at the draw.
- **Two people don't get each other** when it can be avoided. It is more fun, and it makes leaving easier to repair.
- The draw is random among the results that follow the rules.

## Someone leaves or joins

The draw is never redone. The app repairs it with as few new slips as possible.

- **Leaves:** the one who gave to them gets the person they would have given to. One new slip.
- **Joins:** a giver is picked at random and gives to the new person, who takes over that giver's earlier recipient. One new slip besides the new person's own.
- **When a rule is in the way**, the app looks for the result that changes the fewest slips, and leaves unopened ones to change before opened ones. The page says how many change before the tomte confirms. When no result follows the rules, nothing changes and the page says which rule is in the way.
- **A changed slip is closed again** and says why.
- **The tomte isn't told whose slip changed.** The list goes on saying "Öppnad" for that person; otherwise the status alone would tell. The tomte gets a text to send to the whole group, asking everyone to open their link again.
- **Drawing again** is only possible until the first slip is opened.

## Wishes

- **A few lines of plain text** (*asked for*); a web address becomes a link. Everyone writes their own from their own link, at any time.
- **They belong to the person, not to the draw**, so a new giver sees them at once.
- **Only the giver sees them.** With nothing written, the slip says to look again later.

## Simple enough for everyone

- One thing on each screen, one main button, words instead of icons, no menu.
- Text from 20 px, buttons from 60 px high, sizes in `rem`, and no fixed heights. At 200 % on a phone the page is about 195 px wide, so every screen is tested at that width.
- The look is Skymning's paper, Newsreader and Geist, with ink for what can be pressed. The one colour is the red of the gift tag.

## What is stored

Names, wishes, rules, the draw, the date and the highest price. No mail addresses or phone numbers. Everything is deleted 30 days after the date, or 60 days after the draw when no date is given. Pages are kept out of search engines.

## Open questions

- **The name:** Klapp, or something else.
- **"I have bought it":** a button on the slip that protects it from later changes. Without it a repair can hit someone who has already bought a gift; an opened slip is only the app's best guess at that.
- **Next year:** starting from last year's names and avoiding the same pairs. That needs the draw kept longer than 30 days.
- **English:** the suite has both languages; the words tomte and nisse need a counterpart.
