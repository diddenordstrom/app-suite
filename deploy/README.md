# Homelab deploy

Two Compose stacks run on marvin:

- **The apps** ([compose.yml](compose.yml)). [Komodo](https://komo.do) deploys them from `main`, so adding or changing an app is a pull request.
- **The infrastructure** ([komodo/compose.yaml](komodo/compose.yaml)): cloudflared, Traefik and Komodo. It is started by hand and rarely changes. Komodo does not deploy it, because everything else (Komodo's own UI included) is reached through it.

How it fits together:

- **Hostnames.** cloudflared (in the infrastructure stack) connects marvin to Cloudflare Tunnel. The tunnel sends `*.didrik.dev` and `didrik.dev` to Traefik, and Traefik routes by the `Host(...)` label on each service. A new app needs no Cloudflare change.
- **Deploys.** After a green push to `main`, CI pushes the changed images and then calls Komodo's deploy webhook (the `deploy` job in `.github/workflows/ci.yml`). Komodo pulls the repo, writes `deploy/.env` and runs `docker compose pull && up -d`. Komodo's daily Global Auto Update is the fallback.
- **Komodo's own config.** [komodo/app-suite.toml](komodo/app-suite.toml) is a resource sync: the stack's settings live in git and apply on push. The sync never deploys the app stack itself, because it runs before CI has built the images; the CI webhook does.
- **Secrets.** Secrets are Komodo variables marked secret, referenced in that file as `[[NAME]]`. They are stored in Komodo's database, never in git.
- **The UI.** Komodo is also the Docker UI for marvin: containers, logs, terminals and every stack.

## One-time setup

Do these once, in this order. The current stack keeps running until step 8 takes it over.

1. **Network.** Make sure the shared network exists: `docker network create proxy` (skip if it already does).
2. **Traefik and Komodo.**
   - `sudo mkdir -p /etc/komodo/setup`.
   - Copy [komodo/compose.yaml](komodo/compose.yaml) there, and copy [komodo/compose.env.example](komodo/compose.env.example) there as `compose.env`.
   - Fill in the empty values. Generate each secret with `openssl rand -hex 32`; `TUNNEL_TOKEN` comes from the Cloudflare dashboard (see the comment above it).
   - Start it: `cd /etc/komodo/setup && docker compose -p komodo --env-file compose.env up -d`.
   - Check that `docker compose -p komodo ps` shows six running services (cloudflared, Traefik, Postgres, FerretDB, Core, Periphery). FerretDB is used instead of MongoDB because recent MongoDB does not run on every ARM board.
3. **Cloudflare Tunnel** (Zero Trust → Networks → Tunnels → your tunnel → Public hostnames):
   - Add `*.didrik.dev` → `http://traefik:80` as the **last** rule. Rules match top to bottom, so the existing per-app hostnames, `sso` and `blog` keep working, and `komodo.didrik.dev` now reaches Komodo.
   - Check that DNS has a `*` CNAME to the tunnel, and add it if the dashboard did not create it.
4. **Log in** at `https://komodo.didrik.dev` with the admin from `compose.env`, then move the login to Pocket ID (the UI is on the internet):
   1. In Pocket ID, create an OIDC client `Komodo` with callback `https://komodo.didrik.dev/auth/oidc/callback`, allowed for a group with only you.
   2. In `compose.env`, set `KOMODO_OIDC_ENABLED=true`, the provider (the apps' `OIDC_ISSUER`), the client id and secret, and `KOMODO_DISABLE_OIDC_USER_REGISTRATION=false`. Then run `up -d`.
   3. Log in with OIDC. The new user starts disabled: as the local admin, enable it and make it admin under Settings → Users.
   4. Set `KOMODO_LOCAL_AUTH=false` and `KOMODO_DISABLE_OIDC_USER_REGISTRATION=true`, then run `up -d`. The admin password stays in your password manager as the way back in if Pocket ID is down.
5. **Providers** (Settings → Providers):
   - **Git:** `github.com`, account `diddenordstrom`, with a fine-grained token that has read-only *Contents* on this repo.
   - **Registry:** `ghcr.io`, account `diddenordstrom`, with a classic token that has `read:packages`. This replaces the `docker login` watchtower used.
6. **Variables** (Settings → Variables). Create every `[[NAME]]` used in [komodo/app-suite.toml](komodo/app-suite.toml). [komodo/import-env.sh](komodo/import-env.sh) does it from the old `.env` in one go (create an API key under Settings → Profile first, and delete it afterwards). By hand instead:
   - Copy the values from the old `.env` on marvin.
   - Mark everything secret except `APP_SUITE_DATA_DIR`.
   - Set `APP_SUITE_DATA_DIR` to the absolute path of today's data folder, e.g. `/home/didrik/stacks/app-suite/data`. The apps keep their databases where they are.
7. **Resource sync.** Create a Sync named `app-suite`:
   - Repo `diddenordstrom/app-suite`, branch `main`, account `diddenordstrom`, resource path `deploy/komodo/app-suite.toml`.
   - Run it. It creates the `app-suite` stack, and from then on the sync also manages itself.
8. **Take over the running stack.**
   - Stop watchtower: `docker rm -f watchtower`.
   - Deploy the `app-suite` stack in Komodo. It uses the same compose project name, so it replaces the containers in place.
   - Check each app at its hostname, then retire the old `~/stacks/app-suite/compose.yml` and `.env`. Keep `data/` and `backups/`.
   - In Cloudflare, point `didrik.dev` to `http://traefik:80` and delete the per-app hostnames (`runplan`, `shopsplit`, `etapp`, `garden`). From now on the wildcard covers every app, Brygga included.
9. **Webhooks.**
   - **GitHub repo** (Settings → Webhooks → Add):
     - Payload URL `https://komodo.didrik.dev/listener/github/sync/app-suite/sync`, content type `application/json`.
     - Secret: `KOMODO_WEBHOOK_SECRET`.
     - Events: just the push event.
     - This applies `app-suite.toml` changes on every push to `main`.
   - **GitHub Actions secrets** (Settings → Secrets → Actions):
     - `KOMODO_DEPLOY_URL` = `https://komodo.didrik.dev/listener/github/stack/app-suite/deploy`.
     - `KOMODO_WEBHOOK_SECRET` = the same secret as above.
     - The `deploy` CI job skips itself until these are set.
10. **Backups.** The `backup` service in [compose.yml](compose.yml) runs [backup.sh](backup.sh) every night at 03:15: one folder per app under `BACKUP_DIR` (`/media/backup/fartlek/…`, set in [komodo/app-suite.toml](komodo/app-suite.toml)), 14 days kept. Its log in Komodo (the `backup` container) shows each night's run. Komodo backs up its own database to `/etc/komodo/backups` every night.
    - `BACKUP_DIR` must exist on the host, on the backup disk. The container doesn't start without it, so an unmounted disk never fills the system disk. Only that folder is mounted; nothing else on the disk is reachable.
    - Run one now: *Terminal* on the `backup` container in Komodo, then `backup.sh`.
    - No cron on the host is needed; remove an older `backup.sh` line from `crontab -e` if there is one.

## Adding an app

No secrets to copy ([why](../docs/decisions/app-without-secrets.md)), so all of it can be done from a phone.

1. If people sign in, create its client in Pocket ID:
   - Callback `https://<app>.didrik.dev/api/auth/callback`, the whole address and no wildcard.
   - Turn on **Public client** and **PKCE**, and choose who may sign in.
   - Copy the client ID. It is not a secret.
2. Add a service to [compose.yml](compose.yml) and, if it has data, the app to `APPS` in [backup.sh](backup.sh):

   ```yaml
   <app>:
     <<: *app
     image: ghcr.io/diddenordstrom/<app>:latest
     container_name: <app>
     volumes: ["${DATA_DIR}/<app>:/data"]
     labels:
       traefik.enable: "true"
       traefik.http.routers.<app>.rule: Host(`<app>.${DOMAIN}`)
       traefik.http.services.<app>.loadbalancer.server.port: "3000"
     environment:
       AUTH_MODE: oidc
       PUBLIC_URL: https://<app>.${DOMAIN}
       OIDC_ISSUER: ${OIDC_ISSUER}
       OIDC_CLIENT_ID: <the client ID from Pocket ID> # a public client: no secret, and the app makes its session secret itself
   ```

3. Merge. The sync updates the stack, CI builds the image and triggers the deploy.

Only a key from somewhere else (Garmin, ICA), or one that encrypts other people's credentials, still needs Komodo: add `NAME=[[NAME]]` to `environment` in [komodo/app-suite.toml](komodo/app-suite.toml), and create the value in Komodo before merging.

## Moving cloudflared into the infrastructure stack

For a marvin where cloudflared already runs in another Compose stack. A tunnel accepts several connectors with the same token, so the new one comes up before the old one goes and nothing goes offline.

1. In the Cloudflare dashboard, list the tunnel's public hostnames. Each service URL must be reachable from the `proxy` network: `http://traefik:80`, or a container name on `proxy`. A URL that names a container only on the old stack's own network stops working once the old connector is gone; put that container on `proxy` (as an external network) or point the hostname at `http://<marvin's LAN IP>:<port>`.
2. Copy the new [komodo/compose.yaml](komodo/compose.yaml) to `/etc/komodo/setup/`, add `TUNNEL_TOKEN=` from the old stack's `.env` to `compose.env`, and run `up -d` there.
3. Check that the tunnel shows two connectors in the dashboard and that `docker logs komodo-cloudflared-1` says "Registered tunnel connection".
4. Remove cloudflared (and its `TUNNEL_TOKEN`) from the old stack and run `docker compose up -d --remove-orphans` there.
5. Check every hostname again.

## Other stacks on marvin in Komodo

A Compose stack started by hand elsewhere on marvin can be taken over by Komodo without moving it:

1. Its folder must be under `PERIPHERY_HOST_STACKS_DIR` in `compose.env`, which is mounted into Periphery at the same path. Without it Komodo reports "Failed to read compose file contents".
2. Create a Stack: server `marvin`, mode **Files on Server**, Run Directory the stack's folder, File Paths its compose file.
3. Set **Project Name** to the stack's current Compose project (`docker inspect <container> --format '{{index .Config.Labels "com.docker.compose.project"}}'`). Otherwise Komodo starts a second copy, which clashes with fixed `container_name`s.

New stacks can instead be **UI Defined**: paste the compose file into Komodo, no ssh.

## Day to day

- **Status and logs:** in Komodo, open the `app-suite` stack (per-service logs, terminal, stats).
- **Deploy now:** *Deploy* on the stack in Komodo.
- **Release without GitHub Actions:** *Run* on the procedure `release`. Komodo builds every app on marvin, one at a time, pushes the images to ghcr.io and deploys the stack. Nothing is tested first, so run `npm run check` before pushing to `main`. Needs the ghcr.io registry account in Komodo to have a token with `write:packages`.
- **Roll back one app:**
  1. In a PR, set its image to an older `:sha-<commit>` tag in `compose.yml` and merge it.
  2. A `:sha-…` tag never changes, so auto update leaves it alone.
  3. Switch back to `:latest` once a fix has shipped.
- **Restore a database:**
  1. Stop the service in Komodo.
  2. Copy `/media/backup/<app>/<date>_<time>.db` to `<data>/<folder>/app.db` (Fartlek's folder is `runplan`, Kvitt's `shopsplit`), and delete any `app.db-wal`/`-shm`. If there is a `.session-secret` with the same date, copy it to `session-secret` in the same folder.
  3. Start the service.
- **Update cloudflared, Traefik and Komodo:** `cd /etc/komodo/setup && docker compose -p komodo --env-file compose.env pull && docker compose -p komodo --env-file compose.env up -d`. Upgrade FerretDB and its Postgres image together, following FerretDB's notes.
