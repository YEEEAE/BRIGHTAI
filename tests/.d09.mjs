// Local HTTP end-to-end for the account-scoped trial. It exercises the real
// Astro server, the real auth proxy, the real PostgreSQL schema and the real
// trial API. The identity provider and the email delivery are local fixtures;
// no external network, provider or mail is used.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { stripTypeScriptTypes } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpsServer } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import AxeBuilder from '@axe-core/playwright';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const url = localDatabaseUrl('TRIAL_E2E_DATABASE_URL');
if (!url) {
  console.log('SKIP: TRIAL_E2E_DATABASE_URL is not set');
  process.exit(0);
}

const owner = new pg.Pool({ connectionString: url, max: 4 });
await installSchema(owner);
await owner.query(`DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aigas_app_login') THEN
    CREATE ROLE aigas_app_login LOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$`);
await owner.query('GRANT aigas_runtime TO aigas_app_login');
const appUrl = new URL(url);
appUrl.username = 'aigas_app_login';
appUrl.password = '';

const certDir = await mkdtemp(join(tmpdir(), 'brightai-trial-e2e-'));
const cert = join(certDir, 'cert.pem');
const key = join(certDir, 'key.pem');
execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
  '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });

const users = new Map();
const sessions = new Map();
const sentCodes = new Set();
const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const jwks = { keys: [{ ...await exportJWK(publicKey), kid: 'trial-e2e', alg: 'EdDSA' }] };
let issuer = '';
const issueToken = (userId, claims = {}) => new SignJWT(claims)
  .setProtectedHeader({ alg: 'EdDSA', kid: 'trial-e2e' })
  .setIssuer(issuer).setAudience(issuer).setSubject(userId).setIssuedAt().setExpirationTime('10m').sign(privateKey);


const provider = createHttpsServer({ key: await readFile(key), cert: await readFile(cert) }, (request, response) => {
  let raw = '';
  request.on('data', chunk => { raw += chunk; });
  request.on('end', async () => {
    const path = new URL(request.url, 'https://127.0.0.1').pathname;
    const body = raw ? JSON.parse(raw) : {};
    const reply = (data, headers = {}) => response.writeHead(200, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(data));
    const cookieFor = token => ({ 'Set-Cookie': `__Secure-neon-auth.session_token=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600` });
    if (path === '/auth/jwks' || path === '/auth/.well-known/jwks.json') return reply(jwks);
    if (path === '/auth/sign-up/email') {
      const id = randomUUID();
      users.set(body.email, { id, email: body.email, emailVerified: false, name: body.name ?? 'Trial' });
      const token = 'session-' + randomUUID();
      sessions.set(token, { email: body.email, id: randomUUID(), createdAt: new Date().toISOString() });
      return reply({ user: users.get(body.email), token: 'raw-token' }, cookieFor(token));
    }
    if (path === '/auth/email-otp/send-verification-otp') {
      if (!users.has(body.email)) users.set(body.email, { id: randomUUID(), email: body.email, emailVerified: false, name: 'Trial' });
      sentCodes.add(body.email);
      return reply({ success: true });
    }
    if (path === '/auth/email-otp/verify-email') {
      const user = users.get(body.email);
      if (!user || body.otp !== '123456' || !sentCodes.delete(body.email)) return response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'INVALID_OTP' }));
      user.emailVerified = true;
      await syncUser(user.id, user.email);
      const token = 'session-' + randomUUID();
      sessions.set(token, { email: body.email, id: randomUUID(), createdAt: new Date().toISOString() });
      return reply({ status: true, user }, cookieFor(token));
    }
    if (path === '/auth/sign-in/email-otp') {
      const user = users.get(body.email);
      if (!user || body.otp !== '123456' || !sentCodes.delete(body.email)) return response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'INVALID_OTP' }));
      user.emailVerified = true;
      await syncUser(user.id, user.email);
      const token = 'session-' + randomUUID();
      sessions.set(token, { email: body.email, id: randomUUID(), createdAt: new Date().toISOString() });
      return reply({ user, token: 'raw-token' }, cookieFor(token));
    }
    const token = (request.headers.cookie ?? '').split(';').map(part => part.trim())
      .find(part => part.startsWith('__Secure-neon-auth.session_token='))?.split('=')[1];
    const session = sessions.get(token);
    const user = session ? users.get(session.email) : null;
    if (path === '/auth/list-sessions' && user) {
      return reply([...sessions].filter(([, row]) => row.email === user.email)
        .map(([key, row]) => ({
          id: row.id, token: key, userId: user.id, createdAt: row.createdAt,
          expiresAt: new Date(Date.parse(row.createdAt) + 600000).toISOString(),
        })));
    }
    if (path === '/auth/list-accounts' && user) return reply([{ providerId: 'google', createdAt: session.createdAt }]);
    if (path === '/auth/update-user' && user) {
      user.name = body.name;
      return reply({ status: true });
    }
    if (path === '/auth/revoke-other-sessions' && user) {
      for (const [key, other] of sessions) if (key !== token && other.email === session.email) sessions.delete(key);
      return reply({ status: true });
    }
    if (path === '/auth/sign-out' && user) {
      sessions.delete(token);
      return reply({ success: true });
    }
    if (path === '/auth/get-session' || path === '/auth/token') {
      if (path === '/auth/token') {
        return user ? reply({ token: await issueToken(user.id) })
          : response.writeHead(401, { 'Content-Type': 'application/json' }).end('{}');
      }
      return reply(user ? { user, session: { id: session.id, createdAt: session.createdAt, userId: user.id } } : null);
    }
    return response.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
  });
});
provider.listen(0, '127.0.0.1');
await once(provider, 'listening');
const providerPort = provider.address().port;
issuer = `https://127.0.0.1:${providerPort}`;
const authBase = `${issuer}/auth`;

