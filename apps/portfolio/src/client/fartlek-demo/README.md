# Fartlek's screens on the /fartlek page

The phones and browser windows on `/fartlek` are not pictures. Each one is an iframe with `fartlek-demo.html`, which runs Fartlek's own pages, shell and stylesheet from `apps/fartlek` at the size of the device. A change in Fartlek shows up here on the next build, in both themes and both languages.

- `screens.ts`: the screens and the address of one. `main.tsx`: which page each screen opens and where it scrolls. Texts to find are Fartlek's own message keys, so a removed key is a type error.
- `api.ts`: answers Fartlek's API calls from `recording/api.json`, and sets the clock to the day it was recorded.
- `recording/forecast.json`: the marathon's three estimates, which the page itself prints. Same recording, so the page and the screens agree.

The frames are to look at: they take no clicks and no focus.

## When to record again

When a screen is empty or the console says `no recorded answer for …`: Fartlek asks its API for something new, or an answer has changed shape. If it is a new address, add it to `paths` in the script first.

```sh
# terminal 1, in apps/fartlek. The day decides what the screens show: a Thursday is a threshold day.
FAKE_NOW=2027-03-04T13:10:00Z NODE_OPTIONS="--require $PWD/../portfolio/scripts/fartlek-demo-clock.cjs" \
  PORT=3000 DATABASE_PATH=/tmp/fartlek-demo/app.db AUTH_MODE=dev DEMO_ENABLED=true \
  SESSION_SECRET=<32+ characters> PUBLIC_URL=http://localhost:3000 npx tsx src/server/index.ts
# terminal 2, from the repo root
node apps/portfolio/scripts/fartlek-demo-record.mjs
```

The data is Fartlek's made-up demo account. The script changes this much:

- the goals, to 3:45 and 1:46, so that the prediction is close to the goal but not there;
- the card about a missed session, which is left out;
- account details and free-text notes, which are removed. It refuses to record anything but a demo.

Names in the demo (`Demo Marathon`, `Long run`) are swapped for the page's own strings in `api.ts`.
