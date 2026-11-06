# Deployment and operations runbook

How to put the platform live, keep it healthy, and recover when something goes wrong.

## 1. What runs where

| Piece | What it is | Suggested address |
|---|---|---|
| **API + public website** | One Node 22 service (`server/`). Serves `/api/*` and the public website pages (`/`, `/about`, `/news`, `/contact`, `/sitemap.xml`). | `www.yourschool.ng` (public) and `api.yourschool.ng` can both point at it |
| **Portal** | The React app, static files behind nginx (`client/`). | `portal.yourschool.ng` |
| **Database** | MongoDB 7 **replica set** (required for transactions). MongoDB Atlas is the easiest managed option. | |
| **Files** | Cloudinary (private/authenticated uploads). | |
| **Email / SMS / card payments** | Resend / Termii / Paystack. | |

The API is stateless, so you can run more than one copy behind a load balancer. Background jobs (emails, SMS, reminders) are safe on every copy because each job is claimed atomically.

## 2. Environment variables

Copy `server/.env.example` and `client/.env.example`. The server refuses to start in production if a secret is weak, the two JWT secrets are equal, or `CLIENT_URL` is not `https://`.

| Variable | Where | Notes |
|---|---|---|
| `MONGO_URI` | server | Include `?replicaSet=...` (Atlas gives the right string). |
| `TWO_FACTOR_KEY` | server | Random string, 32+ characters, **separate from the JWT secrets**. Encrypts everyone's authenticator secrets; required in production. Keep it safe: if it is lost, people must set two-factor up again. |
| `TWO_FACTOR_ENFORCEMENT` | server | `required` (default in production): admins, accountants and HR must set up two-factor before using anything else. `optional`: everyone may choose. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | server | Two different random strings, 32+ characters. `openssl rand -hex 48` |
| `CLIENT_URL` | server | The portal's address, `https://portal.yourschool.ng`. Used for CORS, cookies and email links. |
| `PUBLIC_SITE_URL` | server | The public website's address, for canonical links and the sitemap. |
| `TRUST_PROXY` | server | `1` when behind one proxy/load balancer, so rate limits and logs see real visitor addresses. |
| `RESEND_API_KEY`, `EMAIL_FROM` | server | Verify your sending domain in Resend first. |
| `CLOUDINARY_URL` | server | Without it files go to local disk, which is lost on redeploy. |
| `PAYSTACK_SECRET_KEY` | server | Then set the webhook URL (section 4). |
| `SMS_DRIVER=termii`, `TERMII_API_KEY`, `TERMII_SENDER_ID` | server | Sender ID needs Termii approval, which takes days: start early. |
| `API_RATE_LIMIT_MAX`, `API_ANON_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX` | server | Defaults are sized for a school sharing one internet address. |
| `VITE_API_URL` | client (build time) | `https://api.yourschool.ng/api` |
| `VITE_PUBLIC_SITE_URL` | client (build time) | `https://www.yourschool.ng` |

## 3. First deployment checklist

1. **Back up the database** (section 6), even if it is empty. Migrations run automatically when the server starts.
2. Build and start the API (`docker build ./server`), wait for `GET /api/health/ready` to return `200`.
3. Create the first administrator (they will be asked to set up two-factor sign-in at first login, so have their phone ready): `npm run create-admin -- --email head@yourschool.ng --first Ada --last Obi` (run it inside the server container). It prints a one-time password; change it at first sign-in.
4. Build the portal with `VITE_API_URL` set, and serve it over HTTPS.
5. Sign in, then open **Settings** and set the school name, address, phone, email, academic year and terms, grading bands, and fee structures.
6. **Payroll rates:** have the school's accountant confirm the tax, pension and housing-fund settings and save them. They are marked "unconfirmed" until then.
7. **Bring in your existing people:** open **Import**, download the template, paste in the school's student and guardian list (and staff), and import. Rows with problems are explained and skipped, people already added are recognised, and you get a sign-in sheet to hand out (guardians and staff are emailed an invitation when email is configured). The file can be Excel (.xlsx) or CSV. Import in batches of up to 500 rows; large files are saved a few rows at a time with a progress bar.
8. Open **Website** and review the default wording, then add contact details and the first news post. In **Photos**, add a photo of the school for the front page and others for the gallery (photos are made web-ready automatically in the browser and kept in the database, so a full 150-photo library is only tens of megabytes; they are public, so only upload what you would print).
9. Place a test online payment with Paystack's test keys before switching to live keys.
10. Point DNS at the services and confirm the padlock on every address.

## 4. Third-party setup

- **Paystack:** Dashboard → Settings → API Keys & Webhooks. Webhook URL: `https://api.yourschool.ng/api/webhooks/paystack`. Events are verified by signature, so the URL itself is not secret.
- **Resend:** add and verify the sending domain (DNS records), then set `EMAIL_FROM`.
- **Termii:** register the sender ID and wait for approval. Until then use `SMS_DRIVER=log`.
- **Cloudinary:** nothing special; files are stored as authenticated assets.

