import { KernelError } from '../../../server/kernel/core.mjs';
import { kernelHandler, exact } from '../../../server/kernel/http.mjs';
import { trialHome, openTrialProduct, startTrial } from '../../../server/kernel/self-service-trial.mjs';
export const prerender=false;
export const GET=kernelHandler(trialHome);
export const POST=kernelHandler(async(identity,workspace,body,request)=>{
 exact(body,['operation','product']);
 if(body.operation==='start' && body.product===undefined)return startTrial(identity,workspace);
 if(body.operation==='open')return openTrialProduct(identity,workspace,body.product);
 throw new KernelError(400,'INVALID_OPERATION','العملية غير صالحة.');
},true);
