# Security posture and review

Last reviewed with the Phase 7 hardening pass. This lists what protects the system, what the automated tests guarantee, and what remains the school's responsibility.

## What the tests guarantee on every build

- **Every API route requires sign-in** except an explicit, reviewed list (health checks, sign-in/registration/password-reset, the Paystack webhook which checks its own signature, and personal calendar links which carry their own secret). The test reads the route list from Express itself, so a new route that forgets authentication fails the build (`server/tests/security.test.js`).
- **No route crashes on junk input:** every route is called as a super administrator with an unknown id and an empty body and must answer with a client error, never a server error.
- **Forged tokens are refused:** unsigned (`alg=none`), wrongly signed, and wrong-algorithm tokens. The role inside a token is ignored; permissions always come from the database. A deactivated account stops working immediately.
- **Stolen refresh tokens are detected:** a refresh token that was already used, shown again after a 30 second grace window, signs the person out of every device.
- **Hot database queries use indexes** (`server/tests/indexes.test.js`), so a page cannot silently become a full scan as the school grows.
- **Two-factor sign-in works and can't be bypassed:** the code maths is checked against the published RFC 6238 test vectors; a code (or backup code) works only once; wrong codes lock the account like wrong passwords; forged, expired or wrong-purpose challenge tokens are refused; roles that must use it can use nothing else until it is on (`server/tests/twoFactor.test.js`).
- **Audit trail is append-only** and records changes, sign-ins, refused attempts and downloads (never request contents).

## Controls in place

| Area | Control |
|---|---|
| Passwords | bcrypt (work factor 12 in production); account lockout after repeated failures; per-address limits on sign-in attempts. |
| Two-factor | Authenticator-app codes (TOTP) after the password. Required for super admins, admins, accountants and HR managers in production, optional for everyone else. Secrets are encrypted with AES-256-GCM using `TWO_FACTOR_KEY`; ten single-use backup codes are stored only as hashes; an administrator can reset it for someone who lost their phone (this signs them out everywhere and is recorded in the audit trail). |
| Sessions | Short-lived access token (15 min) held in memory only; refresh token in an `httpOnly`, `Secure`, `SameSite=Lax` cookie scoped to `/api/auth`, stored hashed, rotated on every use, capped at 10 devices. Signing algorithm pinned to HS256. |
| Authorisation | Enforced on the server for every route and again per record (a parent only ever sees their own children; a house parent only their own house, and so on). The UI hiding a button is never the control. |
| Input | Every write is validated with a schema; Mongo operators are stripped from input; duplicate query parameters collapsed; request bodies limited to 1 MB; uploads limited by type, size and file signature. |
| Output | Server-rendered public pages escape everything; editors' formatting is limited to bold, italic, lists and `https` links, so no markup can be injected. CSV exports guard against spreadsheet formulas. |
| Transport and headers | HTTPS required in production (server refuses an `http://` `CLIENT_URL`); `helmet` on the API; the portal's nginx sends a strict Content Security Policy, HSTS, `X-Frame-Options: DENY`, `Permissions-Policy` and `nosniff`. |
| Uploads | Spreadsheets for import (.xlsx, CSV) are size-limited, and Excel files are opened by a small purpose-built reader with hard limits on unpacked size, entries and rows, and no XML parser (so no external-entity or zip-bomb tricks). Website photos accept only JPEG, PNG and WebP, identified from their real bytes (never the claimed type or name), with SVG refused because it can carry scripts; sizes are capped, hidden location data is stripped in the browser, and photos are served with `nosniff`. |
| WhatsApp | Opt-in only: a person must tick the consent box (tied to their number) and choose topics; consent is withdrawn with one tap or by replying STOP. Messages use one fixed, Meta-approved template, so no free-form personal data is pushed. Webhook calls must carry Meta's HMAC-SHA256 signature. Consent changes are recorded in the audit trail. |
| Payments | Paystack webhooks are verified with HMAC-SHA512 over the raw body; amounts are re-checked server-side; a gateway reference can only be recorded once. |
| Privacy (NDPA) | Data export for any person; erasure requests that anonymise while keeping legally required records; sensitive health data restricted by role. |
| Secrets | Weak or equal secrets stop the server starting in production; passwords, tokens, cookies and payment signatures are redacted from logs. |
| Supply chain | `npm audit` clean (no known vulnerabilities in production dependencies at review time), weekly Dependabot updates, CodeQL scanning on every change and weekly. |
| Installable app | The service worker (`client/public/sw.js`) caches only the app's own files (scripts, styles, fonts, icons). It never stores anything from the API, so student records, fees and messages are never written to a phone's cache; it ignores other websites entirely. Navigation always tries the network first, so fixes reach users at once. |
| Availability | Rate limits count signed-in people individually (so a school's shared internet address is not throttled as one user); request, header and keep-alive timeouts; graceful shutdown; readiness endpoint for load balancers. |

## Known trade-offs and things to watch

- **Registration reveals whether an email is already registered** ("an account with this email already exists"). Hiding it would make sign-up confusing for parents; sign-in and password reset do not reveal it. Rate limits slow enumeration.
- **Rate limits and caches are per server instance.** Fine for one school; use a shared store if you scale to many instances.
- **Website photos are public by design** and kept in the database (not the private file store). The server doesn't re-encode them, so it relies on the checks above rather than on cleaning the image itself.
- **Two-factor uses authenticator apps only** (no SMS codes, which can be intercepted). Principals and teachers may turn it on but are not required to.
- **Payroll and tax settings** reflect our reading of current Nigerian rules and must be confirmed by the school's accountant before the first payroll.
- **Offline registers are kept on the teacher's device.** Teachers and form tutors get today's class lists and any unsent registers stored in the browser (IndexedDB), refreshed within 36 hours, plus a remembered name and role that lets the app open offline for up to 12 hours. All of it is wiped at sign-out. The service worker still never caches API responses. On shared devices, teachers should sign out, and browsers should not be shared between people.
- **A penetration test by an independent party** is advisable before launch. Automated tests and this review do not replace one.

## Operating the security controls

- Keep Dependabot and the Security workflow enabled; act on CodeQL alerts within a week.
- Rotate `JWT_*` secrets if they may have leaked (everyone is signed out, which is expected).
- Review the **Audit trail** for refused attempts and unusual sign-ins monthly.
- Remove staff accounts the day people leave (deactivate; do not delete, so history stays intact).
