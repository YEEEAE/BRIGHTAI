import type { APIRoute } from 'astro';
import { measurementStatusResponse } from '../../server/observability/measurement-status.mjs';
export const prerender = false;
// State, property and server time only: no credentials, tenant or session.
export const GET: APIRoute = () => measurementStatusResponse();
