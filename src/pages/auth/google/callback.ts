import type { APIRoute } from 'astro';
// @ts-expect-error google-auth.mjs is a JavaScript module without a declaration file.
import { finishGoogleAuth } from '../../../server/kernel/google-auth.mjs';

export const prerender = false;
export const GET: APIRoute = ({ request }) => finishGoogleAuth(request);
