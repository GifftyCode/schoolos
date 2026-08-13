# PROJECT STATE — Ivory Hall School Platform

Last updated: Feature 1 (Authentication) complete.
Working directory in the build environment: `/home/claude/school-platform`
Git: initialized, 1 commit so far (`git log --oneline` to see history).

## How to resume this project (fresh chat or Claude Code)

1. Download/clone the repo (see "How to get this code" below).
2. Read this whole file before touching anything.
3. Tell Claude: "Continue the Ivory Hall school platform. Read PROJECT_STATE.md
   and pick up at the next unbuilt feature." Paste this file if it can't read it directly.
4. We build **one feature at a time**, commit it, update this file, then move on —
   never a giant multi-feature dump.

## How to get this code out of this chat environment

Ask Claude (in this chat) to zip `/home/claude/school-platform` (excluding
node_modules) and present it via `present_files` — you'll get a download link.
Unzip locally, `git log` will show real commit history, then:
```
git remote add origin <your-empty-github-repo-url>
git push -u origin main
```

## Stack (confirmed, do not change without discussion)

- **Backend:** Node.js, Express, MongoDB + Mongoose, JWT auth (access token
  in memory on client / refresh token in httpOnly cookie), bcryptjs, zod validation, helmet, cors, express-rate-limit.
- **Frontend:** React 19 + Vite, React Router v6, Tailwind CSS 3, axios,
  lucide-react icons. TanStack Query / React Hook Form / Recharts NOT yet
  added — will be pulled in when a feature actually needs them (e.g. React
  Hook Form when we build the longer Admissions application form).
- **Design tokens:** navy (#0a1220–#eef1f5 scale), ivory (#fdfcfa/#faf7f1),
  champagne accent (#b8965a, used sparingly), Fraunces (display) + Inter (body).
  Defined in `client/tailwind.config.js`.

## What's built (Feature 1: Authentication) ✅

**Backend** (`server/`)
- `models/User.js` — core identity for all roles (password hashed via bcrypt pre-save hook)
- `utils/roles.js` — single source of truth for the 13 roles
- `utils/tokens.js` — JWT sign/verify, refresh token hashing (sha256, never store raw)
- `middleware/auth.js` — `protect` (verifies access token, loads req.user) + `authorize(...roles)`
- `middleware/validate.js` — generic zod-schema middleware, reused by every future module
- `middleware/errorHandler.js` — centralized error shape, handles Mongoose/JWT error types
- `controllers/authController.js` + `routes/authRoutes.js` — register (parent-only
  self-signup), login, refresh (rotates token), logout, me, change-password
- Rate limiting on login/register (20 req/15min)
- `app.js` / `server.js` — helmet, cors (credentials), cookie-parser, health check at `/api/health`
- Verified: `npm install` succeeds, all files pass `node --check` syntax validation.
- **NOT yet verified: a live request against a real MongoDB** — do this first when you
  run it locally (see "Your first local run" below). This is the most important
  thing to test before we build on top of it.

**Frontend** (`client/`)
- `api/axios.js` — access token kept in memory only (XSS-safe), auto-refreshes
  on 401 via httpOnly cookie, dedupes concurrent refresh calls
- `api/authApi.js`, `context/AuthContext.jsx` — silent session resume on page load
- `routes/ProtectedRoute.jsx` — handles booting/unauthenticated/wrong-role states
- `utils/navConfig.js` — role → sidebar nav map (per spec §44), extend this when
  adding each new module's route
- `components/ui/` — Button, TextField, Alert (reusable across all future forms)
- `components/layout/` — Sidebar, Topbar (user menu, logout)
- `layouts/AuthLayout.jsx`, `layouts/DashboardLayout.jsx`
- `pages/auth/LoginPage.jsx`, `RegisterPage.jsx` — real forms, wired to backend
- `pages/dashboard/DashboardHome.jsx` — shows only real account data, **deliberately
  has no fake stat cards** (per project rule: never hardcode metrics)
- Verified: `npm run build` succeeds with no errors.

## What's explicitly NOT built yet

Everything else in the original spec. In particular, next up, in order:

1. **School Settings model + seed script** (school name, currency, academic year/terms) —
   small but almost every later module reads from this, so it goes first.
2. **Admin-created users**: Staff/Teacher/Student creation flow (currently only
   parent self-registration exists — admins need to create everyone else).
3. **Public marketing website** (Phase 2 in the original plan) — can be built in
   parallel any time since it doesn't depend on the dashboard.
4. **Admissions workflow** (application → review → interview → offer → enrollment).
5. Students/Classes/Subjects/Academic Year/Term core academic models.
6. Attendance, Assignments, Assessments, Results, Report cards.
7. Finance: fee structures, invoices, payments, receipts.
8. Communications, Notifications, Events, Calendar.
9. Library, Transport, Boarding, Inventory, HR/Leave.
10. Reporting/Analytics, Audit logs, System Settings UI, security hardening pass.

We're following this order roughly, but will resequence if you have a business
reason to prioritize differently (e.g. you need Admissions live before anything else).

## Demo/seed accounts

None yet — no seed script exists. Will be added alongside the School Settings
model (next feature), since seeding needs at least one academic year/term to
attach sample students/classes to meaningfully.

## Your first local run (do this before we add Feature 2)

```
# 1. Get a MongoDB connection string (MongoDB Atlas free tier is easiest)
# 2. Backend
cd server
cp .env.example .env      # paste your MONGO_URI, set real JWT secrets
npm install
npm run dev                # should print "[db] connected" and "[server] listening..."

# 3. In a second terminal
cd client
cp .env.example .env
npm install
npm run dev                 # http://localhost:5173

# 4. In the browser: go to /register, create a parent account, confirm you land on /dashboard
#    Refresh the page — you should stay logged in (tests the refresh-token flow)
#    Log out, log back in via /login
```

If anything fails here, tell Claude the exact error before we build Feature 2 —
auth is the foundation everything else sits on.

## Known simplifications to revisit later

- No email verification flow yet (field exists on User model, unused).
- No forgot-password flow yet (fields exist on User model, unused).
- Register endpoint hardcodes role to `parent`; admin-created-user flow (Feature 2/3)
  will be the real way other roles get created.
- No automated tests yet — will introduce alongside the first module that has
  meaningful business logic to protect (likely Finance or Admissions).
