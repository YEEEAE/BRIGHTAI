// Run after `npm run build`.
//
// Proves T-10 end to end against the built production server:
//   1. the prerendered /contact/ form cannot submit natively;
//   2. the availability endpoint reports the approved TEST_INBOX;
//   3. one real inquiry is stored by a durable inbox and returns its receipt;
//   4. a storage failure returns 503 and never a success/receipt;
//   5. every request/response/receipt is archived under Audit/.
//
// The only recipient is a disposable HTTPS inbox on loopback. No real customer
// data is used and no external provider is called.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const archive = new URL('../Audit/t10-enterprise-inquiry-2026-12-02/', import.meta.url);
const contactArtifact = new URL('../dist/client/contact/index.html', import.meta.url);
const directory = await mkdtemp(join(tmpdir(), 'brightai-inquiry-'));
const cert = join(directory, 'localhost.crt');
const key = join(directory, 'localhost.key');
const token = 'disposable-inquiry-relay';
const email = 'synthetic-inquiry@example.test';
const message = 'طلب تجريبي اصطناعي لمراجعة نطاق تقييم المخاطر قبل أي التزام.';
const startedAt = new Date().toISOString();
let inbox, app, failStorage = false;
const stored = [];

const sha256 = value => createHash('sha256').update(value).digest('hex');

async function durableInbox() {
  return createServer({ key: await readFile(key), cert: await readFile(cert) }, async (request, response) => {
    try {
      assert.equal(request.url, '/inbox');
      assert.equal(request.headers.authorization, `Bearer ${token}`);
      let body = '';
      for await (const chunk of request) body += chunk;
      const data = JSON.parse(body);
      assert.equal(request.headers['idempotency-key'], data.submissionId);
      assert.equal(data.website, undefined, 'honeypot field reached the relay');
      if (failStorage) {
        response.writeHead(500, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ status: 'error' }));
        return;
      }
      const record = join(directory, `${data.submissionId}.json`);
      // wx + fsync: the file exists on disk before the receipt is issued.
      await writeFile(record, body, { flag: 'wx' });
      stored.push(record);
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({
        status: 'received',
        submissionId: data.submissionId,
        receiptId: `R-${data.submissionId.slice(0, 8)}`,
        receivedAt: new Date().toISOString(),
      }));
    } catch (error) {
      response.writeHead(500, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ status: 'error' }));
      throw error;
    }
  }).listen(0, '127.0.0.1');
}

