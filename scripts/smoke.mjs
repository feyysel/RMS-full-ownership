#!/usr/bin/env node

const base = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(`      ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

async function expectStatus(path, expected, init) {
  const res = await fetch(`${base}${path}`, init);
  if (res.status !== expected) {
    const body = await res.text().catch(() => "");
    throw new Error(`${path} expected ${expected}, got ${res.status}. Body: ${body.slice(0, 200)}`);
  }
}

await check("health endpoint responds", async () => {
  const res = await fetch(`${base}/api/health`);
  if (![200, 503].includes(res.status)) throw new Error(`unexpected status ${res.status}`);
  const body = await res.json();
  if (typeof body?.ok !== "boolean" || !body?.ts) throw new Error("invalid health payload");
});

await check("protected app route redirects/blocks unauthenticated access", async () => {
  const res = await fetch(`${base}/app`, { redirect: "manual" });
  if (![302, 307, 308, 401].includes(res.status)) throw new Error(`expected redirect/auth block, got ${res.status}`);
});

await check("public menu requires code", async () => {
  await expectStatus("/api/public/menu", 400);
});

await check("login rejects bad payload", async () => {
  await expectStatus("/api/auth/login", 400, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
});

await check("table orders requires code", async () => {
  await expectStatus("/api/orders/table", 400);
});

console.log(process.exitCode ? "Smoke test failed." : "Smoke test passed.");
