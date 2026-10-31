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

### 4. First admin
```
cd server
npm run create-admin -- --email you@school.ng --first Ada --last Obi
```

### 5. Quality checks
```
npm install            # root: installs Prettier
npm run lint           # ESLint (server) + oxlint (client)
npm run format         # Prettier; `format:check` is what CI runs
npm test               # server tests (in-memory MongoDB replica set; first run downloads mongod)
```

### Or run everything with Docker
```
docker compose up --build    # client :8080, API :5000, MongoDB replica set :27017
```

## Deployment (planned, not yet configured)
- API: Render / Railway / Fly.io (Node host) + MongoDB Atlas
- Frontend: Vercel / Netlify
- File storage: Cloudinary (set CLOUDINARY_URL; local disk otherwise, dev only)
- Email: Resend (set RESEND_API_KEY and a verified EMAIL_FROM domain)
- Payments: Paystack (planned)
- CI: GitHub Actions (.github/workflows/ci.yml) runs lint, tests, build, format check, audit
