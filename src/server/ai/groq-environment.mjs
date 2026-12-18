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

// R12.8.2-C (B-04) — Canonical GROQ_API_KEY is the only active credential.
//
// The legacy Secure Chat key AIGAS_SC_GROQ_API_KEY is never an active
// fallback. It is detected for diagnostics/deprecation only:
//   * legacy alone      -> PROVIDER_SECRET_LEGACY_ONLY (fail closed)
//   * canonical present -> canonical is always used; a legacy key (equal or
//                          different) is ignored and reported as deprecated
// A differing legacy key is a redacted diagnostic (`conflict: true`), never an
// alternate key. No secret value is ever returned by a status function.
export function resolveGroqCredentialSelection(env = process.env) {
  if (hasPublicProviderVariable(env)) throw new Error('PUBLIC_PROVIDER_SECRET_FORBIDDEN');
  const canonical = secretValue(env.GROQ_API_KEY);
  let legacy = '';
  try {
    legacy = secretValue(env.AIGAS_SC_GROQ_API_KEY);
  } catch {
    throw new Error('PROVIDER_SECRET_UNAVAILABLE');
  }
  const bothConfigured = Boolean(canonical && legacy);
  const differ = Boolean(bothConfigured && canonical !== legacy);
  if (canonical) {
    return Object.freeze({
      key: canonical,
      source: 'GROQ_API_KEY',
      bothConfigured,
      legacyPresent: Boolean(legacy),
      legacyIgnored: Boolean(legacy),
      differ,
      keyDigest: credentialDigest(canonical),
    });
  }
  if (legacy) throw new Error('PROVIDER_SECRET_LEGACY_ONLY');
  throw new Error('PROVIDER_SECRET_UNAVAILABLE');
}

function credentialDiagnostic({ canonical, legacy, publicLeak, invalidCanonical, invalidLegacy }) {
  if (publicLeak) return 'PUBLIC_PROVIDER_LEAK';
  if (invalidCanonical) return 'CANONICAL_CREDENTIAL_INVALID';
  if (invalidLegacy) return 'LEGACY_CREDENTIAL_INVALID';
  if (!canonical && legacy) return 'LEGACY_ONLY_IGNORED';
  if (!canonical) return 'MISSING';
  if (!legacy) return 'OK';
  return canonical === legacy ? 'LEGACY_DUPLICATE_IGNORED' : 'LEGACY_CONFLICT_CANONICAL_WINS';
}

export function groqCredentialStatusFromEnv(env = process.env) {
  const rawCanonical = typeof env.GROQ_API_KEY === 'string' ? env.GROQ_API_KEY : '';
  const rawLegacy = typeof env.AIGAS_SC_GROQ_API_KEY === 'string' ? env.AIGAS_SC_GROQ_API_KEY : '';
  const invalidCanonical = /[\r\n]/.test(rawCanonical);
  const invalidLegacy = /[\r\n]/.test(rawLegacy);
  const canonical = invalidCanonical ? '' : normalizeConfigValue(rawCanonical);
  const legacy = invalidLegacy ? '' : normalizeConfigValue(rawLegacy);
  const publicLeak = hasPublicProviderVariable(env);
  const bothConfigured = Boolean(canonical && legacy);
  const differ = Boolean(bothConfigured && canonical !== legacy);
  const diagnostic = credentialDiagnostic({ canonical, legacy, publicLeak, invalidCanonical, invalidLegacy });
  return Object.freeze({
    // `configured` means an active credential exists; a legacy-only key is not
    // active and never becomes one silently.
    configured: Boolean(canonical),
    source: canonical ? 'GROQ_API_KEY' : 'none',
    bothConfigured,
    legacyConfigured: Boolean(legacy || invalidLegacy),
    legacyIgnored: Boolean(legacy || invalidLegacy),
    differ,
    conflict: differ,
    diagnostic,
    migrationRequired: Boolean(legacy || invalidLegacy),
    publicLeak,
  });
}
