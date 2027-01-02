# recept

A cookbook that every household in the installation shares, and a week for each. Why it works the way it does: [docs/decisions/recept.md](../../docs/decisions/recept.md).

## Run locally

`cp .env.example .env`, then `npm run dev:recept` from the root → http://localhost:5240. To try the way to Kvitt, start it too with the same key: `RECEPT_KEY` in `apps/kvitt/.env`, `KVITT_KEY` and `KVITT_URL=http://localhost:3100` here.

## Connect Claude

Add `https://<host>/mcp` as a custom connector in Claude (the address is in Settings) and press Allow. Then send it a photo of a recipe and ask it to put it in Recept.

## Layout

- `src/shared`: amounts and measures (`amounts.ts`), the shopping list (`shopping.ts`), order and filters (`recipes.ts`), what is suggested (`planning.ts`) and how the dishes of a week go together (`mix.ts`), what is in a serving (`nutrition.ts`, with its table in `foods.ts`), tags and weeks.
- `src/server`: storage: recipes for everyone, the rest by household (`kitchen.ts`), reading links (`link.ts`), the MCP tools (`mcp.ts`), sending to Kvitt (`kvitt.ts`; its other end is `apps/kvitt/src/server/routes/recept.ts`).
- `src/client`: the app. The last state is kept on the phone, so recipes can be read without a connection.
