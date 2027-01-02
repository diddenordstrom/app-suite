---
title: Recept, a shared cookbook without an algorithm
summary: What households share and what is each one's own, how the menu goes by weeks and shopping by days, how categories and tags differ, how favourites and the turn of each dish work, how the dishes of a week go together (variety, what keeps shortest first, less waste), how things are thawed in time, what a new household meets, why suggestions are only a sorted list, why a planned day counts as cooked, how recipes come in (links, Claude over MCP), how measures add up in the shopping list, why the household's link lets anyone in without an account, how something else can be used for an ingredient, how calories and protein are estimated without AI, how the week's shopping reaches Kvitt, what a household doesn't eat, and why a tap is answered before the server
type: decision
status: accepted
updated: 2027-01-02
---

# Recept, a shared cookbook without an algorithm

## Decision

A small app for not getting stuck in the same ten dishes: recipes with tags, a week, and its shopping.

- **No suggestion engine.** The list is sorted by when a dish was last on the table, never cooked before that, and tags narrow it down. "A quick soup we haven't had in a long time" is two taps. A mix of safe, old and new dishes was proposed and dropped: a planner that has to be tuned is what this app should not become.
- **"Choose for me" is a draw, not a planner.** For one day, among the tags chosen: any dish not had for two weeks, not planned and not left out, by chance and without weights.
- **The plan is the memory.** A dish on a day is one row (`meals`). When the day has passed it counts as cooked; if it wasn't, it is taken off the week. "Lagade den i dag" is the same row, put in as shopped for. It can be undone at once, and "Lagad en annan dag" asks for the day, so that what was cooked before the app, or never noted, counts too, and lists the days there are, to take a wrong one off. There is no separate log to keep.
- **Leftovers and eating out** can be said of a day, so it is not shown as empty nor given a suggestion. A dish put on the day takes their place. A dish can be moved to another day and stays sent to Kvitt.
- **A dish is in or out, for the whole household.** Everything is among the suggestions until somebody says no on the recipe; other households are not affected. What is out can always be shown, and what is planned stays. It was first a review for each person (again, ok, not again), where "ok" and "again" did nothing and two people could disagree about whether a dish was hidden. What was hidden then still is. Each person's comment, something to remember for the next time, stayed.
- **Recipes are everyone's, what one makes of them is the household's**: see [One cookbook, many households](#one-cookbook-many-households). Every account gets a household of its own and can join another's by its link; the only account in a household brings its weeks along.
- **How hard a dish is, is a scale and not a tag**: easy, medium, advanced, or not said. Recipe sites have it so, and as a tag it could contradict itself. It is read from a link when the site has it in its data; schema.org has no field for it.
- **A heart is for the household too**, beside the yes or no and not a third choice: a heart means yes, and a no takes it away. It is not a tag, since it says what they think of a dish and not what it is or when it is made. The recipes can be narrowed down to the hearts.
- **Categories are changed in one place** (Settings): another name, two joined into one, or gone from every recipe. The household's five tags can't be renamed.
- **`#snabb` follows from the time** (30 minutes or less) and is never stored when the time is known. A tag that stands in the title is set by itself ("tomatpasta" → pasta), when a recipe comes in or is renamed, and stays off once taken off. A tag's colour is worked out from its name, so it is the same on every phone; with many tags some share one, and the name is always shown.
- **Changes to a recipe are saved as they are made**, tags with one tap and nothing to scroll down to. Only a new recipe has a Save button, always in view.
- **Steps can be ticked off**, remembered on the phone for the day, and the screen stays lit while the app is open: it is used on a worktop with wet hands.
- **Times in a step get a timer**, set to the shorter one of "10-12 minutes" so that one looks in time. Several can run, shown at the bottom of every page by their step ("Steg 5: 14:41"), with the dish only when two are being cooked, and kept when the app is closed. Each has a button for one more minute, all the time, for potatoes that are not done yet, and a tap on the rest of the row brings it up large, to take a minute off or write a time in. With the app open they ring, over music in another app too. A web app put away gets no time to run, so the server knows of them as well and sends a push when one runs out (`timers`), to those who have notifications on. At first there was no push, and the first timer used for real ran out in silence: an iPhone takes the sound from a web app that is left for a moment. The push comes with the app open too, since the app can't know whether its own ringing was heard.
- **Three views of a recipe:** ingredients, method, and both, where each step has its own ingredients above it. Recipes that Claude saves say which step uses what. Those from links don't, so an ingredient is shown with the first step that names it, and above the steps when none does. That is worked out for showing and never saved. The tab was first left out for them, and was missed at once. On its side, a phone or tablet shows the list and the method next to each other instead of tabs, as does a computer; the list stays put while the steps scroll.

## One cookbook, many households

At first recipes belonged to a household, like the week. That was changed (2026-12-26) for an installation where a few households know each other: a new one has a full cookbook from the first day, and nobody writes in the same recipe twice.

- **Categories and tags are two things.** A category says what a dish is (Soppa, Grekisk, Efterrätt), is the same for everyone, and is for finding dishes, for a week's theme and for variety. A tag says how the household uses it, is theirs alone, and steers what the plan suggests to them. At first both were called tags and looked the same, and nobody could tell what a change did to others. Now they stand apart when a recipe is edited and in the filter, and only a tag has the sign: Soppa, `#storkok`. In the code and over MCP both are still `tags`, told apart by `STEERS`. The tags are five fixed ones; tags of one's own would steer nothing, and can be added when somebody misses them.
- **Shared:** a recipe with its picture and its categories. **Each household's own:** weeks, what it leaves out and its favourites, comments, notes, staples, settings, when a dish was last cooked, and the five tags the plan goes by (`#nödrätt`, `#storkok`, `#helg`, `#vardag`, `#färskt`). What is an emergency dish in one home isn't in another, and whether a dish keeps depends on what the household buys frozen.
- **Those five start as what the household that added the recipe has**, and follow it until one's own are changed on that recipe. Only from then on are they kept apart (`household_tags`).
- **Every account may correct a recipe, for everyone.** Only the household that added it may remove it, and not while another has it planned, since everyone's comments and days go with it. An admin (the sign-in's admin group, as in the other apps) may remove any. Passed over: a copy for a household that changes something, which makes two of everything.
- **A guest by the link changes only what their own household added**, but plans, comments and leaves out everything. Tags in Settings take an account, as they change for everyone.
- **When a household is joined to another**, what it added is the other's from then on. A recipe always has a household that added it, so the column and its data stayed as they were: rebuilding the table in a migration would have taken pictures, reviews and weeks with it, as foreign keys can't be turned off inside one.
- **The export has the whole cookbook**, with only the household's own comments and days.
- Claude can change every recipe as an account can, never as an admin.