const freePort = async () => {
  const server = createTcpServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
};
const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: {
    PATH: process.env.PATH,
    HOST: '127.0.0.1',
    PORT: String(port),
    NODE_ENV: 'test',
    AIGAS_APP_ENABLED: 'true',
    AIGAS_REQUIRE_RLS: 'true',
    AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
    DATABASE_URL: appUrl.href,
    NEON_AUTH_BASE_URL: authBase,
    NEON_AUTH_JWKS_URL: `${authBase}/jwks`,
    NODE_EXTRA_CA_CERTS: cert,
    AIGAS_TRIAL_AUTH_SECRET: 'trial-e2e-secret-0123456789abcdef0123456789abcdef',
    AIGAS_TRIAL_IP_HASH_SECRET: 'trial-e2e-ip-secret-0123456789abcdef0123456789abcdef',
    AIGAS_TRIAL_ALLOW_FREEMAIL: 'true',
    AIGAS_SC_PROVIDER: 'ollama',
    // The synthetic-inference envelope only permits the approved loopback
    // endpoint. Pointing it at a different loopback simulated a provider outage
    // but was refused before any call; use the approved endpoint so a missing
    // model surfaces as a provider failure instead of a policy denial.
    OLLAMA_BASE_URL: process.env.R85_OLLAMA_BASE_URL || 'http://127.0.0.1:11434/v1',
    AIGAS_SC_CONTEXT_KEY: 'trial-e2e-context-0123456789abcdef0123456789abcdef',
    OLLAMA_MODEL: 'qwen3.5:4b',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});

const started = Promise.withResolvers();
server.stdout.setEncoding('utf8');
server.stdout.on('data', chunk => {
  const match = /BRIGHTAI listening on 127\.0\.0\.1:(\d+)/.exec(chunk);
  if (match) started.resolve();
});
await Promise.race([started.promise, new Promise((_, reject) => setTimeout(() => reject(new Error('server startup timeout')), 15000))]);

