import test from "node:test";
import assert from "node:assert/strict";
import { plan, score, exercise } from "../scripts/r12-acceptance.mjs";

test("fixed denominator and blocked gates, with no score without evidence", () => {
  const empty = score({}).summary;
  assert.equal(empty.score, null);
  assert.equal(new Set(plan.map((c) => c.id)).size, 80);
  assert.equal(empty.cases, 80);
  assert.equal(empty.openP0.length + empty.openP1.length, 80);
  const all = Object.fromEntries(plan.map((c) => [c.id, { pass: true }]));
  assert.equal(score(all).summary.score, 100);
  delete all.C3;
  const partial = score(all).summary;
  assert.equal(partial.cases, 80);
  assert.equal(partial.blocked, 1);
  assert.equal(partial.verdict, "NO-GO");
  assert.deepEqual(partial.openP0, ["C3"]);
});
test("flags, same tenant, unchanged HTTP status and missing receipts cannot earn functional points", async () => {
  const a = async (path, body) => ({
    status: 200,
    body: {
      tenantId: "same",
      status: "ACTIVE",
      products: [],
      canWrite: true,
      available: true,
      remainingSeconds: 1,
      startedAt: "2026-01-01",
      expiresAt: "2026-01-03",
      ...(body?.operation ? { tenantId: "changed" } : {}),
    },
  });
  const observations = await exercise({
    a,
    b: a,
    expired: a,
    modelId: "example",
    providerReceipt: async () => null,
    visit: async () => {},
    analyticsReceipt: async () => ({ eventName: "page_view" }),
  });
  for (const id of ["C3", "R3", "T3", "T4", "K4", "O3"])
    assert.notEqual(observations[id]?.pass, true, id);
});

test("controlled adapter contract requires paired reads and independent receipts", async () => {
  const home = {
    tenantId: "a",
    status: "ACTIVE",
    startedAt: "2026-01-01",
    expiresAt: "2026-01-03",
    products: [
      "firewall",
      "secure-chat",
      "human-gate",
      "ledger",
      "risk-engine",
    ].map((slug) => ({ slug, remaining: 100 })),
  };
  let name;
  const ok = (body) => ({ status: 200, body });
  const client = (id) => async (path, payload) => {
    if (path.includes("workspace=")) return { status: 403 };
    if (path.endsWith("assets/")) {
      name = payload.name;
      return { status: 201, body: { asset: { id: "x" } } };
    }
    if (path.endsWith("assets/x/")) return ok({ asset: { id: "x", name } });
    if (path.endsWith("messages/"))
      return ok({
        reply: "مرحبا",
        completion: {
          mode: "LIVE_APPROVED",
          outputValidated: true,
          correlationId: payload.requestId,
          requestedModel: payload.modelId,
          outputTokens: 4,
        },
      });
    return ok({ ...home, tenantId: id });
  };
  const observations = await exercise({
    a: client("a"),
    b: client("b"),
    expired: async (path, payload) =>
      payload
        ? { status: 403, body: { code: "TRIAL_UNAVAILABLE" } }
        : ok({ ...home, status: "EXPIRED", serverTime: "2026-01-04" }),
    modelId: "test",
    providerReceipt: async (correlationId) => ({
      correlationId,
      model: "test",
      outputTokens: 4,
    }),
    visit: async () => {},
    analyticsReceipt: async (acceptanceId) => ({
      eventName: "page_view",
      acceptanceId,
    }),
  });
  for (const id of ["T1", "T2", "T3", "T4", "T5", "K4", "R3", "C3", "O3"])
    assert.equal(observations[id].pass, true, id);
});
