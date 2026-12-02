import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { inquiryAvailability, submitInquiry, __resetInquiryState } from '../src/server/contact/enterprise-inquiry.mjs';

const origin = 'https://brightai.live';

function request(payload, { origin: requestOrigin = origin, method = 'POST' } = {}) {
  return new Request(`${origin}/api/enterprise-inquiry/`, {
    method,
    headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(payload) : undefined,
  });
}

const payload = (overrides = {}) => ({
  submissionId: randomUUID(),
  email: 'synthetic@example.test',
  message: 'نريد مراجعة نطاق تقييم المخاطر قبل أي التزام.',
  ...overrides,
});

async function withTestInbox(handler, work) {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => handler(req, res, body));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  process.env.BRIGHTAI_INQUIRY_CHANNEL_KIND = 'TEST_INBOX';
  process.env.BRIGHTAI_INQUIRY_CHANNEL_APPROVAL = 'LOCAL-TEST-INBOX-APPROVAL';
  process.env.BRIGHTAI_INQUIRY_RELAY_URL = `http://127.0.0.1:${port}/inbox`;
  process.env.BRIGHTAI_INQUIRY_RELAY_TOKEN = 'synthetic-relay-token';
  process.env.NODE_ENV = 'test';
  __resetInquiryState();
  try {
    await work();
  } finally {
    await new Promise(resolve => server.close(resolve));
    delete process.env.BRIGHTAI_INQUIRY_CHANNEL_KIND;
    delete process.env.BRIGHTAI_INQUIRY_CHANNEL_APPROVAL;
    delete process.env.BRIGHTAI_INQUIRY_RELAY_URL;
    delete process.env.BRIGHTAI_INQUIRY_RELAY_TOKEN;
    __resetInquiryState();
  }
}

const received = (body, res) => {
  const parsed = JSON.parse(body);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: 'received', submissionId: parsed.submissionId, receiptId: `R-${parsed.submissionId.slice(0, 8)}`, receivedAt: new Date().toISOString() }));
};

test('the digital channel is closed unless a TEST_INBOX approval is configured', async () => {
  delete process.env.BRIGHTAI_INQUIRY_CHANNEL_KIND;
  const closed = await inquiryAvailability().json();
  assert.equal(closed.available, false);
  assert.equal(closed.channel, null);

  await withTestInbox(received, async () => {
    const open = await inquiryAvailability().json();
    assert.equal(open.available, true);
    assert.equal(open.channel, 'TEST_INBOX');
    assert.equal(open.approvalReferencePresent, true);
  });
});

test('a valid inquiry returns the real test-inbox receipt', async () => {
  let calls = 0;
  await withTestInbox((req, res, body) => { calls += 1; received(body, res); }, async () => {
    const inquiry = payload();
    const response = await submitInquiry(request(inquiry));
    assert.equal(response.status, 201);
    const receipt = await response.json();
    assert.equal(receipt.status, 'received');
    assert.equal(receipt.submissionId, inquiry.submissionId);
    assert.equal(receipt.channel, 'TEST_INBOX');
    assert.match(receipt.receiptId, /^R-[0-9a-f]{8}$/);
    assert.ok(Number.isFinite(Date.parse(receipt.receivedAt)));
    assert.equal(calls, 1);
  });
});

test('replaying the same submission is idempotent and never double-sends', async () => {
  let calls = 0;
  await withTestInbox((req, res, body) => { calls += 1; received(body, res); }, async () => {
    const inquiry = payload();
    const first = await submitInquiry(request(inquiry));
    const second = await submitInquiry(request(inquiry));
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    const a = await first.json();
    const b = await second.json();
    assert.equal(a.receiptId, b.receiptId);
    assert.equal(b.idempotent, true);
    assert.equal(calls, 1);
  });
});

test('a reused submission id with different content is a conflict', async () => {
  let calls = 0;
  await withTestInbox((req, res, body) => { calls += 1; received(body, res); }, async () => {
    const inquiry = payload();
    const first = await submitInquiry(request(inquiry));
    assert.equal(first.status, 201);
    const conflict = await submitInquiry(request({ ...inquiry, message: 'رسالة مختلفة تمامًا لنفس المعرّف.' }));
    assert.equal(conflict.status, 409);
    assert.equal(calls, 1);
  });
});

test('unneeded fields and untrusted origins are refused before any relay', async () => {
  let calls = 0;
  await withTestInbox((req, res, body) => { calls += 1; received(body, res); }, async () => {
    const extra = await submitInquiry(request({ ...payload(), phone: '+966500000000' }));
    assert.equal(extra.status, 400);
    const foreign = await submitInquiry(request(payload(), { origin: 'https://evil.example' }));
    assert.equal(foreign.status, 403);
    assert.equal(calls, 0);
  });
});

test('a filled honeypot is refused before it reaches the relay', async () => {
  let calls = 0;
  await withTestInbox((req, res, body) => { calls += 1; received(body, res); }, async () => {
    const response = await submitInquiry(request(payload({ website: 'https://spam.example' })));
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
    assert.equal((await response.json()).receiptId, undefined);
  });
});

test('storage failure returns 503, never a receipt or stored success', async () => {
  await withTestInbox((req, res) => {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end('{"status":"error"}');
  }, async () => {
    const response = await submitInquiry(request(payload()));
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.status, undefined);
    assert.equal(body.receiptId, undefined);
    assert.equal(body.error, undefined);
  });
});

test('the channel rate-limits bursts and surfaces relay limits', async () => {
  await withTestInbox((req, res, body) => received(body, res), async () => {
    for (let index = 0; index < 5; index += 1) {
      const response = await submitInquiry(request(payload()));
      assert.equal(response.status, 201);
    }
    const limited = await submitInquiry(request(payload()));
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('Retry-After')) >= 1);
  });

  await withTestInbox((req, res) => {
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end('{}');
  }, async () => {
    const response = await submitInquiry(request(payload()));
    assert.equal(response.status, 429);
  });
});
