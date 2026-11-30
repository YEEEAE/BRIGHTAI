import type { APIRoute } from 'astro';
import { buildOpenApi } from '../../server/api/openapi.mjs';

export const prerender = true;

export const GET: APIRoute = () => Response.json(buildOpenApi());
