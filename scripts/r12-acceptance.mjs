#!/usr/bin/env node
// node scripts/r12-acceptance.mjs — public GET only. No .env or credentials.
// Authorized isolated runners can supply scoped clients to exercise() separately.
import fs from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const DOMAINS = Object.freeze({
  infra: { weight: 10, title: "Production Infrastructure & SSR" },
  auth: { weight: 10, title: "Authentication & Identity" },
  trial: { weight: 8, title: "Trial Lifecycle" },
  firewall: { weight: 8, title: "AI Firewall" },
  risk: { weight: 8, title: "Risk Engine" },
  gate: { weight: 8, title: "Human Gate" },
  ledger: { weight: 8, title: "Ledger" },
  chat: { weight: 8, title: "Secure Chat" },
  kernel: { weight: 8, title: "AIGAS Kernel" },
  security: { weight: 10, title: "Security & Privacy" },
  seo: { weight: 4, title: "SEO & Indexability" },
  uiux: { weight: 4, title: "UI/UX & Accessibility" },
  perf: { weight: 4, title: "Performance & Reliability" },
  ops: { weight: 2, title: "Observability & Commercial Readiness" },
});

const groups = {
  infra: [
    "HTTPS home",
    "Canonical www redirect",
    "Health JSON",
    "Readiness with release and dependencies",
    "Unknown path",
    "Public lab HTML",
    "Private 404 no-store",
    "Tested release on origin",
    "Rollback rehearsal",
  ],
  auth: [
    "Sign-in cookie",
    "Session token",
    "Private workspace",
    "Profile and settings",
    "Seven private routes",
    "Signup and real email OTP including negatives",
    "Google OAuth",
    "Reset password and revoke session",
    "Sign out, sign in and restore",
  ],
  trial: [
    "Trial state",
    "48 hour window",
    "Repeat start preserves tenant, expiry and quotas",
    "Expired trial rejects product access",
    "100 units per product at start",
    "Concurrent quota and retry isolation",
    "Revocation",
  ],
  firewall: [
    "Rules",
    "Enforced policy with version",
    "Allow benign and deny malicious",
    "Reopen decision and evidence",
  ],
  risk: [
    "Assets",
    "Assessment and treatment",
    "Create and retrieve matching synthetic asset",
    "Rescore and retrieve history",
  ],
  gate: [
    "Queue",
    "Separate reviewer authority",
    "Create and retrieve request",
    "Approve and reject independent operations with enforcement",
    "Reject duplicate decision",
  ],
  ledger: [
    "Events",
    "Verify chain",
    "Match actor, policy and correlation to fresh event",
    "Search, filter and paginate",
  ],
  chat: [
    "Approved models",
    "Governance on both directions",
    "Live Arabic completion with matching provider receipt",
    "Conversation persistence and deletion",
    "Failure, timeout and cancellation",
  ],
  kernel: [
    "Tenant identity",
    "Five entitlements",
    "Role and memberships",
    "Two active tenants deny reciprocal access",
    "Governed execution through ledger",
  ],
  security: [
    "HTML CSP header",
    "HSTS, nosniff and frame restriction",
    "Guest API denial",
    "Private path validation",
    "Guest write refusal",
    "Session and cache isolation",
    "CSRF, injection and origin controls",
    "No administrative operations for trials",
  ],
  seo: [
    "Sitemap index",
    "Robots sitemap",
    "LLMs headings",
    "Seven Arabic lab entries with canonicals and CTA",
    "Demo redirect",
    "Firewall redirect",
    "All legacy redirects",
    "Sitemap exclusions and internal links",
  ],
  uiux: [
    "Desktop keyboard signup",
    "Tablet signup",
    "Mobile signup",
    "Authenticated controls and accessibility",
  ],
  perf: [
    "Five successful home downloads, median below 800ms",
    "Same origin robots",
    "No transport or 5xx errors in public GET sweep",
  ],
  ops: [
    "Release SHA",
    "Dependency states",
    "GA4 received unique visit event",
    "Request ID on denial",
    "Monitoring and privacy",
  ],
};
const types = {
  availability:
    "I1 I3 I5 I6 A4 A5 T1 F1 R1 G1 L1 C1 K1 K2 K3 S1 S2 S3 O1 O2 P2",
  security: "I7 T4 T7 G2 G5 K4 X1 X2 X3 X4 X5 X6 X7 X8 C2",
  integration: "I4 I8 I9 T6 G4 L3 C3 K5 O3 O4 O5",
  persistence: "A9 F4 R3 R4 G3 C4",
  browser: "U1 U2 U3 U4",
  "end-to-end": "A6 A7 A8",
};
export const plan = Object.freeze(
  Object.entries(groups).flatMap(([domain, titles], i) =>
    titles.map((title, j) => {
      const id = "IATFRGLCKXSUPO"[i] + (j + 1);
      const type =
        Object.keys(types).find((k) => types[k].split(" ").includes(id)) ??
        "functional";
      return Object.freeze({
        id,
        title,
        domain,
        type,
        severity: ["seo", "uiux", "perf", "ops"].includes(domain) ? "P1" : "P0",
      });
    }),
  ),
);
export function score(observations) {
  const results = plan.map((c) => {
    const o = observations[c.id];
    return {
      ...c,
      status:
        typeof o?.pass === "boolean" ? (o.pass ? "PASS" : "FAIL") : "BLOCKED",
      evidence:
        o?.evidence ?? "Requires authorized fixture or independent receipt",
    };
  });
  const pass = results.filter((r) => r.status === "PASS").length;
  const fail = results.filter((r) => r.status === "FAIL").length;
  let points = 0;
  const domains = {};
  for (const [domain, { weight }] of Object.entries(DOMAINS)) {
    const cases = results.filter((r) => r.domain === domain);
    const n = cases.filter((r) => r.status === "PASS").length;
    const earned = (weight * n) / cases.length;
    points += earned;
    domains[domain] = {
      weight,
      pass: n,
      cases: cases.length,
      earned: +earned.toFixed(4),
    };
  }
  const open = (level) =>
    results
      .filter((c) => c.status !== "PASS" && c.severity === level)
      .map((c) => c.id);
  const cases = results.length;
  return {
    results,
    summary: {
      domains,
      cases,
      pass,
      fail,
      blocked: cases - pass - fail,
      score: pass + fail ? +points.toFixed(2) : null,
      coverage: +((100 * (pass + fail)) / cases).toFixed(2),
      openP0: open("P0"),
      openP1: open("P1"),
      verdict: pass === cases && points >= 95 ? "GO" : "NO-GO",
    },
  };
}
// Only use against an isolated loopback instance after verifying its database.
// Credentials stay in process memory and redirects never receive bearer tokens.
export function isolatedClient(base, token) {
  if (
    !/^http:\/\/127\.0\.0\.1:\d+$/.test(base) ||
    !token ||
    new URL(base).origin !== base
  )
    throw new Error("Expected loopback and scoped session");
  return async (path, payload, key) => {
    const url = new URL(path, base);
    if (url.origin !== base || !url.pathname.startsWith("/app/api/"))
      throw new Error("Unexpected API origin or path");
    const headers = { authorization: "Bearer " + token, origin: base };
    if (payload) headers["content-type"] = "application/json";
    if (key) headers["idempotency-key"] = key;
    const response = await fetch(url, {
      method: payload ? "POST" : "GET",
      body: payload ? JSON.stringify(payload) : undefined,
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(90000),
    });
    return { status: response.status, body: await response.json() };
  };
}
// Clients return {status,body} from real HTTP; receipts must come from the
// provider and analytics backends, independently of the app response.
export async function exercise({
  a,
  b,
  expired,
  providerReceipt,
  analyticsReceipt,
  visit,
  modelId,
}) {
  const out = {};
  const check = (id, pass, evidence) =>
    (out[id] = { pass: Boolean(pass), evidence });
  const trial = "/app/api/trial/";
  const home = await a(trial);
  const h = home.body;
  check(
    "T1",
    home.status === 200 && h?.tenantId && h.status === "ACTIVE",
    home.status,
  );
  if (out.T1.pass) {
    const hours = (Date.parse(h.expiresAt) - Date.parse(h.startedAt)) / 36e5;
    check("T2", hours === 48, { hours });
    const quotas = (t) =>
      JSON.stringify(t.products.map((p) => [p.slug, p.remaining]).sort());
    check(
      "T5",
      h.products.length === 5 &&
        [
          "firewall",
          "secure-chat",
          "risk-engine",
          "ledger",
          "human-gate",
        ].every((slug) =>
          h.products.some((p) => p.slug === slug && p.remaining === 100),
        ),
      { count: h.products.length },
    );
    const replay = await a(trial, { operation: "start" });
    const after = await a(trial);
    check(
      "T3",
      out.T2.pass &&
        h.products.length === 5 &&
        replay.status === 200 &&
        replay.body?.tenantId === h.tenantId &&
        after.status === 200 &&
        ["tenantId", "startedAt", "expiresAt", "status"].every(
          (k) => h[k] === after.body?.[k],
        ) &&
        quotas(h) === quotas(after.body),
      { replay: replay.status, read: after.status },
    );
    const assets = "/app/api/risk-engine/assets/";
    const name = "Synthetic " + randomUUID();
    const created = await a(
      assets,
      {
        name,
        owner: "Synthetic team",
        purpose: "Public summaries",
        data_classification: "PUBLIC",
        synthetic_data_confirmed: true,
      },
      randomUUID(),
    );
    const id = created.body?.asset?.id;
    const saved = id && (await a(assets + encodeURIComponent(id) + "/"));
    check(
      "R3",
      created.status === 201 &&
        id &&
        saved.status === 200 &&
        saved.body?.asset?.id === id &&
        saved.body.asset.name === name,
      { create: created.status, read: saved?.status },
    );
    if (b) {
      const other = await b(trial);
      const tid = other.body?.tenantId;
      if (
        other.status === 200 &&
        tid &&
        tid !== h.tenantId &&
        other.body.status === "ACTIVE"
      ) {
        const scope = (t) => trial + "?workspace=" + encodeURIComponent(t);
        const x = await a(scope(tid)),
          y = await b(scope(h.tenantId));
        check(
          "K4",
          [x, y].every((r) => r.status === 403 && !r.body?.tenantId),
          { a: x.status, b: y.status },
        );
      }
    }
  }
  if (expired) {
    const r = await expired(trial),
      e = r.body;
    if (
      r.status === 200 &&
      e?.tenantId &&
      e.status === "EXPIRED" &&
      Date.parse(e.serverTime) >= Date.parse(e.expiresAt)
    ) {
      const denied = await expired(
        trial + "?workspace=" + encodeURIComponent(e.tenantId),
        { operation: "open", product: "firewall" },
      );
      check(
        "T4",
        denied.status === 403 &&
          denied.body?.code === "TRIAL_UNAVAILABLE" &&
          !denied.body?.href,
        { http: denied.status },
      );
    }
  }
  if (providerReceipt && modelId) {
    const requestId = randomUUID();
    const sent = await a(
      "/app/api/secure-chat/messages/",
      {
        message: "اكتب تحية عربية قصيرة",
        modelId,
        requestId,
        syntheticAcknowledged: true,
      },
      requestId,
    );
    const c = sent.body?.completion,
      p = await providerReceipt(requestId);
    check(
      "C3",
      sent.status === 200 &&
        /[ء-ي]/.test(sent.body?.reply) &&
        c?.mode === "LIVE_APPROVED" &&
        c.outputValidated === true &&
        c.correlationId === requestId &&
        c.requestedModel === modelId &&
        c.outputTokens > 0 &&
        p?.correlationId === requestId &&
        p.outputTokens === c.outputTokens &&
        p.model === modelId,
      { requestId, http: sent.status },
    );
  }
  if (visit && analyticsReceipt) {
    const nonce = randomUUID();
    await visit(nonce);
    const event = await analyticsReceipt(nonce);
    check(
      "O3",
      event?.eventName === "page_view" && event.acceptanceId === nonce,
      { nonce },
    );
  }
  return out;
}
async function probe(base, browser) {
  const out = {},
    statuses = [];
  async function get(path) {
    const start = performance.now();
    try {
      const r = await fetch(new URL(path, base), {
        redirect: "manual",
        signal: AbortSignal.timeout(statuses.length ? 12000 : 60000),
      });
      const body = await r.text();
      statuses.push(r.status);
      let data;
      try {
        data = JSON.parse(body);
      } catch {}
      return {
        status: r.status,
        h: (k) => r.headers.get(k) ?? "",
        body,
        data,
        ms: Math.round(performance.now() - start),
      };
    } catch (error) {
      statuses.push(0);
      return {
        error: error.cause?.code ?? error.name,
        status: 0,
        h: () => "",
        body: "",
      };
    }
  }
  function record(id, r, pass, extra = {}) {
    out[id] = {
      pass: r.status ? Boolean(pass) : undefined,
      evidence: { http: r.status, ...extra },
    };
  }
  const home = await get("/");
  if (!home.status) return { I1: { evidence: { transport: home.error } } };
  record(
    "I1",
    home,
    base.startsWith("https:") &&
      home.status === 200 &&
      /<!DOCTYPE html>/i.test(home.body),
  );
  if (base === "https://brightai.live") {
    const www = await get("https://www.brightai.live/");
    record(
      "I2",
      www,
      [301, 308].includes(www.status) && www.h("location") === base + "/",
    );
  }
  const health = await get("/healthz/"),
    ready = await get("/readyz/");
  const sha = ready.data?.commit,
    d = ready.data?.dependencies;
  record("I3", health, health.status === 200 && health.data?.status === "ok");
  record(
    "O1",
    ready,
    ready.status === 200 &&
      /^[a-f0-9]{40}$/.test(sha) &&
      sha === ready.data?.release?.commit,
    { sha: /^[a-f0-9]{40}$/.test(sha) ? sha : null },
  );
  record(
    "O2",
    ready,
    ready.status === 200 && d?.database === "READY" && d?.auth === "READY",
  );
  record(
    "I4",
    ready,
    out.O1.pass &&
      out.O2.pass &&
      sha === health.data?.commit &&
      ready.data?.release?.consistent === true &&
      d?.portal === "ENABLED",
  );
  const missing = await get("/r12-no-such-path/");
  record("I5", missing, missing.status === 404);
  const deep = await get("/app/lab/firewall/deep/unknown/");
  record(
    "I7",
    deep,
    deep.status === 404 && deep.h("cache-control").includes("no-store"),
  );
  const labs = {};
  for (const slug of [
    "",
    "firewall/",
    "risk-engine/",
    "human-gate/",
    "ledger/",
    "secure-chat/",
    "kernel/",
  ]) {
    const path = "/app/lab/" + slug,
      r = await get(path);
    if (!slug)
      record("I6", r, r.status === 200 && r.body.includes("data-lab-public"));
    labs[path] = {
      http: r.status,
      ok:
        r.status === 200 &&
        r.body.includes("data-lab-public") &&
        /[ء-ي]/.test(r.body) &&
        r.body.includes("/auth/sign-up/") &&
        (r.body.match(/<link[^>]+rel="canonical"[^>]*>/gi) ?? []).some((tag) =>
          tag.includes('href="https://brightai.live' + path + '"'),
        ) &&
        !/<meta[^>]*noindex/i.test(r.body) &&
        !/noindex/i.test(r.h("x-robots-tag")),
    };
  }
  out.S4 = { pass: Object.values(labs).every((v) => v.ok), evidence: labs };
  for (const [id, path, re] of [
    ["S1", "/sitemap-index.xml", /<sitemapindex/],
    ["S2", "/robots.txt", /Sitemap: https:/i],
    ["S3", "/llms.txt", /^# .+/m],
  ]) {
    const r = await get(path);
    record(id, r, r.status === 200 && re.test(r.body));
    if (id === "S2") record("P2", r, r.status === 200);
  }
  for (const [id, path, target] of [
    ["S5", "/demo/", "/app/lab/"],
    ["S6", "/lab/firewall/", "/app/lab/firewall/"],
  ]) {
    const r = await get(path);
    record(
      id,
      r,
      [301, 308].includes(r.status) &&
        [target, base + target].includes(r.h("location")),
    );
  }
  record(
    "X1",
    home,
    home.status === 200 &&
      /script-src|default-src/.test(home.h("content-security-policy")),
  );
  record(
    "X2",
    home,
    home.status === 200 &&
      /max-age=[1-9]/i.test(home.h("strict-transport-security")) &&
      home.h("x-content-type-options") === "nosniff" &&
      /^(DENY|SAMEORIGIN)$/i.test(home.h("x-frame-options")),
  );
  const api = await get("/app/api/kernel/");
  record("X3", api, [401, 403].includes(api.status) && !!api.data?.code);
  record("O4", api, out.X3.pass && !!api.data?.requestId);
  const samples = [home];
  for (let i = 0; i < 4; i++) samples.push(await get("/"));
  const ms = samples.map((x) => x.ms).sort((a, b) => a - b);
  out.P1 = {
    pass: samples.every((x) => x.status === 200) && ms[2] < 800,
    evidence: { ms },
  };
  out.P3 = {
    pass: statuses.every((x) => x > 0 && x < 500),
    evidence: { statuses },
  };
  if (browser)
    for (const [i, width] of [1440, 768, 390].entries()) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(4500);
      try {
        await page.route("**/*", (route) =>
          route.request().method() === "GET" &&
          new URL(route.request().url()).origin === base
            ? route.continue()
            : route.abort(),
        );
        await page.goto(base + "/app/lab/firewall/", {
          waitUntil: "domcontentloaded",
          timeout: 12000,
        });
        const link = page
          .locator('[data-lab-public] a[href^="/auth/sign-up/?returnTo="]')
          .first();
        if (i === 0) {
          await link.focus();
          await page.keyboard.press("Enter");
        } else await link.click();
        await page.waitForURL(base + "/auth/sign-up/**");
        await page.locator("input[type=email]:visible").first().waitFor();
        out["U" + (i + 1)] = {
          pass:
            new URL(page.url()).searchParams.get("returnTo") ===
              "/app/lab/firewall/" &&
            (await page.evaluate(
              () =>
                document.documentElement.dir === "rtl" &&
                document.documentElement.scrollWidth <= innerWidth,
            )),
          evidence: { width },
        };
      } catch (e) {
        out["U" + (i + 1)] = {
          pass: false,
          evidence: { width, error: e.name },
        };
      } finally {
        await page.close();
      }
    }
  return out;
}
async function main() {
  const local = process.argv[2];
  if (
    process.argv.length > 3 ||
    (local &&
      (!/^http:\/\/127\.0\.0\.1:\d+$/.test(local) ||
        new URL(local).origin !== local))
  )
    throw new Error(
      "Usage: node scripts/r12-acceptance.mjs [http://127.0.0.1:PORT]",
    );
  const dir = "Audit/R12.1/";
  await fs.mkdir(dir, { recursive: true });
  const hash = (x) => createHash("sha256").update(x).digest("hex");
  const metadata = {
    generatedAt: new Date().toISOString(),
    planHash: hash(JSON.stringify({ plan, DOMAINS })),
    scriptHash: hash(await fs.readFile(new URL(import.meta.url))),
  };
  const browser = await chromium
    .launch({ channel: "chrome", headless: true })
    .catch(() => null);
  const environments = {},
    summaries = {};
  try {
    await Promise.all(
      Object.entries({
        production: "https://brightai.live",
        candidate: "https://brightai-r51-audit.onrender.com",
        local,
      }).map(async ([label, base]) => {
        const { results, summary } = score(
          base ? await probe(base, browser) : {},
        );
        environments[label] = { base, results };
        summaries[label] = summary;
      }),
    );
  } finally {
    await browser?.close();
  }
  for (const [name, data] of [
    ["FUNCTIONAL-TEST-MATRIX", environments],
    ["FINAL-SCORECARD", summaries],
  ])
    await fs.writeFile(
      dir + name + ".json",
      JSON.stringify({ ...metadata, environments: data }, null, 2) + "\n",
    );
  const s = summaries.production;
  await fs.writeFile(
    dir + "FINAL-PRODUCTION-VERDICT.md",
    "# " +
      s.verdict +
      "\n\nدرجة الأدلة المتاحة " +
      (s.score ?? "غير محسوبة") +
      " / 100، التغطية " +
      s.coverage +
      "%، النجاح " +
      s.pass +
      "/" +
      s.cases +
      ".\n\nحالات القبول المفتوحة تشمل غير المثبتة، ولا تمثل عدد العيوب المستقلة.\n\n- P0 (" +
      s.openP0.length +
      ") " +
      s.openP0.join(", ") +
      "\n- P1 (" +
      s.openP1.length +
      ") " +
      s.openP1.join(", ") +
      "\n\n" +
      metadata.planHash +
      "\n",
  );
  console.log(
    s.score,
    s.pass,
    s.fail,
    s.blocked,
    s.openP0.length,
    s.openP1.length,
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
