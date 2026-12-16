import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';
import { allowSyntheticProcessing } from './helpers/synthetic-processing.mjs';
import { createGroqGateway } from '../src/server/ai/groq-gateway.mjs';
import { database } from '../src/server/kernel/db.mjs';

const url = localDatabaseUrl('R128_BUDGET_TEST_DATABASE_URL');
test('account reservations serialize concurrent requests and keep a failed attempt charged', {skip:!url}, async () => {
  const owner = new pg.Client({connectionString:url});
  await owner.connect();
  const runtime = new URL(url);
  runtime.username='aigas_app_login';
  runtime.password='';
  const model = { approval:{reference:'synthetic-only',noTraining:true,expiresAt:'2099-01-01'},
    providerModel:'qwen/qwen3.8-27b', apiKeyEnv:'GROQ_API_KEY', endpoint:'https://api.groq.com/openai/v1/chat/completions',
    inputOverheadTokens:0,maxRequestTokens:100,maxOutputTokens:20,inputUsdPerMillion:1,outputUsdPerMillion:1 };
  Object.assign(process.env,{ DATABASE_URL:runtime.href,AIGAS_DB_RUNTIME_ROLE:'aigas_runtime', AIGAS_REQUIRE_RLS:'true',
    AIGAS_GROQ_BUDGET_STORE:'postgres', GROQ_MODEL:model.providerModel, GROQ_API_KEY:'synthetic-only',
    AIGAS_GROQ_DAILY_BUDGET_USD:'1', AIGAS_GROQ_MONTHLY_BUDGET_USD:'1' });
  let calls=0;
  const arrived=Promise.withResolvers(), release=Promise.withResolvers();
  const gateway=createGroqGateway({registry:[model], processingGuard:allowSyntheticProcessing, fetchImpl:async()=>{
    calls++;
    arrived.resolve();
    await release.promise;
    if (calls>1) throw new Error('synthetic outage');
    return Response.json({usage:{prompt_tokens:10,completion_tokens:2,total_tokens:12}});
  }});
  const run=()=>gateway({model,messages:[],accounting:{product:'ledger',operation:'trial-explanation'}});
  try {
    await installSchema(owner);
    await assert.rejects(run(),{code:'BUDGET_STORE_UNAVAILABLE'});
    assert.equal(calls,0);
    await owner.query('INSERT INTO aigas_groq_account(singleton,daily_usd,monthly_usd,concurrency,enabled) VALUES(true,0.00012,1,1,true)');
    const first=run();
    await Promise.race([first,arrived.promise]);
    await assert.rejects(run(),{code:'GROQ_CONCURRENCY_LIMIT'});
    release.resolve();
    await first;
    await assert.rejects(run(),{code:'PROVIDER_UNAVAILABLE'});
    await assert.rejects(run(),{code:'BUDGET_CAP_REACHED'});
    assert.equal(calls,2);
    const {rows}=await owner.query('SELECT * FROM aigas_groq_usage ORDER BY started_at');
    assert.equal(rows.length,2);
    assert.equal(rows[0].metadata.product,'ledger');
    assert.equal(rows[0].input_tokens,10);
    assert.equal(rows[0].output_tokens,2);
    assert.equal(Number(rows[0].estimated_usd),0.000012);
    assert.equal(rows[1].outcome,'FAILED');
    assert.equal(rows[1].estimated_usd,rows[1].reserved_usd);
  } finally {
    release.resolve();
    await database().end();
    await owner.end();
  }
});
