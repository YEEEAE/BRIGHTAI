import { kernelHandler } from '../../../../server/kernel/http.mjs';
import { readDeletion, mutateDeletion } from '../../../../server/kernel/account.mjs';
export const prerender = false;
export const GET = kernelHandler(readDeletion);
export const POST = kernelHandler((identity, workspace, body) => mutateDeletion(identity, body), true);
