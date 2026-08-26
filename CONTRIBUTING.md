# Contributing

Thanks for helping improve Thread Reader.

1. Create a focused branch from `main`.
2. Install with `npm ci` using Node.js 22.13 or newer.
3. Make the smallest coherent change and add or update tests.
4. Run `npm run verify` and `npm audit --audit-level=high`.
5. Open a pull request explaining the behavior change, risk, and validation performed.

Never commit dotenv files, tokens, cookies, captured private Threads responses, personal IP addresses, or other credentials. Use synthetic test data.

For security issues, follow [SECURITY.md](SECURITY.md) instead of opening a public pull request or issue.
