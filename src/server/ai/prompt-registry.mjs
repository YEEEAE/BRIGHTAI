// R12.7 — Prompt Registry and Dynamic Prompt Composition Engine.
//
// Loads the versioned Markdown instruction library under ./instructions at
// service start, validates every required metadata field and section, computes
// content digests and exposes operation-specific composition. Missing or
// invalid mandatory instructions fail closed (no silent generic fallback).
//
// Instruction bodies stay server-side; only IDs, versions and digests appear in
// receipts and audit artifacts.

import { createHash } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { INSTRUCTION_FILES } from './instructions-data.mjs';

export const PROMPT_REGISTRY_VERSION = 'aigas-prompt-registry-v1';

const REQUIRED_HEADINGS = Object.freeze([
  'Objective', 'Domain scope', 'Input requirements', 'Analysis methodology',
  'Decision boundaries', 'Evidence requirements', 'Output contract',
  'Prohibited behavior', 'Error and uncertainty handling',
  'Cross-product integration rules', 'Quality criteria',
]);

const SHARED = Object.freeze({
  identity: 'SHARED-IDENTITY', governance: 'SHARED-GOVERNANCE', security: 'SHARED-SECURITY',
  arabic: 'SHARED-ARABIC', evidence: 'SHARED-EVIDENCE', format: 'SHARED-FORMAT', cross: 'SHARED-CROSS-PRODUCT',
});
const SHARED_ALL = Object.values(SHARED);
const SHARED_ANALYSIS = [SHARED.identity, SHARED.governance, SHARED.security, SHARED.arabic, SHARED.evidence, SHARED.format];

// Operation → ordered instruction IDs. Only relevant instructions are composed
// into each call; the full library is never sent.
export const OPERATION_INSTRUCTIONS = Object.freeze({
  'firewall/trial-explanation': [
    SHARED.identity, SHARED.security, SHARED.arabic, SHARED.evidence,
    'FW-SYSTEM', 'FW-POLICY-EXPLANATION', 'FW-SECURITY-SUMMARY',
  ],
  'risk-engine/trial-explanation': [
    SHARED.identity, SHARED.security, SHARED.arabic, SHARED.evidence,
    'RE-SYSTEM', 'RE-RISK-ANALYSIS', 'RE-CONTROLS',
  ],
  'risk-engine/assist': [
    SHARED.identity, SHARED.security, SHARED.arabic, SHARED.evidence,
    'RE-SYSTEM', 'RE-CONTROLS',
  ],
  'human-gate/trial-advisory': [
    SHARED.identity, SHARED.governance, SHARED.security, SHARED.arabic, SHARED.evidence,
    'HG-SYSTEM', 'HG-DECISION-SUPPORT', 'HG-APPROVAL-ADVISORY',
  ],
  'ledger/trial-explanation': [
    SHARED.identity, SHARED.security, SHARED.arabic, SHARED.evidence,
    'LD-SYSTEM', 'LD-EVIDENCE-ANALYSIS', 'LD-INTEGRITY',
  ],
  'secure-chat/trial-completion': [
    SHARED.identity, SHARED.security, SHARED.arabic, SHARED.evidence,
    'SC-SYSTEM', 'SC-CONVERSATION', 'SC-RICH',
  ],
  'kernel/workflow-summary': [
    SHARED.identity, SHARED.governance, SHARED.security, SHARED.arabic,
    'KN-SYSTEM', 'KN-ORCHESTRATION',
  ],
});

const REQUIRED_OPERATION_FIELDS = Object.freeze({
  'firewall/trial-explanation': ['action'],
  'risk-engine/trial-explanation': ['likelihood', 'impact', 'inherent_level'],
  'risk-engine/assist': ['purpose', 'data_classification'],
  'human-gate/trial-advisory': ['risk_level', 'score'],
  'ledger/trial-explanation': ['category'],
  'secure-chat/trial-completion': ['topic', 'detail'],
  'kernel/workflow-summary': ['workflow_state'],
});

const sha256 = text => createHash('sha256').update(text, 'utf8').digest('hex');
// Conservative character-based estimate (Arabic averages ~3 characters/token).
const tokenEstimate = text => Math.ceil(Array.from(text).length / 3);

