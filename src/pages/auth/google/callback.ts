import type { APIRoute } from 'astro';
import { finishGoogleAuth } from '../../../server/kernel/google-auth.mjs';

export const prerender = false;
export const GET: APIRoute = ({ request }) => finishGoogleAuth(request);
