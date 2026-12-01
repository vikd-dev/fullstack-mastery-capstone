// Smoke load test: is the hot read path fast enough, with zero errors, under light load?
// It is NOT a capacity test. Run it against a running stack:  pnpm load
import autocannon from 'autocannon';

const API = process.env.API_URL ?? 'http://127.0.0.1:3700';
const EMAIL = process.env.LOAD_EMAIL ?? 'owner@example.com';
const PASSWORD = process.env.LOAD_PASSWORD ?? 'taskflow-demo-pass'; // seed demo password
const DURATION = Number(process.env.LOAD_SECONDS ?? 10);
const P99_BUDGET_MS = Number(process.env.LOAD_P99_MS ?? 250);

const login = await fetch(`${API}/auth/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: 'http://localhost:5700' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
if (!login.ok) throw new Error(`login failed: ${login.status}. Did you run pnpm seed?`);
const cookie = login.headers.getSetCookie()[0]!.split(';')[0]!;
const me = (await login.json()) as { memberships: { orgId: string }[] };
const orgId = me.memberships[0]!.orgId;
const projects = (await (
  await fetch(`${API}/orgs/${orgId}/projects`, { headers: { cookie } })
).json()) as { items: { id: string }[] };
const path = `/orgs/${orgId}/projects/${projects.items[0]!.id}/tasks?limit=50`;

console.log(`GET ${path}  for ${DURATION}s with 10 connections`);
const result = await autocannon({
  url: `${API}${path}`,
  headers: { cookie },
  connections: 10,
  duration: DURATION,
});

const summary = {
  requests: result.requests.total,
  rps: Math.round(result.requests.average),
  p50_ms: result.latency.p50,
  p99_ms: result.latency.p99,
  errors: result.errors,
  non2xx: result.non2xx,
};
console.table(summary);

const ok = summary.errors === 0 && summary.non2xx === 0 && summary.p99_ms <= P99_BUDGET_MS;
console.log(ok ? 'PASS' : `FAIL (budget: p99 <= ${P99_BUDGET_MS} ms, zero errors)`);
process.exit(ok ? 0 : 1);
