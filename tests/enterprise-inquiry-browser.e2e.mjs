// Run after `npm run build`.
//
// Browser proof for the T-10 inquiry form: the revealed form sends to the
// approved channel, shows the real receipt, and on storage failure shows an
// error + the email fallback instead of a false success. Synthetic data only.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const directory = await mkdtemp(join(tmpdir(), 'brightai-inquiry-browser-'));
const cert = join(directory, 'localhost.crt');
const key = join(directory, 'localhost.key');
const token = 'disposable-browser-inquiry-relay';
const email = 'synthetic-browser@example.test';
const message = 'اختبار متصفح اصطناعي: نريد مراجعة نطاق تقييم المخاطر.';
let inbox, app, browser, failStorage = false;
const stored = [];

try {
  execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
    '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });

  inbox = createServer({ key: await readFile(key), cert: await readFile(cert) }, async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const data = JSON.parse(body);
    if (failStorage) {
      response.writeHead(500, { 'Content-Type': 'application/json' });
      response.end('{"status":"error"}');
      return;
    }
    const record = join(directory, `${data.submissionId}.json`);
    await writeFile(record, body, { flag: 'wx' });
    stored.push(record);
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({
      status: 'received', submissionId: data.submissionId,
      receiptId: `R-${data.submissionId.slice(0, 8)}`, receivedAt: new Date().toISOString(),
    }));
  }).listen(0, '127.0.0.1');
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

  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto(origin + '/contact/');

  const form = page.locator('#enterprise-inquiry');
  const submit = page.locator('#inquiry-submit');
  const feedback = page.locator('#inquiry-feedback');
  const draft = page.locator('#contact-draft');

  await form.waitFor({ state: 'visible' });
  const action = await form.getAttribute('action');
  assert.ok(action, 'form did not receive an absolute endpoint');
  assert.ok(action.startsWith(origin + '/'), `unexpected endpoint: ${action}`);

  // Success path: a real 201 with a receipt.
  await draft.fill(message);
  await page.locator('#inquiry-email').fill(email);
  await submit.click();
  await feedback.filter({ hasText: 'وصل استفسارك' }).waitFor();
  const successText = await feedback.textContent();
  assert.match(successText, /R-[0-9a-f]{8}/);
  assert.equal(stored.length, 1);
  assert.equal(await draft.inputValue(), '');

  // Storage failure: 503, explicit error, no receipt, email fallback visible.
  failStorage = true;
  await draft.fill(message + ' (فشل تخزين متعمد)');
  await page.locator('#inquiry-email').fill(email);
  await submit.click();
  await feedback.filter({ hasText: 'تعذر حفظ الاستفسار' }).waitFor();
  const failureText = await feedback.textContent();
  assert.doesNotMatch(failureText, /R-[0-9a-f]{8}/);
  assert.doesNotMatch(failureText, /وصل استفسارك/);
  assert.equal(await page.locator('#inquiry-fallback').isVisible(), true);
  assert.equal(await page.locator('#inquiry-fallback a[href^="mailto:"]').count() > 0, true);
  assert.equal(stored.length, 1, 'storage failure wrote or counted a record');
  assert.equal(await draft.inputValue(), message + ' (فشل تخزين متعمد)');
  failStorage = false;

  console.log('PASS: browser inquiry success receipt and explicit failure with visible email fallback.');
} finally {
  await browser?.close();
  if (app && app.exitCode === null && app.signalCode === null) {
    app.kill();
    await once(app, 'exit');
  }
  if (inbox?.listening) await new Promise(resolve => inbox.close(resolve));
  await rm(directory, { recursive: true, force: true });
}
