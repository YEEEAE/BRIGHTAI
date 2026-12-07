import { KernelError } from '../../../server/kernel/core.mjs';
import { kernelHandler, exact } from '../../../server/kernel/http.mjs';
import { summary, touchSessionForRequest } from '../../../server/trial/service.mjs';
import { trialHome, openTrialProduct } from '../../../server/kernel/self-service-trial.mjs';
export const prerender=false;
export const GET=kernelHandler(trialHome);
export const POST=kernelHandler(async(identity,workspace,body,request)=>{
 exact(body,['operation','product']);
 if(body.operation==='start' && body.product===undefined){
  await touchSessionForRequest(identity,request);
  const active = await summary(identity,workspace);
  if(active.tenant_id) return {tenantId:active.tenant_id};
  const home = await trialHome(identity,workspace);
  if(home.tenantId) return {tenantId:home.tenantId};
  throw new KernelError(409,'TRIAL_CONSENT_REQUIRED','وافق على الشروط من مساحة تجربة الحوكمة.');
 }
 if(body.operation==='open')return openTrialProduct(identity,workspace,body.product);
 throw new KernelError(400,'INVALID_OPERATION','العملية غير صالحة.');
},true);
