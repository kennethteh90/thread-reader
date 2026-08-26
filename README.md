# Thread Reader

A small, installable web app for reading public Threads conversations on mobile without the app-install interruption. Paste a Threads URL—or share a Google Discover `share.google` link—and choose between the author’s continuation posts and the full public conversation.

Live site: [thread-reader-kt.raja73.chatgpt.site](https://thread-reader-kt.raja73.chatgpt.site/)

## What it does

- accepts canonical and descriptive `threads.com` / `threads.net` post URLs
- resolves the `Source: Threads` + `share.google` format produced by Google Discover
- displays author-only continuations by default, with a full-conversation option
- installs as a PWA and registers as an Android share target
- reads public content only; there is no account, cookie jar, or stored reading history

## Runtime architecture

The app is built with React, Vinext, Vite, and a Cloudflare Worker runtime through Sites. The server route requests the public Threads page to establish an anonymous session, then uses Threads’ public web conversation request. Because that upstream interface is undocumented, it can change without notice.

D1 provides a fixed-window rate limiter. Each Cloudflare client IP is HMAC-SHA-256 hashed before storage; raw IP addresses are never written to the database. The default policy is 20 API requests per 60 seconds per IP.

## Local development

Requirements: Node.js 22.13 or newer.

```bash
npm ci
npm run dev
```

In development only, the rate limiter uses a local-only fallback HMAC key. Production fails closed if `RATE_LIMIT_HMAC_KEY` or the D1 `DB` binding is missing.

Useful commands:

```bash
npm run lint
npm run typecheck
npm run secrets:check
npm test
npm run verify
```

`npm test` builds the production bundle and exercises server rendering, PWA metadata, URL normalization, Google share redirects, author/full modes, upstream size limits, security headers, and IP throttling.

## Production configuration

Sites reads [`.openai/hosting.json`](.openai/hosting.json) and provisions the D1 binding as `DB`. The SQL migration in [`drizzle/`](drizzle/) creates the rate-limit table and indexes.

Create a random production value of at least 32 bytes and store it as a secret named `RATE_LIMIT_HMAC_KEY` in the Sites environment-variable store. Do not put the value in this repository, `.openai/hosting.json`, workflow YAML, or a committed dotenv file.

The Worker also applies a restrictive content security policy, anti-framing and MIME-sniffing headers, a permissions policy, no-referrer behavior, HTTPS enforcement, bounded upstream response reads, fetch timeouts, exact host/path allowlists, and parameterized D1 statements.

## CI and delivery

- `CI` runs linting, type checks, the repository secret scanner, production build/integration tests, and `npm audit` on every pull request and main-branch push.
- `CodeQL` performs JavaScript/TypeScript static analysis on pull requests, main, and weekly.
- `Build release artifact` produces a verified, migration-inclusive Sites deployment archive for version tags or manual runs.
- Dependabot checks npm and pinned GitHub Actions dependencies weekly.

Actions are pinned to immutable commits and receive read-only repository permissions except for CodeQL’s required security-event upload permission. No deployment secret is required by pull-request workflows.

## Security and privacy

See [SECURITY.md](SECURITY.md) for vulnerability reporting. High-confidence secret signatures and tracked dotenv/private-key files fail CI. GitHub’s secret scanning should also be enabled for the public repository.

This project intentionally does not proxy arbitrary URLs. It accepts HTTPS post links only from exact Threads hosts, plus the exact Google share resolver path. Link metadata returned by Threads is rendered as React text/attributes rather than injected HTML.

## Limitations

- private, deleted, age-restricted, region-restricted, or login-only posts cannot be read
- Threads may change its web response shape or block anonymous requests
- the full-conversation result is limited to what Threads returns to its public web client
- fixed-window IP limiting may group users who share the same NAT or mobile carrier address

This project is not affiliated with, endorsed by, or sponsored by Meta or Threads. Use it in accordance with applicable terms and laws.

## License

[MIT](LICENSE)
