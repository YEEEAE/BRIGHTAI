// R12.8.2-A — Centralised Groq environment contract.
//
// Pure functions shared by the kernel preflight, the provider resolver and the
// gateway. Secrets stay server-side and are never logged, returned in errors or
// written into receipts. Model selection is environment-driven only: no model
// identifier is embedded as a runtime default or fallback.

import { createHash } from 'node:crypto';

export const GROQ_MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._\/-]{1,119}$/;

const trimText = value => typeof value === 'string' ? value.trim() : '';

// Non-secret configuration values may be quoted by different loaders. Strip
// surrounding whitespace and one matching pair of quotes, then trim again.
export function normalizeConfigValue(value) {
  let text = trimText(value);
  if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'")))) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

export function normalizeBooleanFlag(value) {
  return normalizeConfigValue(value).toLowerCase();
}

export const hasPublicProviderVariable = (env = process.env) => Object.keys(env)
  .some(name => name.startsWith('PUBLIC_GROQ') || name.startsWith('PUBLIC_AIGAS_SC_GROQ'));

export function configuredGroqModelId(env = process.env) {
  const modelId = normalizeConfigValue(env.GROQ_MODEL);
  if (!modelId || !GROQ_MODEL_ID_PATTERN.test(modelId)) return null;
  return modelId;
}

// AIGAS_SC_PROVIDER is a legacy selector. Active inference is Groq-only in
// R12.8.2-A: "ollama" remains a dormant local fixture and never selects an
// active provider. Values outside the legacy vocabulary fail closed.
export function providerSelection({ env = process.env } = {}) {
  const raw = normalizeConfigValue(env.AIGAS_SC_PROVIDER).toLowerCase();
  if (!raw || raw === 'groq') {
    return Object.freeze({ provider: 'groq', mode: 'GROQ_ONLY', legacySelection: null, valid: true });
  }
  if (raw === 'ollama') {
    return Object.freeze({ provider: 'groq', mode: 'GROQ_ONLY', legacySelection: 'ollama-dormant', valid: true });
  }
  return Object.freeze({ provider: null, mode: 'GROQ_ONLY', legacySelection: raw, valid: false });
}

const credentialDigest = key => createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 12);

function secretValue(raw) {
  if (typeof raw !== 'string') return '';
  if (/[\r\n]/.test(raw)) throw new Error('PROVIDER_SECRET_UNAVAILABLE');
  let text = raw.trim();
  if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'")))) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

// Canonical GROQ_API_KEY wins. AIGAS_SC_GROQ_API_KEY is the legacy alias and is
// consulted only when the canonical name is empty. A differing pair is not
// silently merged: the canonical value is used and the difference is reported
// through non-secret status fields.
export function resolveGroqCredentialSelection(env = process.env) {
  if (hasPublicProviderVariable(env)) throw new Error('PUBLIC_PROVIDER_SECRET_FORBIDDEN');
  const canonical = secretValue(env.GROQ_API_KEY);
  const alias = secretValue(env.AIGAS_SC_GROQ_API_KEY);
  const bothConfigured = Boolean(canonical && alias);
  const differ = Boolean(bothConfigured && canonical !== alias);
  if (canonical) {
    return Object.freeze({
      key: canonical, source: 'GROQ_API_KEY', bothConfigured, differ, keyDigest: credentialDigest(canonical),
    });
  }
  if (alias) {
    return Object.freeze({
      key: alias, source: 'AIGAS_SC_GROQ_API_KEY', bothConfigured, differ, keyDigest: credentialDigest(alias),
    });
  }
  throw new Error('PROVIDER_SECRET_UNAVAILABLE');
}

export function groqCredentialStatusFromEnv(env = process.env) {
  const canonical = typeof env.GROQ_API_KEY === 'string' ? normalizeConfigValue(env.GROQ_API_KEY) : '';
  const alias = typeof env.AIGAS_SC_GROQ_API_KEY === 'string' ? normalizeConfigValue(env.AIGAS_SC_GROQ_API_KEY) : '';
  const publicLeak = hasPublicProviderVariable(env);
  return Object.freeze({
    configured: Boolean(canonical || alias),
    source: canonical ? 'GROQ_API_KEY' : alias ? 'AIGAS_SC_GROQ_API_KEY' : 'none',
    bothConfigured: Boolean(canonical && alias),
    differ: Boolean(canonical && alias && canonical !== alias),
    // Canonical precedence is deterministic; differing values are a hygiene
    // signal, not an alternate-key fallback.
    conflict: false,
    publicLeak,
  });
}
