import { createInterface } from 'node:readline';
import { configuration, validateUrls, checkOwnership, submit } from './core.mjs';

const urlSchema = { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 10000 };
const tools = [
  { name: 'indexnow_validate', description: 'Validate URLs against the configured host without sending notifications.', inputSchema: { type: 'object', properties: { urls: urlSchema }, required: ['urls'], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: 'indexnow_check_ownership', description: 'Check the public ownership file for the configured host.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: 'indexnow_submit', description: 'Notify IndexNow of the specified changed URLs. Requires explicit user approval of these URLs.', inputSchema: { type: 'object', properties: { urls: urlSchema, confirmed: { type: 'boolean' } }, required: ['urls', 'confirmed'], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true } }
];
async function call(name, args) {
  const config = configuration();
  if (name === 'indexnow_validate') {
    const urls = validateUrls(args.urls, config.host);
    return { host: config.host, count: urls.length, urls };
  }
  if (name === 'indexnow_check_ownership') return checkOwnership(config);
  if (name === 'indexnow_submit') return submit(config, args.urls, args.confirmed);
  throw new Error('Unknown tool.');
}
async function handle(message) {
  if (!message || message.jsonrpc !== '2.0') return;
  const { id, method, params = {} } = message;
  if (id === undefined) return;
  const send = (payload) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...payload }) + '\n');
  if (method === 'initialize') {
    const supported = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
    return send({ result: { protocolVersion: supported.includes(params.protocolVersion) ? params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'indexnow', version: '0.1.0' } } });
  }
  if (method === 'ping') return send({ result: {} });
  if (method === 'tools/list') return send({ result: { tools } });
  if (method === 'tools/call') {
    try {
      const result = await call(params.name, params.arguments || {});
      return send({ result: { content: [{ type: 'text', text: JSON.stringify(result) }] } });
    } catch (error) {
      return send({ result: { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : 'Tool failed.' }] } });
    }
  }
  return send({ error: { code: -32601, message: 'Method not found' } });
}
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  try { await handle(JSON.parse(line)); }
  catch { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid request' } }) + '\n'); }
}
