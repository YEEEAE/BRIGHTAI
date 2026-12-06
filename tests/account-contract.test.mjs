import test from 'node:test';
import assert from 'node:assert/strict';
import { authOperations, resolveRoute } from '../src/server/api/routes.mjs';
import { authBodySchemas, requestSchemaFor } from '../src/server/api/request-schemas.mjs';
import { responseSchemas } from '../src/server/api/response-schemas.mjs';

test('account routes and auth operations enforce strict request contracts', () => {
  for (const [op, method] of Object.entries({'update-user':'POST','change-password':'POST','list-sessions':'GET','list-accounts':'GET','revoke-session':'POST','revoke-other-sessions':'POST'})) assert.equal(authOperations[op], method);
  assert(authBodySchemas['update-user'].safeParse({name:'Ab'}).success);
  assert(!authBodySchemas['update-user'].safeParse({name:'A',role:'ADMIN'}).success);
  assert(!authBodySchemas['change-password'].safeParse({currentPassword:'x',newPassword:'short'}).success);
  assert(authBodySchemas['revoke-session'].safeParse({token:'abc'}).success);
  assert(!authBodySchemas['revoke-other-sessions'].safeParse({token:'abc'}).success);
  const schema = requestSchemaFor('/app/api/account/deletion','POST');
  assert(schema.safeParse({operation:'request',confirmation:'DELETE',reason:' abc '}).success);
  assert(!schema.safeParse({operation:'request',confirmation:'delete'}).success);
  assert(!schema.safeParse({operation:'cancel',reason:'abc'}).success);
  assert(resolveRoute('/app/api/account/export'));
});
test('account response contracts reject malformed session and deletion data', () => {
  assert(responseSchemas['POST /auth/api/revoke-session'].safeParse({status:true}).success);
  assert(!responseSchemas['POST /auth/api/revoke-session'].safeParse({status:false}).success);
  assert(!responseSchemas['GET /auth/api/list-sessions'].safeParse([{id:'a'}]).success);
  assert(responseSchemas['GET /app/api/account/deletion'].safeParse({request:null}).success);
});
