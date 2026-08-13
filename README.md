# Ivory Hall International School — Platform

A full-stack school management platform (public site + SIMS + portals).

## Structure
```
school-platform/
  server/     Express + MongoDB (Mongoose) API
  client/     React + Vite + Tailwind frontend
  PROJECT_STATE.md   <-- living build log. Read this first if resuming work.
```

## Local setup

### 1. Database
You need a MongoDB instance. Easiest options:
- Free cluster at https://www.mongodb.com/cloud/atlas (recommended if you don't want to install anything)
- Or local: `docker run -d -p 27017:27017 --name school-mongo mongo:7`

### 2. Backend
```
cd server
cp .env.example .env   # fill in MONGO_URI, JWT secrets
npm install
npm run dev             # http://localhost:5000
```

### 3. Frontend
```
cd client
npm install
npm run dev              # http://localhost:5173
```

### 4. Demo accounts (seeded)
See PROJECT_STATE.md → "Demo accounts" once the seed script has been built (Phase 1 doesn't include seeding yet).

## Deployment (planned, not yet configured)
- API: Render / Railway / Fly.io (Node host) + MongoDB Atlas
- Frontend: Vercel / Netlify
- File storage: Cloudinary (planned)
- Payments: Paystack/Stripe (planned)
