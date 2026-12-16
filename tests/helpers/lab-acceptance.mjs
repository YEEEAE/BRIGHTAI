import assert from "node:assert/strict";
export async function probe(page, db, slug, selector) {
  const fs = await import("node:fs");
  const root = (process.env.R126_ACCEPTANCE === "1" ? "Audit/R12.6/screenshots/" : "Audit/R12.4/") + slug.toUpperCase() + "/";
  fs.mkdirSync(root, { recursive: true });
  const prefix = root + "after";
  const widths = [];
  const navigation = await page.evaluate(
    () => performance.getEntriesByType("navigation")[0].duration,
  );
  const api = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((e) => e.name.includes("/app/api/"))
      .map((e) => Math.round(e.duration)),
  );
  for (const width of [320, 375, 390, 768, 1024, 1280, 1440, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    widths.push(
      await page.evaluate(() => [
        innerWidth,
        document.documentElement.scrollWidth,
        document.documentElement.dir,
      ]),
    );
    if ([375, 1440].includes(width))
      await page.screenshot({
        path: prefix + width + ".png",
        animations: "disabled",
        mask: [page.locator("input[type=email], [data-profile-email]")],
      });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const controls = await page
    .locator(
      "button:visible,a:visible,select:visible,input:visible,textarea:visible,summary:visible,[role=tab]:visible",
    )
    .evaluateAll((nodes) =>
      nodes.map((n) => [
        n.tagName,
        n.id,
        n.getAttribute("type"),
        n.disabled,
        n.getAttributeNames().filter((k) => k.startsWith("data-")),
      ]),
    );
  const axe = await page.evaluate(async () =>
    window.axe
      ? (
          await window.axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          })
        ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)])
      : null,
  );
  fs.writeFileSync(
    prefix + ".json",
    JSON.stringify({
      widths,
      controls,
      axe,
      navigation,
      api,
      time: new Date(),
    }),
  );
  console.log(
    "UI",
    slug,
    widths.filter((w) => w[0] < w[1]).length,
    axe?.map((v) => v[0]),
  );
  if (!selector) return;
  const start = Date.now();
  const response = page.waitForResponse(
    (r) => r.url().includes("advisory/") && r.request().method() === "POST",
    { timeout: 110000 },
  );
  await selector.press("Enter");
  const r = await response;
  const b = await r.json();
  const record = {
    time: new Date(),
    ms: Date.now() - start,
    http: r.status(),
    code: b.error?.code,
    model: b.model,
    evidence: b.evidence_hash,
    inference: b.inference_id,
    authority: b.authority,
  };
  if (r.ok()) {
    const result = await db.query(
      "select event_type, payload->>'model' model,payload->>'latency_ms' latency,payload->>'schema' validation from aigas_trial_ledger where hash=$1 and payload->>'inference_id'=$2",
      [b.evidence_hash, b.inference_id],
    );
    record.ledger = result.rows[0];
    assert.equal(record.ledger?.model, b.model);
    if (["human-gate", "ledger"].includes(slug))
      assert.equal(b.authority, "ADVISORY_ONLY");
  }
  fs.writeFileSync(prefix + "-model.json", JSON.stringify(record));
  console.log("AI", slug, record);
  {
    assert.equal(r.status(), 200);
    assert.equal(b.model, "qwen3.5:4b");
    assert.ok(b.evidence_hash && b.inference_id);
  }
}
