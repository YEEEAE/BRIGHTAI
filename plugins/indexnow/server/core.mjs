import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

export const ENDPOINT = 'https://api.indexnow.org/indexnow';

export function configuration(env = process.env) {
  const host = (env.INDEXNOW_HOST || 'brightai.live').toLowerCase();
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) {
    throw new Error('INDEXNOW_HOST must be a DNS hostname.');
  }
  return { host, keyFile: env.INDEXNOW_KEY_FILE };
}

export async function readKey(config) {
  if (!config.keyFile) throw new Error('Set INDEXNOW_KEY_FILE to the local ownership key file.');
  let key;
  try { key = (await readFile(config.keyFile, 'utf8')).trim(); }
  catch { throw new Error('Cannot read INDEXNOW_KEY_FILE.'); }
  if (!/^[a-zA-Z0-9-]{8,128}$/.test(key) || basename(config.keyFile) !== key + '.txt') {
    throw new Error('Key must be 8–128 alphanumeric or hyphen characters, with a matching .txt filename.');
  }
  return key;
}

export function validateUrls(input, host) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 10000) {
    throw new Error('Provide 1–10000 URLs.');
  }
  const urls = input.map((value) => {
    if (typeof value !== 'string' || value.length > 2048) throw new Error('Invalid URL.');
    let url;
    try { url = new URL(value); } catch { throw new Error('Invalid URL.'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== host || url.port ||
        url.username || url.password || url.hash) {
      throw new Error('URLs must use HTTP(S) on the configured host without credentials, ports or fragments.');
    }
    return url.href;
  });
  return [...new Set(urls)];
}

export async function checkOwnership(config, fetcher = fetch) {
  const key = await readKey(config);
  const location = 'https://' + config.host + '/' + key + '.txt';
  let response;
  try {
    response = await fetcher(location, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Empty response');
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4096) { await reader.cancel(); throw new Error('Response too large'); }
      chunks.push(Buffer.from(value));
    }
    if (Buffer.concat(chunks).toString('utf8').trim() !== key) throw new Error('Key mismatch');
  } catch { throw new Error('Public ownership file could not be verified on the configured host.'); }
  return { verified: true, host: config.host };
}

export async function submit(config, input, confirmed, fetcher = fetch) {
  if (confirmed !== true) throw new Error('Explicit confirmation of the URL list is required.');
  const urls = validateUrls(input, config.host);
  await checkOwnership(config, fetcher);
  const key = await readKey(config);
  let response;
  try {
    response = await fetcher(ENDPOINT, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: config.host, key, urlList: urls })
    });
  } catch { throw new Error('IndexNow request failed. Receipt is unknown; check before retrying.'); }
  const status = response.status;
  const meaning = ({200:'received',202:'received; key validation pending',400:'invalid request',403:'key rejected',422:'host or key mismatch',429:'rate limited'})[status] || 'unexpected response';
  return { status, meaning, urlCount: urls.length, indexingConfirmed: false };
}
