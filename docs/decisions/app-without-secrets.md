---
title: A new app needs no secrets of its own
summary: Why a new app makes its session secret itself and signs in as a public client with PKCE, how safe that is next to secrets in Komodo, and which apps still need a key
type: decision
status: accepted
updated: 2027-01-01
---

# A new app needs no secrets of its own

## Decision

Launching an app used to mean three values carried between Pocket ID, a password manager and Komodo. For new apps:

- **Session secret:** left out of `compose.yml`, the app makes one on its first start and keeps it in `session-secret` next to its database, readable only by the app's own user. `backup.sh` copies it with the database.
- **OIDC client secret:** none. The client is *public* in Pocket ID, and the app proves itself with PKCE, which every app already used.
- **OIDC client ID:** is not a secret and stands in `compose.yml`.

The recipe is in [deploy/README.md](../../deploy/README.md#adding-an-app).

## How safe it is

"Public" is about the client, not the app: people still sign in with Pocket ID, which decides who may.

- **Without a client secret** one layer is gone. A stolen sign-in code is still useless without the verifier in the browser's signed cookie, and Pocket ID only sends codes to the exact callback address. That is why the callback must never have a wildcard.
- **The session secret** is as random as before. It moves from Komodo to the app's data folder, where the database it protects already is. Whoever can read one can read the other.
- **Encrypted data** is where the difference counts: with the key next to the database, a copied backup holds both. An app that stores other people's credentials gets its own key in Komodo, as Fartlek has.

## Set but empty stops the app

`SESSION_SECRET=""` means that a value got lost on the way from Komodo. Making a new one then would sign everybody out and make encrypted data unreadable, so the app refuses to start, as before. Only a setting that isn't there at all makes it use its own.

## The apps that were here before

They keep their secrets in Komodo. Changing a session secret signs everybody out, and Hundöra, Recept and Stjärnklart also encrypt with it.

## Passed over

- **An app or a page for launching apps:** with nothing to copy, there is little left for it to do.
- **One Pocket ID client for every app:** a single ID to reuse, but then who may sign in can't differ between apps.
