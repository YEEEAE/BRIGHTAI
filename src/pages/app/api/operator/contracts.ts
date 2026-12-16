import { kernelHandler } from '../../../../server/kernel/http.mjs';
import { applyContract } from '../../../../server/kernel/commercial.mjs';
export const prerender = false;
export const POST = kernelHandler(applyContract, true);