### WhatsApp (optional, recommended for Nigeria)

Most parents use WhatsApp more than email or SMS. The platform sends notifications through Meta's official WhatsApp Business Cloud API, **only to people who ticked the opt-in box** in their notification settings and picked the topics (everything else stays as before).

1. In [Meta Business Suite](https://business.facebook.com), verify the school's business, then create a **WhatsApp Business app** at developers.facebook.com and add a **phone number** for the school (a number not already on a personal WhatsApp account).
2. Create a **message template** named `school_update`, category **Utility**, language **English**, with exactly this body (three fill-ins):

   ```
   {{1}}

   {{2}}

   {{3}}
   ```

   Meta usually approves a plain utility template like this within minutes to a day. The platform fills {{1}} with the headline, {{2}} with the details and {{3}} with the school's name.
3. Set the server variables: `WHATSAPP_DRIVER=meta`, `WHATSAPP_ACCESS_TOKEN` (a permanent System User token, not the 24-hour test one), `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` (App settings, Basic), and `WHATSAPP_VERIFY_TOKEN` (a long random string you choose).
4. In the app's WhatsApp, Configuration, set the webhook URL to `https://api.yourschool.ng/api/webhooks/whatsapp`, the verify token to the same string, and subscribe to **messages**. This is how delivery receipts and **STOP** replies reach the platform (a STOP reply switches that person's WhatsApp messages off and sends a confirmation).
5. Test with your own number first: opt in under **Notifications, Preferences**, switch on a topic, and trigger it.

Costs and rules to know: Meta charges per message (utility templates cost a small amount per message, billed through Meta, and the first 1,000 service conversations a month are free); only people who opted in are messaged; a number that is not on WhatsApp simply fails and is recorded in the outbox. WhatsApp complements email and SMS, it doesn't replace them.

## 5. Monitoring

- **Uptime monitor** (UptimeRobot, Better Stack, etc.): check `GET /api/health/ready` every minute. It returns `503` if the database is unreachable. Alert by SMS or WhatsApp, not only email.
- **Logs:** the API writes structured JSON to standard output. Ship them to your host's log viewer. Passwords, tokens, cookies and payment signatures are redacted.
- **Look for** `[auth] refresh token reuse detected` (possible stolen session), `[outbox] ... failed` (emails or SMS not sending), `[error]` entries, and a growing outbox.
- **Audit trail:** the in-app **Audit trail** page shows who changed what, including refused attempts and failed sign-ins.
- **Weekly:** read the Security workflow's results in GitHub, and merge Dependabot's pull requests.

## 6. Backups and recovery

- **Atlas:** turn on **Continuous Cloud Backup** (point-in-time recovery). Do this first.
- **Spare copy:** `sh server/scripts/backup.sh` (or `npm run backup`) writes a compressed archive and prunes copies older than 30 days. Schedule it nightly and **copy the files off the server**.
- **Restore drill (do it once before launch, then every term):** restore the latest backup into an empty *staging* database with `mongorestore --uri="$STAGING_URI" --archive=FILE --gzip --drop`, start the API against it, sign in, and open a student, an invoice and a result. A backup you have never restored is a hope, not a backup.
- **Uploaded files** live in Cloudinary, which keeps its own redundancy. Export them yearly if the school needs an offline copy.
- **Recovery targets** to agree with the school: lose at most 24 hours of data (nightly backups) or minutes (Atlas continuous backup); be back within a few hours.

## 7. Releasing and rolling back

1. Every pull request runs lint, all tests, a production build, a dependency audit, a security scan and a check that both Docker images build. Do not merge on red.
2. Deploy the API first, wait for `/api/health/ready`, then the portal. The server drains in-flight requests on `SIGTERM`, so deploys do not interrupt a payment.
3. Rollback: redeploy the previous image. Migrations are additive and safe to leave in place. If a release changed data in a way you must undo, restore from backup into staging first and compare.
4. After each release, run the load test against **staging** (section 8).

## 8. Load testing

```bash
cd server
LOAD_URL=https://staging.yourschool.ng LOAD_EMAIL=admin@yourschool.ng LOAD_PASSWORD='...' \
  npm run loadtest -- --connections 50 --seconds 20
```

It signs in, then hits the public pages, dashboard, insights, student list, notifications and finance summary with many simultaneous users, and fails if any page errors or is slower than its budget. **Never point it at production.**

Reference run on a developer laptop (single API process, in-memory database, 1,200 students, 50,000 attendance marks, 25 simultaneous users): every page within budget; dashboard 410 requests/second (p95 73 ms), public home page 360 requests/second (p95 80 ms). A real database adds network time, so expect to re-run it on staging.

## 9. Installable app (PWA)

The portal can be installed to a phone or computer's home screen (Chrome and Edge on Android and desktop show an **Install** button; on iPhone, Safari's Share menu, then Add to Home Screen). Once opened online, it also opens with no signal, showing an offline notice instead of an error. Data is never kept offline (see `docs/SECURITY.md`).

