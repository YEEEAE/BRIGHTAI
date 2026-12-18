// R12.7.1 — Prompt registry closure: coverage, drift, context and request budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  OPERATION_INSTRUCTIONS, OPERATION_SURFACES, OPERATION_CONTEXT_SCHEMAS,
  instructionInventory, instructionManifest, promptRegistry, promptRegistryVerification,
  verifyInstructionDrift, composeInstructionPrompt, assertRequestTokenBudget,
} from '../src/server/ai/prompt-registry.mjs';
import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';

test('every active instruction maps to a real operation and future ones are explicitly inactive', () => {
  const inventory = instructionInventory();
  const active = inventory.filter(item => item.activation === 'active');
  const future = inventory.filter(item => item.activation === 'future');
  assert.ok(active.length > 0);
  assert.equal(future.length, 0, 'R12.8.2-E.1 activated every future instruction against a real runtime operation');
  for (const item of active) assert.ok(item.usedBy.length > 0, item.id);
  for (const item of future) assert.equal(item.usedBy.length, 0, item.id);
  const operations = Object.keys(promptRegistry.operations);
  assert.deepEqual(operations.sort(), Object.keys(OPERATION_INSTRUCTIONS).sort());
  for (const key of operations) {
    assert.ok(OPERATION_SURFACES[key]?.api && OPERATION_SURFACES[key]?.ui && OPERATION_SURFACES[key]?.test, key);
    assert.ok(promptRegistry.operations[key].instructionIds.every(id => promptRegistry.instructions.get(id)?.activation === 'active'));
  }
  const manifest = instructionManifest();
  assert.equal(manifest.activeCount, active.length);
  assert.equal(manifest.futureCount, future.length);
  assert.equal(manifest.instructionCount, inventory.length);
});

test('embedded assets match on-disk instruction files and drift is detected', () => {
  const result = promptRegistryVerification();
  assert.equal(result.verified, true);
  assert.equal(result.drift.mode, 'disk+embedded');
  assert.equal(result.drift.drifted.length, 0);
  const sync = spawnSync(process.execPath, ['scripts/sync-ai-assets.mjs', '--check'], { encoding: 'utf8' });
  assert.equal(sync.status, 0, sync.stderr);
  assert.equal(JSON.parse(sync.stdout).ok, true);

  const dir = mkdtempSync(join(tmpdir(), 'r1271-instructions-'));
  try {
    cpSync('src/server/ai/instructions', dir, { recursive: true });
    writeFileSync(join(dir, 'shared/identity.md'), `${readFileSync(join(dir, 'shared/identity.md'), 'utf8')}\n<!-- drift -->\n`);
    assert.throws(() => verifyInstructionDrift({ instructionsDir: dir }), { code: 'PROMPT_DISK_DRIFT' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('context schema validation rejects wrong types before composition', () => {
  assert.throws(() => composeInstructionPrompt({ product: 'firewall', operation: 'trial-explanation', context: { action: 'MAYBE' } }),
    { code: 'PROMPT_CONTEXT_INVALID' });
  assert.throws(() => composeInstructionPrompt({ product: 'risk-engine', operation: 'trial-explanation', context: { likelihood: 9, impact: 2, inherent_level: 'HIGH' } }),
    { code: 'PROMPT_CONTEXT_INVALID' });
  assert.ok(OPERATION_CONTEXT_SCHEMAS['secure-chat/trial-completion'].safeParse({ topic: 'privacy', detail: 'brief' }).success);
});

test('full request token budget includes schema framing and output reserve', () => {
  const request = buildSyntheticRequest({
    product: 'secure-chat', operation: 'trial-completion', scenarioId: 'secure-chat-topics-v1',
    parameters: { topic: 'governance', detail: 'brief' },
  });
  assert.equal(assertRequestTokenBudget({
    product: 'secure-chat', operation: 'trial-completion',
    messages: request.messages, maxOutputTokens: 768, modelMaxRequestTokens: 16384,
  }).total < 16384, true);
  assert.throws(() => assertRequestTokenBudget({
    product: 'secure-chat', operation: 'trial-completion',
    messages: request.messages, maxOutputTokens: 768, modelMaxRequestTokens: 100,
  }), { code: 'PROMPT_REQUEST_BUDGET_EXCEEDED' });
});
