# Frontend API keys and sensitive values

Guidance for developers maintaining the React client (`client/`). This complements the security notes in the root [README.md](../README.md).

## Audit summary

**No hardcoded server/API secrets** (such as `sk_live_…`, `sk_test_…`, long private tokens, or Google-style `AIza…` keys) were found under `client/src`.

[`client/.env.production`](../client/.env.production) is **comments only** and tells you not to put real secrets there.

## Public-by-design (not leaks)

| Item | Location | Notes |
|------|----------|--------|
| `REACT_APP_API_URL`, `REACT_APP_WS_URL`, `REACT_APP_NAME` | [`client/src/config.js`](../client/src/config.js) | **Embedded in the production JS bundle.** Use only for non-secret configuration (URLs, branding). Never put `JWT_SECRET`, database passwords, or Stripe **secret** keys in any `REACT_APP_*` variable. |
| Stripe **publishable** key | Fetched from the API in online ordering (e.g. [`CartDrawer.js`](../client/src/components/OnlineOrdering/CartDrawer.js)) | **Intended to be public** (Stripe.js). The **secret** key stays on the server (`STRIPE_SECRET_KEY`). |
| User JWT / super-admin token | Cookies via auth contexts | Sensitive in the browser; protect against XSS. Not the same as a third-party API key. |
| TOTP setup secret | Super admin 2FA setup UI | Shown once to the logged-in admin during enrollment. |
| Tenant integration API keys | [`APIManagement.js`](../client/src/components/APIManagement.js) | Issued by the backend; may be shown once after creation. |

## Optional hardening

- Treat every `REACT_APP_*` value as **world-readable** after `npm run build`.
- Prefer **same-origin `/api`** in production when possible so the browser does not need a separate API hostname in env (see root README and Vercel proxy notes in `client/.env.production`).
- Before release, run `npm run build` in `client/` and spot-check `build/static/js/*.js` for accidental secret strings.

## Related files

- [`client/src/config.js`](../client/src/config.js) — API and WebSocket base URLs
- [`client/.env.production`](../client/.env.production) — production env template (no secrets)