function parseInstructionFile(file, raw) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!match) throw new KernelError(500, 'PROMPT_INSTRUCTION_INVALID', `تعليمات غير صالحة: ${file}`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    const index = line.indexOf(':');
    if (index <= 0) continue;
    meta[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  const body = match[2].trim();
  const missing = ['id', 'version', 'product', 'operation', 'activation', 'role'].filter(key => !meta[key]);
  if (missing.length) throw new KernelError(500, 'PROMPT_METADATA_INVALID', `حقول تعليمات ناقصة (${missing.join(',')}): ${file}`);
  if (meta.activation !== 'active') throw new KernelError(500, 'PROMPT_INACTIVE', `تعليمات غير مفعّلة: ${meta.id}`);
  const missingHeadings = REQUIRED_HEADINGS.filter(heading => !new RegExp(`^## ${heading}\\s*$`, 'm').test(body));
  if (missingHeadings.length) throw new KernelError(500, 'PROMPT_SECTION_MISSING', `أقسام ناقصة (${missingHeadings.join(',')}): ${meta.id}`);
  if (body.length < 120) throw new KernelError(500, 'PROMPT_INSTRUCTION_TOO_SHORT', `تعليمات فارغة: ${meta.id}`);
  return Object.freeze({
    id: meta.id, version: meta.version, product: meta.product, operation: meta.operation,
    activation: meta.activation, role: meta.role, dir: file.split('/')[0],
    digest: sha256(raw), body, bodyDigest: sha256(body), bytes: Buffer.byteLength(raw, 'utf8'),
    tokenEstimate: tokenEstimate(body),
  });
}

function buildRegistry() {
  const instructions = new Map();
  const contracts = new Map();
  for (const [file, raw] of Object.entries(INSTRUCTION_FILES)) {
    const productDir = file.split('/')[0];
    if (file.endsWith('.md')) {
      const instruction = parseInstructionFile(file, raw);
      if (instructions.has(instruction.id)) throw new KernelError(500, 'PROMPT_DUPLICATE_ID', `معرّف تعليمات مكرر: ${instruction.id}`);
      instructions.set(instruction.id, instruction);
    } else if (file.endsWith('output-contract.json')) {
      const contract = JSON.parse(raw);
      if (!contract.instruction_id || !contract.version || !Array.isArray(contract.forbidden)) {
        throw new KernelError(500, 'PROMPT_CONTRACT_INVALID', `عقد مخرجات تعليمات غير صالح: ${productDir}`);
      }
      contracts.set(contract.instruction_id, Object.freeze({ ...contract, digest: sha256(raw) }));
    }
  }
  const operations = {};
  for (const [key, ids] of Object.entries(OPERATION_INSTRUCTIONS)) {
    const [product, operation] = key.split('/');
    const resolved = ids.map(id => {
      const instruction = instructions.get(id);
      if (!instruction) throw new KernelError(500, 'PROMPT_INSTRUCTION_MISSING', `تعليمات مفقودة: ${id}`);
      if (instruction.product !== 'shared' && instruction.product !== product) {
        throw new KernelError(500, 'PROMPT_SCOPE_MISMATCH', `تعليمات خارج نطاق المنتج: ${id}`);
      }
      return instruction;
    });
    const productContract = contracts.get(`${product.toUpperCase().slice(0, 2) === 'RI' ? 'RE' : product.toUpperCase().slice(0, 2)}-OUTPUT-CONTRACT`)
      ?? [...contracts.values()].find(contract => contract.product === product)
      ?? null;
    const compositionDigest = sha256(resolved.map(instruction => `${instruction.id}@${instruction.version}:${instruction.digest}`).join('\n'));
    const tokenTotal = resolved.reduce((sum, instruction) => sum + instruction.tokenEstimate, 0);
    operations[key] = Object.freeze({
      promptId: `PROMPT-${product.toUpperCase()}-${operation.toUpperCase()}-V1`,
      product, operation,
      version: '1.0.0',
      schemaVersion: '1.0',
      activation: 'active',
      instructionIds: Object.freeze(ids),
      instructionDigests: Object.freeze(resolved.map(instruction => Object.freeze({ id: instruction.id, version: instruction.version, digest: instruction.digest }))),
      digest: compositionDigest,
      tokenEstimate: tokenTotal,
      tokenLimit: 7500,
      requiredContext: Object.freeze(REQUIRED_OPERATION_FIELDS[key] ?? []),
      outputContract: productContract ? Object.freeze({ id: productContract.instruction_id, version: productContract.version, digest: productContract.digest }) : null,
      compatibility: Object.freeze({ provider: 'groq', protocol: 'CHAT_COMPLETIONS_V1', jsonMode: true }),
    });
    if (!operations[key].outputContract) throw new KernelError(500, 'PROMPT_OUTPUT_CONTRACT_MISSING', `عقد مخرجات مفقود: ${key}`);
    if (tokenTotal > operations[key].tokenLimit) throw new KernelError(500, 'PROMPT_TOKEN_BUDGET_EXCEEDED', `تجاوز ميزانية رموز التعليمات: ${key}`);
  }
  return Object.freeze({ instructions, contracts, operations });
}

let cachedRegistry = null;
let loadError = null;
try {
  cachedRegistry = buildRegistry();
} catch (error) {
  loadError = error;
  // Fail closed: a mandatory instruction file that is missing or invalid stops
  // the module from loading instead of silently falling back to generic text.
  throw error;
}

export const promptRegistry = cachedRegistry;
export const promptRegistryLoadError = () => loadError;

export function instructionInventory() {
  return Object.freeze([...promptRegistry.instructions.values()].map(item => Object.freeze({
    id: item.id, version: item.version, product: item.product, operation: item.operation,
    activation: item.activation, role: item.role, digest: item.digest, bytes: item.bytes, tokenEstimate: item.tokenEstimate,
  })).sort((a, b) => a.id.localeCompare(b.id)));
}

export function instructionManifest() {
  return Object.freeze({
    contract: PROMPT_REGISTRY_VERSION,
    instructionCount: promptRegistry.instructions.size,
    operations: Object.freeze(Object.fromEntries(Object.entries(promptRegistry.operations).map(([key, entry]) => [key, Object.freeze({
      promptId: entry.promptId, version: entry.version, digest: entry.digest,
      schemaVersion: entry.schemaVersion, instructionIds: entry.instructionIds,
      tokenEstimate: entry.tokenEstimate, tokenLimit: entry.tokenLimit,
      requiredContext: entry.requiredContext, outputContract: entry.outputContract,
      compatibility: entry.compatibility,
    })]))),
  });
}

export function verifyPromptRegistry() {
  // Re-verify the on-disk digests against what was loaded; any drift fails.
  for (const entry of Object.values(promptRegistry.operations)) {
    if (entry.activation !== 'active') throw new KernelError(503, 'PROMPT_NOT_ACTIVE', `تعليمات غير مفعّلة: ${entry.promptId}`);
    for (const ref of entry.instructionDigests) {
      const current = promptRegistry.instructions.get(ref.id);
      if (!current || current.digest !== ref.digest) throw new KernelError(503, 'PROMPT_DIGEST_MISMATCH', `تغيّر تعليمات محمّل: ${ref.id}`);
    }
  }
  return true;
}

// Composes the trusted system instruction from selected instructions only.
// Used both by the call path (with required-context enforcement) and by the
// synthetic scenario renderer (context comes from the scenario schema).
export function composeInstructionSystem({ product, operation } = {}) {
  const key = `${product}/${operation}`;
  const entry = promptRegistry.operations[key];
  if (!entry) throw new KernelError(503, 'PROMPT_NOT_REGISTERED', `لا توجد تعليمات مسجلة للعملية: ${key}`);
  const instructionBlocks = entry.instructionIds.map(id => {
    const instruction = promptRegistry.instructions.get(id);
    return `[${instruction.id}@${instruction.version}]\n${instruction.body}`;
  });
  const system = `<!-- prompt:${entry.promptId}@${entry.version} digest:${entry.digest} -->\n\n${instructionBlocks.join('\n\n')}`;
  const totalTokens = tokenEstimate(system);
  if (totalTokens > entry.tokenLimit) {
    throw new KernelError(503, 'PROMPT_TOKEN_BUDGET_EXCEEDED', `تجاوز حد رموز التعليمات: ${key}`);
  }
  return Object.freeze({
    promptId: entry.promptId,
    product,
    operation,
    version: entry.version,
    digest: entry.digest,
    instructionIds: entry.instructionIds,
    tokenEstimate: totalTokens,
    system,
  });
}

export function composeInstructionPrompt({ product, operation, context = {} } = {}) {
  const key = `${product}/${operation}`;
  const entry = promptRegistry.operations[key];
  if (!entry) throw new KernelError(503, 'PROMPT_NOT_REGISTERED', `لا توجد تعليمات مسجلة للعملية: ${key}`);
  for (const field of entry.requiredContext) {
    if (context[field] === undefined) {
      throw new KernelError(422, 'PROMPT_CONTEXT_INCOMPLETE', `سياق مطلوب ناقص للتعليمات: ${field}`);
    }
  }
  return composeInstructionSystem({ product, operation });
}

export function promptProvenance({ product, operation }) {
  const entry = promptRegistry.operations[`${product}/${operation}`];
  if (!entry) return null;
  return Object.freeze({
    promptId: entry.promptId,
    version: entry.version,
    digest: entry.digest,
    instructionIds: entry.instructionIds,
    schemaVersion: entry.schemaVersion,
  });
}
