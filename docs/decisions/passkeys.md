---
title: Passkeys for people without an account
summary: server-kit saves and checks passkeys with SimpleWebAuthn for apps whose users only have a name and a link; what is required, how challenges are kept, and why the hostname can't change
type: decision
status: accepted
updated: 2027-01-01
---

# Passkeys for people without an account

Kvitt and Etapp let people in with a link and a name, and give them a recovery link for the next phone. A link is easy to lose, and a web app on an iPhone's home screen may not share the browser's cookies. A passkey solves both without an account: the phone keeps the key, the server only a public one.

## Decision

- **In `packages/server-kit` (`passkeys.ts`)**: `passkeyTables(owners)` and `createPasskeys(db, config, tables, { name })`. A passkey belongs to an *owner*, any table with a numeric id. The shared part makes the options and checks the answers. The app writes the routes, since only it knows who may save one and what being signed in means. First used by Hundöra.
- **The library is SimpleWebAuthn** (`@simplewebauthn/server` and `/browser`, version 14). It is maintained, typed, covers both sides, and does the parsing that is easy to get wrong. The server part is imported when a passkey is first used, so the apps without them don't load it.
- **No names are typed.** Passkeys are saved as discoverable (`residentKey: "required"`), and signing in sends an empty `allowCredentials`, so the phone offers what it has.
- **The phone must check who holds it** (`userVerification: "required"`, on both sides). The library's guide suggests `preferred`, but here the passkey is the only thing asked for. A phone without a face or a finger set up asks for its code.
- **A challenge is good for one answer**, right or wrong, for five minutes, from the browser that asked: a random id in an HttpOnly, SameSite=Strict cookie, the challenge itself in the server's memory. A restart only means pressing the button again.
- **The user id in the passkey is an HMAC of the owner's id.** It is the same every time, so a phone replaces its passkey and doesn't collect them, and it says nothing about who it is.
- **The counter is checked when there is one.** Synced passkeys always say 0, which is fine; one that goes backwards is refused.
- **Attestation is `none`.** Which make of phone it is doesn't matter.

## The hostname is part of the key

A passkey is tied to the hostname of `PUBLIC_URL`. If an app moves, every saved passkey is useless, and a redirect doesn't help. Settle the address before letting anyone in, and keep the recovery link as the second way back.

## Passed over

- **Accounts in Pocket ID for everybody**: it has passkeys, but then every friend has an account at the identity provider.
- **Writing it without a library**: the test has a small software key that does the phone's half, which was enough to see how much there is to get right in the server's.
- **Suggesting passkeys in the name field (conditional UI)**: a button is easier to understand for somebody who has never seen it.

## Open

- Tried with a software key in the tests and with Chrome's virtual authenticator, and with Face ID on a real iPhone in Hundöra (2027-01-01). Whether that was in Safari or from the home screen isn't noted, so the other one may be untried.