There is no setting to keep the cookbooks of an installation apart; it can be added when somebody asks for it.

## A menu for each week

The aim is what a meal kit gives: somebody has already chosen, everything is at home, and nothing has to be decided at five o'clock. The rules are few and fixed, and tags are all that steers them.

- **The menu is shown by calendar week, and suggested from one shop to the next.** Who has said when they shop gets the days from the day after it to the next one, for as many weeks as they shop for; others get whole weeks, one to four, as many as the last time. Dishes don't come twice in what is suggested at once.
- **A plan and a shop are two things.** At first a plan was two weeks and had its shops built in, on set Saturdays. That fits only those who shop then: whoever shops on a Sunday got the Sunday's dish a week early or not at all. Passed over: letting the week begin on a Sunday, or on a chosen shopping day, which makes weeks that no calendar has.
- **To plan is to look at what is chosen already** (2027-01-02). All of the dinners are on one page with one button that puts them on the menu. A dish is swapped for one of three others, chosen by hand, left open or never suggested again, and everything can be undone. Days and a theme are behind "Ändra", which nobody has to open. Nothing is on the menu until somebody takes it. Before, one chose weeks, days and themes first, then said yes or no to one dish at a time, and then filled in the empty days on a page of their own: many small decisions, without seeing how the week went together.
- **The same suggestion on every phone in the household**: chance goes by the household and the days, not by the moment. What is swapped is kept on the phone for two days, and the others see it when it is taken.
- **The first page says when it is time**, two days before the shop, until each of the weeks it is for has some dishes.
- **Which days:** the user taps them, from Monday to Sunday, and a day that has something already is left as it is. Until somebody has chosen they are Sunday, Monday, Tuesday and Thursday, since those dinners are lunch the day after. At first one said how many dishes (3, 4 or 5) and the app chose the days, with Friday and Saturday always left to the user: that made two decisions a week for whoever wanted none, and a number doesn't say which evenings.
- **Servings follow from that:** twice the number of people from Sunday to Thursday, once at the weekend, and on Sunday one more round for every open weekday of the week after, so that no working day is without lunch. A week that isn't planned yet is taken to be like the one before it. How many eat, and whether lunches are made, is a setting.
- **What is suggested:** rested for two weeks, then the theme (a kitchen gets half of its week, `#protein`, `#billig` and `#vego` all of it), then what keeps (`#färskt` not after the first week, and early in the first), then what suits the day: `#storkok` on Sunday, `#helg` at the weekend only, quick, easy or `#vardag` otherwise and nothing advanced. Then how it goes with [the rest of the week](#dishes-that-go-together), and then whose turn it is. Förrätt and Efterrätt are never dinner by themselves.
- **The whole cookbook gets its turn.** What was never cooked comes first, by chance, and then what was longest ago. A dish that was just had weighs more than one that doesn't suit the day as well; without that the same easy dishes came round while others never did. Tried over 30 weeks on a real cookbook, all but one or two dishes came up. Passed over: strictly one after the other, which gives three soups in a row.
- **One favourite a week**, the one had longest ago, on the day it fits best, and the other days as above. It rests for two weeks like any dish, so an only favourite comes about every third week, and a week without a rested one is planned as usual. A theme for the whole week goes before it. Passed over: a better chance for favourites every day, which can't be explained and crowds out what is new; and asking the day after whether a dish was good, since a heart and a no say enough for one household.
- **A day can have any number of dishes**, for three courses or seven. A plus by the date puts one more there. One dish of the day is made for lunch too, and what comes beside it only for those who eat. The plan itself still suggests one dish a day.
- **A dish is read before it is put on a day.** When a day is being filled, a tap opens the recipe, with one button always in view that puts it there; going back gives the same list, filters and "Välj åt mig" included. At first a tap put the dish on the day at once, and all one knew of it was its title.
- **Starters and desserts are out of the way when a day is being filled**, behind one button, as what is missing is mostly a dinner. They are on show from the start when the day has a main course already, and a search always finds them. The cookbook itself shows everything.
- **A search for "färs" is for mince**, not for everything "färsk", which was half of the cookbook, and "köttfärs" finds nötfärs and blandfärs too: what is in the freezer is a common way to choose a dish.
- **With several dishes on a day, each says what it is**: breakfast, lunch, starter, main course or dessert, in that order. They are labels and not places to fill, so there can be two of one and none of another. Nobody is asked: the category Förrätt or Efterrätt gives the label and all else is a main course, and "Ändra" has the five to choose from when that is wrong. A day with one dish shows nothing of it. What is chosen is for that day and not the recipe, so it goes when the dish is moved, except when "Orkar inte" moves the whole dinner. Breakfast and lunch are not shown under "I kväll". At first there were no labels at all, only the order.
- **An evening without a dish is not a gap.** It offers three dishes tagged `#nödrätt`, then easy and quick ones, longest ago first. A `#nödrätt` is suggested for a planned day only when it is `#vardag` too, as scones or toast can be.
- **"Gör om veckan"** shows which dishes go, takes them all off and opens the plan for that week. Tonight's stays, and so does a shopping list that was sent.
- **A swipe to the left takes one dish off the menu**, and "Ångra" stands in its place, which puts it back with what was bought and thawed for it. It was first passed over, since nobody sees that it is there and it could be in the way of going back on an iPhone. It was missed in use, so it is there as a shortcut: "Ändra" does the same, and nothing happens to the right, which is the way back.
- **A dish that is held for a moment comes loose and can be dragged to another day** of the week on show. Two dinners that are alone on their days change places, and so does how many each is made for, since that belongs to the day, unless something is bought already. Otherwise the dish is put beside what is there, as a dessert should be. It says which while it is held. A handle on every row was passed over, as the rows are full; like the swipe it is a shortcut, and "Ändra" does the same and reaches other weeks.
- **A planned week that has been emptied is to be planned again.** Weeks are remembered as planned, and a week whose dishes were all taken off was still skipped, so the button offered the week after. Now a week counts as planned only while it has a dish or a note. The week that is going on is never offered; its days are filled one by one.
- **"Orkar inte"** puts something simple in tonight's place. A dish that keeps waits for the next empty day. What is thawed or fresh is for tomorrow, and tomorrow's dish waits instead: at first thawed salmon could be moved a week.
- **How long a dish takes has to be known for it to suit a weekday.** One over an hour, or that doesn't say, comes after those that are known to be done in time; "easy" says nothing about a stew that simmers for two hours.
- **A no in the plan is for this time**, and under it stands a way to never have the dish suggested again, which is the same no as on the recipe.

Passed over: choosing on a list of all the dishes at once, and drawings for dishes without a picture (they looked childish; a name in serif is enough).

## Dishes that go together

The rules only choose between dishes that would do anyway (`shared/mix.ts`), and nothing has to be filled in for them.

- **Variety comes first.** For each thing a dish has in common with another that week (a tag that says what it is, the kind of meat or fish, pasta) it goes further down the list. Two such things weigh as much as a dish that doesn't suit the day, and three is the most that counts, so a small cookbook still gets a week. The theme of a week doesn't count, as it is meant to come again, nor do tags that say how a dish is (`#vardag`, `#billig`), or bacon, which is in everything.
- **What keeps shortest is cooked first.** From Monday to Thursday the days are alike, so the dishes change places within the week: fresh fish and mince, then other fresh meat, then the rest. Fresh or frozen is told as in the shopping, so a household that buys its fish frozen has it any day. A dish that the user moves stays where it was put.
- **Less waste is a setting**, on from the start. Of dishes that are as good otherwise, it takes the one that uses up what another opens: cream, crème fraiche, soured cream, coconut milk, cream cheese and pots of herbs, within four days. The sizes are the usual ones in a Swedish shop.
- **Counting all that is left was tried and dropped:** the least waste is had by never cooking with cream, and dishes with it were halved. So what a dish would leave by itself mostly isn't held against it, and what is saved by sharing counts. On a real cookbook what was left went down by about 70 percent, and most of the cream dishes stayed.

Passed over: making many plans and taking the best. It did as well, but is one more thing to understand, and can't rank the three dishes one gets after a no.

## A new household

It opens in the cookbook, which is full from the start, and asks nothing. A note above the recipes says how the app works in three lines (plan, shop, reminders), with the way to connect ICA and to turn reminders on. It is gone when it is closed or something is planned, and can be read again in Settings. What the plan takes for granted (how many eat, lunches, what is bought frozen) stands in a sentence behind "Ändra", with a link to change it.

Passed over: three questions before the first recipe, and a guided tour with a spotlight as in Fartlek. Both make somebody decide or read before there is any use of it; a cookbook that needs a tour has another problem.

## Shopping from one day to another

- **From today, for as long as the last time** (one to four weeks) or to any other day. Nothing has to be chosen. Who wants to can say when they shop next and for how many weeks at a time; then the plan and the list are for that long, and those with notifications on hear two days before that it is time to plan, unless the days have dishes already. At first there was no such setting, but a plan that isn't made before the shop is no help.
- **With a day for the shop, the list is for that shop**: from it to the next one, with fresh things for the week after it, also when the list is made some days before. What is still to be bought before then comes along.
- **What keeps is bought for all of the days, what is fresh for the nearest seven.** The rest waits, the page says for how many dishes, and it is on the list the next time by itself. That is all there is to a big shop once a month with small ones between. One tap takes all of the fresh things at once.
- **Nothing is bought twice**, as each dish remembers what of it is on a list. The days of two shops may overlap.
- **How a thing keeps is told by its name**, from word lists (`shared/keeping.ts`). What isn't known is taken to keep.
- **Frozen or fresh:** the word in the ingredient decides ("fryst kyckling", "färsk lax"). When there is none, a setting for each of chicken, mince, other meat, bacon and sausage, fish, and shellfish says what the household usually buys. At first all meat for the second week was taken to be frozen and all for the first fresh, whatever one bought. On a list that goes to ICA or Kvitt, what is taken to be frozen says so.
- **Staples** (salt, flour, butter) are not bought for recipes. One tap says that one is out, and it is on the list until a list is sent.
- **A list that was thrown away can be sent again.** The apps on the other side don't say that a list is gone, so it is a button and not something Recept finds out.

## Something else that goes as well

A sheet of gelatine or three spoons of setting sugar: it depends on what is at home. A recipe can say so for an ingredient, and only then is anything shown.

- **It is written in the recipe**, on the line under the ingredient: "eller 3 msk gelésocker: koka 30 sekunder". What comes after the colon is what is done in another way. So it is everyone's, needs no field of its own in the editor, and an "eller" line from a link is read the same way. Only one for each ingredient; a second "eller" stays a line of its own. Passed over: rules for the whole cookbook ("gelatine can always be changed for…"), since how much and how differ from dish to dish.
- **The choice is for one time only.** It is kept with the meal (`meals.swapped`, by the ingredient's name since places move when a recipe is changed), so the household sees it on every phone, it follows the dish to another day, and the next time it is planned it is as in the recipe. For a dish that isn't planned the phone remembers it for the day, as with the ticked steps, and it goes with the dish when it is planned from there.
- **The steps are not rewritten.** What is done in another way is shown in the step that uses the ingredient, once it is chosen.
- **Chosen in the recipe, it is bought; "Har det" under Handla means it is at home**, and then neither is bought. What was struck keeps its place on the list, to be taken back.
- **Of a thing that several dishes need, only that dish's part goes.** The offer says which dish it is for.
- **A list that was sent doesn't change**, as with servings. The recipe says so for a dish that is still to come.
- What is taken out of the freezer goes by what is really used. The plan's suggestions go by the recipe.

## What is in a serving

Under the servings a recipe says about how much one of them gives: kcal, protein, carbohydrates and fat. It is for getting an idea of it, protein above all, without writing anything down in another app.

- **Added up from the ingredients each time it is shown** (`shared/nutrition.ts`), from a table in the code (`shared/foods.ts`). Most of its values are from the Swedish Food Agency's food database, and the rest are usual ones from packets. So it needs no AI, no key and no filling in, and is right as soon as a recipe is changed or comes from a link.
- **Passed over: Claude estimating each recipe and saving the numbers.** It would do as well, but a recipe written in by hand or from a link would have none until somebody asked, and a changed one would have the wrong ones.
- **What is served beside without an amount is counted with a usual helping**, as half of the food is often there ("potatis eller ris"), and the recipe says so. Of "a eller b" it is the first.
- **Something that isn't in the table is named as missing.** When it is a large part of the dish, or nobody can tell how much it is, there is no number at all.
- **Of the oil for deep frying, 12 g a person is counted**; the rest stays in the pot. Recipe sites often count all of it.
- **About, and no more than that.** How big a helping is, and the fat and the brine that are left behind, nobody knows. Against five recipes whose site gives its own numbers, three were within 11 percent. The other two differ by how frying oil and the bones in a chicken are counted.
- **The week's menu says the average for a serving**, kcal and protein, in one line under its title. Each dish counts by how many servings are made, as a dish that is lunch too is eaten twice; starters, desserts and breakfast don't count. Passed over: a hint when a week has little protein, with something to change to. The number is enough, and everyone can see for themselves.
- No goals, no warnings, no colours and no log of what was eaten.

## What a household doesn't eat

A few groups (fish, shellfish, nuts, egg, cheese, pork) and words of one's own, for the household. A dish with any of it is never suggested, and is among those left out in the cookbook, where it says why. The cookbook stays shared, and other households are not affected.

- **Told by words in the title, the tags and the ingredients** (`shared/diet.ts`), so nobody has to mark recipes. It rather takes away one dish too many, also for something that is only a garnish. It can miss what goes by another name, and the setting says so: with an allergy one reads the package.
- **It says how many recipes go away**, so that one sees what a word does.
- **Gluten is not among the groups**: it is in too much that doesn't say so, and a list that looks safe and isn't is worse than none.
- **Lactose-free is a setting of its own**, as the dishes stay and only what is bought changes: "laktosfri grädde" on the list.

## A tap is answered at once

Every change used to wait for the server and then for the whole cookbook to be fetched again before anything was seen, which was up to a second of nothing. Now a change is shown at once (`quick` in `client/store.ts`, what each looks like in `client/patches.ts`) and the server is told after, one change at a time and in order. If that fails it is taken back, and a line at the bottom of the screen says so, wherever one is by then. Only what leaves the app waits: a list sent to ICA or Kvitt, as one has to know that it came through.

## The freezer

The evening before a dish with something frozen, planned by the app or by hand, "take out 500 g nötfärs" stands on the first page, and comes as a notification to those who have asked for it, at a time of their own (19:00 from the start). Only when something has to thaw, only once, and not when somebody has ticked it. Meat and fish always count; vegetables, bread and prawns, which often go in as they are, only when the recipe speaks of them as thawed. It is counted from the plan; there is no stock to keep.

## The look

On a phone the sections are at the bottom, within reach of a thumb and always in view, and so is the button that sends the shopping list. On a wider screen they are at the top, as in a paper.

Chosen from three mocks: the same print as before, with a clearer part for each thing. Serif is only for titles and dishes, what can be pressed has an outline or a fill, what is to be done now lies on a plate of its own, a part starts with a heavy rule, and pictures go out to the edges.

## The link

Whoever has the household's link gets in without an account. Recipes aren't sensitive, and a sign-in is what would keep the others in a home from using the app.

- They write a name, so that comments have a person behind them. The same name is the same person, so a new phone or a new link gives back what they had. Anyone with the link could therefore write as someone else in the household, which is accepted.
- A signed cookie holds who they are and the link they came by. Changing the link is what puts everyone who used the old one out; it never happens by itself, not when somebody leaves either.
- A guest can do everything with weeks, and with the recipes their household added. An account is needed for what reaches further: other households' recipes, tags in Settings, who is in the household, changing the link, connecting Claude, and sending to Kvitt, which writes in another app as that person. A guest can copy the shopping list.
- The sign-in page takes a pasted link, since an app on the home screen may not share the browser's cookies and has no address bar.

## How recipes come in

- **Links** are read from the `schema.org/Recipe` data that sites put in their pages, so no AI and no key is needed. The result is shown for looking through before anything is saved. A page without that data is a case for Claude or for writing it in.
- **Photos go through Claude over MCP**, with the shared OAuth server ([fartlek-mcp.md](fartlek-mcp.md)). Claude reads the picture and saves text; the app needs no key and has no cost per picture. It can add, change, review and plan, but not delete recipes or send anything to Kvitt.
- **The server fetches addresses users give it**, so it refuses everything that isn't the open internet: the address is checked when the connection is made, not before, and again for every redirect. Only the standard ports, with limits on time and unpacked size.

## Measures

Things are added up when the name and the kind of measure are the same: 1 kg and 500 g is one line, 2 dl and 1 can of cream are two. For most things the size of a packet is not guessed (the exceptions are under [What one buys](#what-one-buys)). Instead the same measure is used from the start: Claude is told to use g, dl, msk, tsk and krm and sees which measure each thing already has. The editor used to say so when a line differed from the other recipes; that went when the list learned to add up by itself. Cups, oz and lb, from American recipes, are changed to dl and g with a button in the editor; it is shown only when there are any.

### What one buys

A recipe's measure is of little use in a shop: nobody looks for 5 dl sugar or a teaspoon of oregano. The list says what one buys (`shared/packs.ts`), and that is what goes to ICA, Kvitt and the clipboard. In the app the recipe's measure stands in small print, to compare with what is at home.

- **One name for one thing.** "Riven vitlöksklyfta", "3 vitlöksklyftor" and "vitlök" are one line, "Svenskt Smör från Arla®" is butter and "port penne" is penne. How it is prepared and whose brand it is go from the name; of "a eller b" the first is bought. Recipes keep their own words, only the list is changed, so it works for links as they come. Tried on all the ingredients of a household's first thirty recipes.
- **Weight, volume or a number, as a shop has it:** a pot of parsley and not 45 g, grated cheese in g and not dl, whole onions. Packets and cans for what nearly always comes in one size (sugar, flour, rice, pasta, lentils, crushed tomatoes, coconut milk, beans). This goes back on "never guess what a can holds", for those only; the sizes are the usual ones, from general knowledge. Cream, wine, meat and potatoes keep how much it is.
- **Everything in volume is one sum**, spoons too (5 and 15 ml), and potatoes and carrots are weighed also when a recipe counts them.
- **What goes with a dish without an amount is bought for as many as eat** ("hamburgerbröd", "tomater", "potatis eller ris"): a usual amount for each, from a short table, and the list says that it is about. Before, a dish's potatoes could vanish into another's. How much is bought is a little more than how much is eaten.
- **What says nothing in a shop is left out**: less than half a dl, pinches, and dl of what comes in a jar or a bottle ("Ketchup", "Gochujang").
- **Spices asked for by the spoon are taken to be at home**, folded away with the staples. One that is out is ticked there. Other things by the spoon are still bought, since not every kitchen has them.
- **Claude is told to write the same way from the start:** the shop's name first, how it is prepared after a comma.

## To Kvitt

Shopping lists stay in Kvitt, which has shared lists, ticking off offline and splitting the bill. Recept adds the week up, the user crosses off what is at home, and the rest is sent.

- Server to server, inside the Docker network, with a key only the two apps have (`RECEPT_KVITT_KEY`). Kvitt's door (`/api/recept`) can list the names of a person's households and add things to that person's own list, nothing more. It is closed without a key.
- Both apps sign in with the same provider, so the person is the same `sub` in both. Passed over: Kvitt as an OAuth server that Recept connects to, which would have asked each user for an approval between two apps they already trust.
- A list is named after its days and grows while it is open. Dishes are marked as sent before the call and unmarked if it fails, so two phones can't send the same week twice.

## To ICA

The week's shopping can go to a list in the ICA app instead, for a household that shops there. ICA has no open API: this uses the one its own app uses, worked out by others ([ha-ica](https://github.com/douglasstier/ha-ica), [ICA_Lists_HA](https://github.com/osterbergdesign/ICA_Lists_HA), [ica-mcp](https://github.com/kanylbullen/ica-mcp), all MIT). It may stop working any day, so it is an extra: Kvitt and copying the list stay, and an error names the step that failed.

- **Personnummer and password are used for one sign-in**, sent to ICA's sign-in server and nowhere else, and never stored or logged. The refresh token it gives is kept, encrypted with a key from `SESSION_SECRET`. It opens the ICA account and not only the lists, so only an account of our own can connect and send, never a guest by the link.
- **A refused password is never tried again by itself**, and a user gets three tries an hour: ICA locks accounts.
- **What the ICA app registers itself with** is in the open in those projects, but isn't ours to publish, so it is kept with the secrets (`RECEPT_ICA_APP_SECRET`). Without it there is no trace of ICA in the app.
- Things are sent as text with the amount in it ("Grädde 2 dl"), in one call, to a list named after its days. ICA sorts them by itself.
- ICA answers only from Sweden, where the server is.

## Taking them along

The export is a zip with a folder for each recipe, `recipe.json` in schema.org's form and the picture: how Nextcloud Cookbook keeps its own, so it can be put straight in there. Comments, whether it is left out or a favourite, the days it was cooked and which step uses what have no place in that form and are under a key of their own.

## Not built

- Demo mode and a place in the portfolio wait until the app has been used for a while, as with [Notis](notis.md).
- Taking a dish off the week, or changing its servings, does not take its things back out of Kvitt.