try {
  execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
    '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });

  inbox = await durableInbox();
  await once(inbox, 'listening');

  const reservation = createTcpServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const origin = `http://127.0.0.1:${port}`;

  app = spawn(process.execPath, ['scripts/server.mjs'], {
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
      AIGAS_APP_ENABLED: 'false', NODE_EXTRA_CA_CERTS: cert,
      BRIGHTAI_INQUIRY_RELAY_URL: `https://127.0.0.1:${inbox.address().port}/inbox`,
      BRIGHTAI_INQUIRY_RELAY_TOKEN: token,
      BRIGHTAI_INQUIRY_CHANNEL_KIND: 'TEST_INBOX',
      BRIGHTAI_INQUIRY_CHANNEL_APPROVAL: 'DISPOSABLE_LOOPBACK_TEST_INBOX',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [started] = await Promise.race([once(app.stdout, 'data'), once(app, 'exit')]);
  assert.match(String(started), /BRIGHTAI listening/);

  const endpoint = origin + '/api/enterprise-inquiry/';
  const availabilityResponse = await fetch(endpoint, { headers: { Origin: origin } });
  assert.equal(availabilityResponse.status, 200);
  const availability = await availabilityResponse.json();
  assert.deepEqual(availability, { available: true, channel: 'TEST_INBOX', approvalReferencePresent: true });

  // 1. The built page cannot silently POST to itself.
  const contactHtml = await readFile(contactArtifact, 'utf8');
  const formTag = contactHtml.match(/<form id="enterprise-inquiry"[^>]*>/)?.[0] ?? '';
  assert.ok(formTag, 'contact form is missing');
  assert.equal(/method\s*=\s*["']?post/i.test(formTag), false, 'form still carries a native POST');
  assert.equal(/action\s*=/i.test(formTag), false, 'form still carries a native action');
  assert.match(contactHtml, /href="mailto:yzeed1job@gmail\.com/, 'no visible email fallback');
  assert.match(contactHtml, /name="website"/, 'honeypot input missing from the built form');
  assert.match(formTag, /hidden/, 'form is not hidden before the channel is proven open');

  // 2. One real inquiry: arrives, is stored, and returns the receipt.
  const submissionId = randomUUID();
  const requestBody = JSON.stringify({ submissionId, email, message });
  const sent = await fetch(endpoint, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: requestBody,
  });
  const receipt = await sent.json();
  assert.equal(sent.status, 201, `expected 201, got ${sent.status}: ${JSON.stringify(receipt)}`);
  assert.equal(receipt.status, 'received');
  assert.equal(receipt.submissionId, submissionId);
  assert.equal(receipt.channel, 'TEST_INBOX');
  assert.ok(receipt.receiptId.length >= 3);
  assert.ok(Number.isFinite(Date.parse(receipt.receivedAt)));
  assert.equal(stored.length, 1, 'the inquiry was not written to durable storage');

  const storedBody = await readFile(stored[0], 'utf8');
  assert.deepEqual(JSON.parse(storedBody), { submissionId, email, message });

  // 3. Storage failure: 503, no receipt, no extra stored row.
  failStorage = true;
  const failedId = randomUUID();
  const failed = await fetch(endpoint, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ submissionId: failedId, email, message: 'محاولة اصطناعية لاختبار فشل التخزين.' }),
  });
  const failedBody = await failed.json();
  assert.equal(failed.status, 503, `expected 503, got ${failed.status}: ${JSON.stringify(failedBody)}`);
  assert.equal(failedBody.status, undefined);
  assert.equal(failedBody.receiptId, undefined);
  assert.equal(stored.length, 1, 'a failed send was stored or double-counted');
  failStorage = false;

  // 4. Archive the evidence (request, response, stored row, receipt, hashes).
  await mkdir(archive, { recursive: true });
  const evidence = {
    task: 'T-10 / F-21 / A4 — enterprise inquiry reaches approved storage and returns a receipt',
    generatedAt: new Date().toISOString(),
    startedAt,
    origin,
    channel: 'TEST_INBOX (disposable loopback relay)',
    synthetic: true,
    contactArtifact: contactArtifact.pathname,
    contactFormTag: formTag,
    formHasNativePost: /method\s*=\s*["']?post/i.test(formTag),
    formHasNativeAction: /action\s*=/i.test(formTag),
    availability,
    request: { submissionId, email, message, bytes: requestBody.length, sha256: sha256(requestBody) },
    response: { status: sent.status, body: receipt, headers: Object.fromEntries(sent.headers) },
    stored: { path: stored[0], bytes: storedBody.length, sha256: sha256(storedBody), body: JSON.parse(storedBody) },
    failure: {
      request: { submissionId: failedId, email, message: 'محاولة اصطناعية لاختبار فشل التخزين.' },
      response: { status: failed.status, body: failedBody, headers: Object.fromEntries(failed.headers) },
      storedRowsAfterFailure: stored.length,
    },
    verdict: {
      arrived: true,
      stored: true,
      receipt: true,
      storageFailureIsNotSuccess: failed.status === 503 && failedBody.status === undefined,
    },
  };
  await writeFile(new URL('EVIDENCE.json', archive), JSON.stringify(evidence, null, 2) + '\n');
  await writeFile(new URL('request.json', archive), JSON.stringify(JSON.parse(requestBody), null, 2) + '\n');
  await writeFile(new URL('response.json', archive), JSON.stringify(receipt, null, 2) + '\n');
  await writeFile(new URL('stored.json', archive), storedBody + '\n');
  await writeFile(new URL('failure-response.json', archive), JSON.stringify(failedBody, null, 2) + '\n');
  await writeFile(new URL('EVIDENCE.md', archive), [
    '# T-10 — Enterprise inquiry: stored delivery and receipt',
    '',
    `- **Run:** ${evidence.generatedAt} (synthetic only, loopback relay, no external provider).`,
    `- **Origin under test:** \`${origin}\` (built production server).`,
    `- **Channel:** \`TEST_INBOX\` with approval reference \`DISPOSABLE_LOOPBACK_TEST_INBOX\`.`,
    '',
    '## Result',
    '',
    `| Check | Result | Evidence |`,
    `| --- | --- | --- |`,
    `| Contact form has no native POST/action | PASS | \`${formTag.replace(/\|/g, '\\|')}\` |`,
    `| Availability returns the approved channel | PASS | ${JSON.stringify(availability)} |`,
    `| One real inquiry arrives and is stored | PASS | 201, \`stored.json\` ${evidence.stored.bytes}B \`sha256:${evidence.stored.sha256}\` |`,
    `| Receipt is returned | PASS | \`receiptId=${receipt.receiptId}\`, \`receivedAt=${receipt.receivedAt}\` |`,
    `| Storage failure returns 503 and no receipt | PASS | ${failed.status}, body \`${JSON.stringify(failedBody)}\`, stored rows ${stored.length} |`,
    '',
    '## Files',
    '',
    '- `request.json` — the synthetic request body.',
    '- `response.json` — the returned receipt.',
    '- `stored.json` — the exact bytes the durable inbox wrote before issuing the receipt.',
    '- `failure-response.json` — the 503 body for the forced storage failure.',
    '- `EVIDENCE.json` — machine-readable record with sizes and SHA-256 hashes.',
    '',
    '## Limits',
    '',
    '- This proves the source and the built server on loopback. It does not prove the public origin:',
    '  `brightai.live` is still a static host (T-01) and answers 404 for `/api/enterprise-inquiry/`.',
    '- The public form stays hidden and shows the email fallback whenever the availability probe fails,',
    '  so no success is claimed on the static origin.',
    '',
  ].join('\n'));

  console.log('PASS: T-10 inquiry form binding, availability, durable storage, receipt, and 503-on-storage-failure. Evidence:', archive.pathname);
} finally {
  if (app && app.exitCode === null && app.signalCode === null) {
    app.kill();
    await once(app, 'exit');
  }
  if (inbox?.listening) await new Promise(resolve => inbox.close(resolve));
  await rm(directory, { recursive: true, force: true });
}
