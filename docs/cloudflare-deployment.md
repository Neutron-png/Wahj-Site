# Cloudflare Deployment

## Prerequisites

- A Cloudflare account (free plan works).
- `npm run build` passing locally.

## First deployment

```bash
npx wrangler login
npx wrangler deploy          # or: npm run deploy (builds first)
```

`wrangler.jsonc` is preconfigured: static assets from `dist/` (SPA fallback), Worker first for `/api/*`, production vars, observability enabled, plus a `staging` environment (`npm run deploy:staging`).

## Secrets

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put GOOGLE_REDIRECT_URI     # https://YOUR-DOMAIN/api/integrations/google/callback
npx wrangler secret put TOKEN_ENCRYPTION_KEY    # 32 random bytes, base64
npx wrangler secret put COOKIE_SECRET           # 32 random bytes, base64
npx wrangler secret put RESEND_API_KEY          # optional
```

> `TOKEN_ENCRYPTION_KEY` and `COOKIE_SECRET` must be **stable** across deployments — rotating them invalidates stored Google tokens and OAuth state.

## Custom domain & SSL

1. Add your domain to Cloudflare (DNS auto-configures if the domain is on Cloudflare).
2. Workers & Pages → **wahj-platform** → **Domains & Routes → Add → Custom domain** → `wahj.studio` (and `www`).
3. SSL/TLS mode **Full (strict)**. Certificates are issued automatically.
4. Update `wrangler.jsonc` vars: `APP_URL`, `ALLOWED_ORIGINS`, `GOOGLE_REDIRECT_URI` to the production URLs, then redeploy.
5. In Supabase → Auth → URL Configuration: set Site URL + redirect URLs to the production domain.

## CI/CD (optional)

```yaml
# .github/workflows/deploy.yml
on: { push: { branches: [main] } }
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - run: npm run lint && npm run typecheck && npm run test
      - run: npm run security:check
      - run: npx wrangler deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
```

## Environments

| Environment | Command | Worker name |
|---|---|---|
| Production | `npm run deploy` | `wahj-platform` |
| Staging | `npm run deploy:staging` | `wahj-platform-staging` |

Each environment has its own `vars`; secrets are scoped per environment (`npx wrangler secret put NAME --env staging`).

## Rollback

`npx wrangler rollback` reverts to the previous deployment instantly; assets and worker deploy atomically.