- It needs HTTPS (already required) and the portal's nginx config, which serves `sw.js` and the manifest uncached so updates reach people.
- To change the installed icon, edit `client/public/favicon.svg` and regenerate the PNGs in `client/public/icons/`.
- If an update ever misbehaves, bump the cache names (`ih-shell-v1`, `ih-assets-v1`) in `client/public/sw.js`; old caches are deleted automatically when the new worker activates.

### Taking registers offline

Teachers and form tutors can open the installed app with no signal, take today's registers, and have them sent automatically when the connection returns. Nothing to configure.

- **What is kept on the device:** today's class lists and any unsent registers (browser storage), refreshed every 20 minutes while online and valid for 36 hours, plus the teacher's name and role so the app can open offline for up to 12 hours. Wiped at sign-out.
- **What is never cached:** API responses. The service worker still caches only the app shell.
- **Conflicts:** if the office changed a mark while the teacher was offline, it is not overwritten. The teacher sees both and chooses "Use my marks" or "Keep theirs".
- **Tell teachers:** open the app once online each morning so the day's lists are saved, and sign out on shared devices.

## 10. Setting up for another country

The platform was built for Nigeria and is the default, but one setting changes how everything is written for a school elsewhere. Set these on the **server** before first start:

| Variable | Example | What it controls |
|---|---|---|
| `SCHOOL_COUNTRY` | `GH`, `KE`, `ZA`, `GB`, `US` | Phone number rules (local formats such as `024 412 3456` or `07911 123456` are understood), the public website's language tag, and the bank-account format (10 digits only in Nigeria; elsewhere account numbers and IBANs are accepted). |
| `SCHOOL_LOCALE` | `en-GB` | How dates and numbers are written. Defaults to English as written in that country (`en-US` puts the month first); set `en-GB` for day-first anywhere. |
| `DEFAULT_TIMEZONE` | `Africa/Accra`, `Europe/London` | The school's clock for attendance dates, reminders (never sent at night), timetables and calendar feeds. |
| `DEFAULT_CURRENCY` | `GHS`, `GBP`, `USD` | The currency a new installation starts with (administrators can change it later in Settings). Money is shown in the local style with the right symbol. |

What follows automatically: every screen, PDF receipt and statement, email, text message and the public website use the same profile. Grading scales include IB (1 to 7), UK GCSE (9 to 1) and A-level, American letter grades, Cambridge IGCSE, WAEC, and the Nigerian A to F, each editable.

**Things to do differently outside Nigeria**

- **Payroll:** the tax bands, pension and housing-fund rates start as Nigerian figures. The screen says so and asks you to replace every figure (set anything that doesn't apply to 0) and have your accountant confirm them. We have not built other countries' tax tables, because wrong tax figures are worse than none.
- **Online card payments:** Paystack works for schools in Nigeria, Ghana, South Africa and Kenya. Elsewhere, leave `PAYSTACK_SECRET_KEY` unset: online payment is then simply switched off, and cash, transfer and cheque payments are recorded as usual. Another gateway (such as Stripe) would need to be added.
- **Text messages:** set `SMS_DRIVER=twilio` with `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (a Twilio number, or a sender name your country allows). `termii` is the cheaper local route in Nigeria. WhatsApp and email work worldwide.
- **Language:** the interface is in English. It does not yet translate into other languages.
- **Data protection:** the privacy tools (data export and erasure) follow the Nigerian Data Protection Act. Other laws (GDPR, POPIA, and so on) are similar in spirit, but have your legal adviser check the wording and retention periods for your country.

## 11. Scaling notes

- The API is stateless: add instances behind a load balancer when CPU stays high. Set `TRUST_PROXY` to the number of proxies in front.
- Rate-limit counters and the summary caches are per instance. That is correct for a single school. If you run many instances and want exact shared limits, move the rate limiter to a Redis store.
- Database indexes for the hot queries are enforced by `server/tests/indexes.test.js`; if a change makes one of them scan a whole collection, the build fails.
- Notifications are kept 180 days and email/SMS history 90 days (automatic expiry). The audit trail is kept indefinitely by design.

## 12. When something goes wrong

| Symptom | First checks |
|---|---|
| Everyone gets errors | `/api/health/ready`; database status and connection string; recent deploy. |
| Nobody can sign in | Clock skew on the server; `JWT_*` secrets changed (this signs everyone out, which is expected); rate limit headers. |
| Emails/SMS not arriving | Outbox failures in the logs; Resend domain verification; Termii sender ID approval; `SMS_DRIVER`. |
| Online payment shows pending | Paystack webhook URL and secret key; the **Online payments** page lists items needing review. |
| Slow pages | Run the load test on staging; look for a new query that scans a collection (the index test should have caught it); check database CPU. |
| Someone lost their phone | An administrator opens **Security → Help someone who lost their phone** and resets their two-factor (after checking it is really them). They set it up again at next sign-in. |
| Suspected account misuse | **Audit trail** page; deactivate the account (this stops its access immediately); change the password; check for `refresh token reuse` log entries. |
