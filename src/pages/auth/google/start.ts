import type { APIRoute } from 'astro';
import { startGoogleAuth } from '../../../server/kernel/google-auth.mjs';

export const prerender = false;
export const POST: APIRoute = ({ request }) => startGoogleAuth(request);