const call = async (rawPath, { method = 'GET', body, headers = {} } = {}) => {
  const [pathname, query] = rawPath.split('?');
  const path = `${pathname.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
  const response = await fetch(origin + path, {
    method,
    headers: { Origin: origin, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: response.status, body: parsed, headers: response.headers, cookies: response.headers.getSetCookie?.() ?? [] };
};

const syncUser = async (id, email) => owner.query(
  `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)
   ON CONFLICT (id) DO UPDATE SET "emailVerified"=true, banned=false`,
  [id, 'Trial user', email],
);

let browser;
try {
  const { chromium } = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext();
  const page=await context.newPage(), out='Audit/R12.6-D09/', metrics=[], axe=[];
  const save=(n,x)=>writeFile(out+n+'.json',JSON.stringify(x,null,2));
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>console.log(e.message.slice(0,90)));
  page.on('response',r=>{if(r.status()>=400)console.log(new URL(r.url()).pathname,r.status())});
  const email='trial@example.org',id=randomUUID();
  users.set(email,{email,id,emailVerified:true,name:'Trial'});
  await syncUser(id,email);
  async function login(){
    const token=randomUUID();
    sessions.set(token,{email,id:randomUUID(),createdAt:new Date().toISOString()});
    await context.addCookies([{name:'__Host-brightai-auth.session_token',value:token,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Lax'}]);
  }
  await login();
  const scan=async name=>{
    for(const width of [320,375,390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>document.fonts.ready);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      metrics.push({name,width,overflow});
      if([390,1440].includes(width))await page.screenshot({path:out+'screenshots/'+name+width+'.png',fullPage:true});
    }
    const result=await new AxeBuilder({page}).analyze();
    axe.push({name,issues:result.violations.map(v=>[v.id,v.impact,v.nodes.map(n=>n.target)])});
    await save('ACCESSIBILITY-RESULTS',axe);await save('RESPONSIVE-RESULTS',metrics);
    console.log(name,metrics.filter(m=>m.overflow).length,axe.at(-1).issues.map(i=>i[0]));
  };
  const lab='/app/lab/secure-chat/',trial='/auth/trial/';
  const goto=path=>page.goto(origin+path);
  const wait=selector=>page.locator(selector).first().waitFor();
  await goto('/auth/sign-in/?returnTo='+encodeURIComponent(lab));
  await wait('[data-lab-consent-check]');assert.equal(new URL(page.url()).pathname,lab);
  await scan('lab');
  await goto(trial+'?product=secure-chat');await wait('[data-consent-check]');await scan('consent');
  await page.locator('[data-consent-check]').check();await page.reload();await wait('[data-consent-check]');
  assert.equal(await page.isChecked('[data-consent-check]'),false);
  await page.route('**/workspace/consent/',r=>r.fulfill({status:503,json:{}}),{times:1});
  async function accept(){await page.check('[data-consent-check]');await page.click('[data-consent-accept]')}
  await accept();await wait('[data-retry]:enabled');await scan('failure');await page.click('[data-retry]');
  await wait('[data-consent-check]');await accept();await page.waitForURL('**'+lab);
  await wait('[data-lab-workspace]');
  const snapshot=async()=> (await owner.query('select tenant_id,started_at,expires_at from public.aigas_trial_workspaces')).rows;
  const first=await snapshot();assert.equal(first.length,1);assert.equal(first[0].expires_at-first[0].started_at,48*3600000);
  await goto(trial);await wait('[data-screen=welcome]');await scan('welcome');
  assert.equal(await page.locator('[data-product-link]:visible').count(),5);
  await context.clearCookies();sessions.clear();await goto(trial);await wait('[data-screen=entry]');
  await login();await goto(trial);await wait('[data-screen=welcome]');assert.deepEqual(await snapshot(),first);
  await page.route('**/workspace/provisioning/',r=>r.fulfill({status:403,json:{}}),{times:1});
  await page.reload();await wait('[data-retry]:enabled');assert.match(await page.innerText('body'),/صلاحية/);
  await owner.query("UPDATE public.aigas_trial_workspaces SET expires_at=clock_timestamp()-interval '1 second', expiring_at=clock_timestamp()-interval '2 seconds'");
  await page.click('[data-retry]');await wait('[data-screen=welcome]');assert.match(await page.innerText('body'),/للقراءة/);await scan('expired');
  console.log('PASS D09');
} catch(e){console.log((await contextForDebug()).slice(0,250));throw e}
finally{await browser?.close();server.kill();provider.close();await owner.end();await rm(certDir,{recursive:true});}
async function contextForDebug(){return browser?.contexts()[0]?.pages()[0]?.locator('body').innerText({timeout:1000}).catch(()=>'-')??'-'}
