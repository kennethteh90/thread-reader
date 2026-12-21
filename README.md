# Thread Reader

A small, installable web app for reading public Threads conversations on mobile without the app-install interruption. Paste a Threads URL, or share a Google Discover `share.google` link, and choose between the author’s continuation posts and the full public conversation.

**Live site:** [thread-reader.kennethteh90.workers.dev](https://thread-reader.kennethteh90.workers.dev/)

[![CI](https://github.com/kennethteh90/thread-reader/actions/workflows/ci.yml/badge.svg)](https://github.com/kennethteh90/thread-reader/actions/workflows/ci.yml)
[![CodeQL](https://github.com/kennethteh90/thread-reader/actions/workflows/codeql.yml/badge.svg)](https://github.com/kennethteh90/thread-reader/actions/workflows/codeql.yml)

![Thread Reader on mobile](public/screenshot-mobile.jpg)

## What it does

- Accepts canonical and descriptive `threads.com` / `threads.net` post URLs
- Resolves the `Source: Threads` + `share.google` format produced by Google Discover
- Displays author-only continuations by default, with a full-conversation option
- Installs as a PWA and registers as an Android share target
- Reads public content only. There is no account, cookie jar, or stored reading history

## Runtime architecture

The app is built with React, Vinext, Vite, and Cloudflare Workers. The server route requests the public Threads page to establish an anonymous session, then uses Threads’ public web conversation request. Because that upstream interface is undocumented, it can change without notice.

D1 provides a fixed-window rate limiter. Each Cloudflare client IP is HMAC-SHA-256 hashed before storage; raw IP addresses are never written to the database. The default policy is 20 API requests per 60 seconds per IP.

| Path | Purpose |
| --- | --- |
| `app/` | Reader UI and server routes |
| `lib/` | URL allowlists, parsing, rate-limit helpers |
| `worker/` | Cloudflare Worker entry and security headers |
| `drizzle/` | D1 migrations for the rate limiter |
| `tests/` | Production-bundle integration tests |

## Local development

Requirements: Node.js 24.4 or newer.

```bash
npm ci
npx wrangler d1 migrations apply DB --local
npm run dev
```

In development only, the rate limiter uses a local-only fallback HMAC key. Production fails closed if `RATE_LIMIT_HMAC_KEY` or the D1 `DB` binding is missing.

```bash
npm run lint
npm run typecheck
npm run secrets:check
npm test
npm run verify
```

`npm test` builds the production bundle and exercises server rendering, PWA metadata, URL normalization, Google share redirects, author/full modes, upstream size limits, security headers, and IP throttling.

## Production configuration

[`wrangler.jsonc`](wrangler.jsonc) configures the Cloudflare Worker and its D1 binding. For a new Cloudflare account, create a D1 database and substitute its ID and name in the config before applying migrations. Set `RATE_LIMIT_HMAC_KEY` as a Worker secret with Wrangler using a random value of at least 32 bytes. Keep the value out of source control.

For an existing deployment with the secret configured:

```bash
npm run verify
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

Use [`wrangler deploy --secrets-file`](https://developers.cloudflare.com/workers/configuration/secrets/) to supply the secret with a first deployment. Use a protected temporary file outside the repository and remove it after deployment.

The Worker also applies a restrictive content security policy, anti-framing and MIME-sniffing headers, a permissions policy, no-referrer behavior, HTTPS enforcement, bounded upstream response reads, fetch timeouts, exact host/path allowlists, and parameterized D1 statements.

## CI and delivery

- `CI and Cloudflare deploy` runs linting, type checks, secret scanning, integration tests, and `npm audit` on pull requests and main-branch pushes. A passing push to `main` applies D1 migrations, deploys to Cloudflare, and smoke-tests the live API.
- `CodeQL` performs JavaScript/TypeScript static analysis on pull requests, main, and weekly.
- `Build release artifact` packages the legacy Sites archive for version tags or manual runs.
- Dependabot checks npm and pinned GitHub Actions dependencies weekly.

Actions are pinned to immutable commits and receive read-only repository permissions except for CodeQL’s required security-event upload permission. No deployment secret is required by pull-request workflows.

Configure a GitHub Actions environment named `production` restricted to the `main` branch. Set `CLOUDFLARE_ACCOUNT_ID` as an environment variable and `CLOUDFLARE_API_TOKEN` as an environment secret. Use a dedicated Cloudflare API token scoped to the deployment account with Workers Scripts Edit and D1 Edit. The separate `RATE_LIMIT_HMAC_KEY` stays in Cloudflare as a Worker secret.

## Security and privacy

See [SECURITY.md](SECURITY.md) for vulnerability reporting. High-confidence secret signatures and tracked dotenv/private-key files fail CI. GitHub’s secret scanning should also be enabled for the public repository.

This project intentionally does not proxy arbitrary URLs. It accepts HTTPS post links only from exact Threads hosts, plus the exact Google share resolver path. Link metadata returned by Threads is rendered as React text/attributes rather than injected HTML.

## Limitations

- Private, deleted, age-restricted, region-restricted, or login-only posts cannot be read
- Threads may change its web response shape or block anonymous requests
- The full-conversation result is limited to what Threads returns to its public web client
- Fixed-window IP limiting may group users who share the same NAT or mobile carrier address

This project is not affiliated with, endorsed by, or sponsored by Meta or Threads. Use it in accordance with applicable terms and laws.

## License

[MIT](LICENSE)

See [CONTRIBUTING.md](CONTRIBUTING.md).
