import { kernelHandler } from '../../../../server/kernel/http.mjs';
import { exportAccount } from '../../../../server/kernel/account.mjs';
export const prerender = false;
export const GET = kernelHandler(exportAccount);
