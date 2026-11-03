// A small, dependency-free load test: signs in, then hits the pages that matter with many people at once and reports
// how long they took. Point it at a STAGING copy of the system (never production) with realistic data.
//
//   LOAD_URL=https://staging.yourschool.ng LOAD_EMAIL=admin@school.ng LOAD_PASSWORD='...' npm run loadtest
//   npm run loadtest -- --connections 50 --seconds 20
//
// It exits with a failure if any scenario has errors or is slower than its budget, so it can gate a release.
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const BASE = (process.env.LOAD_URL || "http://localhost:5000").replace(/\/$/, "");
const CONNECTIONS = Number(arg("connections", 25));
const SECONDS = Number(arg("seconds", 10));

async function login() {
  const email = process.env.LOAD_EMAIL, password = process.env.LOAD_PASSWORD;
  if (!email || !password) return null;
  const res = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (!res.ok) throw new Error(`Login failed (${res.status}). Check LOAD_EMAIL and LOAD_PASSWORD.`);
  return (await res.json()).data.accessToken;
}

// p95 budgets in milliseconds: what a person on a good connection should barely notice.
const SCENARIOS = [
  { name: "Public home page", path: "/", budget: 150 },
  { name: "Public news list", path: "/news", budget: 150 },
  { name: "Readiness check", path: "/api/health/ready", budget: 50 },
  { name: "Dashboard home", path: "/api/dashboard", auth: true, budget: 400 },
  { name: "Insights (analytics)", path: "/api/analytics?days=90", auth: true, budget: 500 },
  { name: "Students list", path: "/api/students?limit=50", auth: true, budget: 300 },
  { name: "Notifications", path: "/api/notifications", auth: true, budget: 200 },
  { name: "Finance summary", path: "/api/finance/summary", auth: true, budget: 400 },
];

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;

async function run(s, token) {
  const lat = [];
  let errors = 0, bytes = 0;
  const stopAt = Date.now() + SECONDS * 1000;
  const headers = s.auth ? { authorization: `Bearer ${token}` } : {};
  await Promise.all(Array.from({ length: CONNECTIONS }, async () => {
    while (Date.now() < stopAt) {
      const t = performance.now();
      try {
        const res = await fetch(BASE + s.path, { headers });
        bytes += (await res.arrayBuffer()).byteLength;
        if (res.status >= 400) errors++;
      } catch { errors++; }
      lat.push(performance.now() - t);
    }
  }));
  lat.sort((a, b) => a - b);
  return { name: s.name, requests: lat.length, perSecond: Math.round(lat.length / SECONDS), p50: Math.round(pct(lat, 50)), p95: Math.round(pct(lat, 95)), p99: Math.round(pct(lat, 99)), errors, kb: Math.round(bytes / lat.length / 1024 * 10) / 10, budget: s.budget };
}

const token = await login();
console.log(`Load test: ${CONNECTIONS} simultaneous users for ${SECONDS}s per page against ${BASE}${token ? "" : " (no login: private pages skipped)"}\n`);
const rows = [];
for (const s of SCENARIOS) {
  if (s.auth && !token) continue;
  rows.push(await run(s, token));
}
console.table(rows.map((r) => ({ Page: r.name, "Req/s": r.perSecond, "p50 ms": r.p50, "p95 ms": r.p95, "p99 ms": r.p99, "Budget p95": r.budget, Errors: r.errors, "KB each": r.kb, Result: r.errors === 0 && r.p95 <= r.budget ? "pass" : "FAIL" })));
const failed = rows.filter((r) => r.errors > 0 || r.p95 > r.budget);
if (failed.length) { console.error(`\n${failed.length} page(s) outside budget: ${failed.map((r) => r.name).join(", ")}`); process.exit(1); }
console.log("\nAll pages within budget.");
