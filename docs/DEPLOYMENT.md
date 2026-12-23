# Deployment

## Only the game

Upload `apps/web/dist` to any static host. The build uses relative addresses, so a subfolder works too. Serve it over HTTPS: offline play needs it.

Let browsers keep `assets/*` and everything with `?v=` in its address for ever, and ask again for the rest. [nginx.conf.template](../apps/web/nginx.conf.template) shows the rules, with the security headers.

GitHub Pages: `.github/workflows/pages.yml` tests, builds and publishes at every push to `main`. **A push is therefore a public release.** The repository must be public (or on a paid plan), with Settings → Pages → Source set to *GitHub Actions*.

## Everything

`docker-compose.yml` starts PostgreSQL, applies the migrations, then starts the server and the game. The game's nginx passes `/api/` on to the server, so both share one address.

1. `npm run secrets`, and check the values in `.env`.
2. `docker compose up -d --build`
3. Put something that ends HTTPS in front of it (Caddy, a load balancer, Cloudflare Tunnel) and set `TRUST_PROXY=2`. With the wrong number, all visitors share one limit on sign-in attempts, or can evade it.
4. Back up the database regularly: `docker compose exec db pg_dump -U train train > backup.sql`

To update, get the new code and run step 2 again. Players receive the new version the next time they open the page.

## Settings

| Name | Where | Meaning |
| --- | --- | --- |
| `VITE_API_URL` | when building the game | Address of the server. Empty: no accounts. The Docker build uses `/api` |
| `VITE_ASSET_BASE` | when building the game | Address of a CDN that holds `models`, `sounds`, `textures` and `items`. It must allow the game's address through CORS |
| `ASSET_ORIGIN` | game container | The same CDN's origin, for the content security policy |
| `API_UPSTREAM` | game container | Host and port of the server, `api:3000` by default |
| `DATABASE_URL` | server | PostgreSQL address |
| `JWT_SECRET` | server | At least 32 random characters. Changing it signs everybody out |
| `WEB_ORIGINS` | server | Addresses the game is served from, when they differ from the server's |
| `PORT`, `TRUST_PROXY` | server | Port, and number of proxies in front |

`GET /health` (`/api/health` through nginx) answers when the server runs.
