/* index.ts - the greek-api Cloudflare Worker (v1 HTTP surface).
 *
 * Routes (frozen, additive-only, docs/API.md):
 *   GET  /v1/parse?form=...&max=...
 *   GET  /v1/lemma/{headword}
 *   GET  /v1/version
 *   GET  /v1/health
 * Everything else falls through to the static assets binding (the
 * docs page and openapi.json are served from public/, unmetered).
 *
 * Free-tier rules: GET responses are edge-cacheable for a day (a form
 * never changes meaning), CORS is open, errors are JSON problem
 * details, and a parse costs at most two batched D1 queries
 * (src/worker/core.ts). The D1 database is derived data, reseeded
 * from git by the deploy workflow.
 * Code: MIT License. */

import {
  parse as apiParse, lemma as apiLemma, version as apiVersion, health as apiHealth,
  ApiError, type ParseResponse
} from '../api.ts';
import type { DictEntry } from '../engine/types.ts';
import type { D1Database } from '../d1.ts';
import { prefetchCore, fetchLemmaEntry, fetchCounts } from './core.ts';

export interface Env {
  DB: D1Database;
  ASSETS?: { fetch(input: RequestInfo, init?: RequestInit): Promise<Response> };
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type'
};
const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  ...CORS
};

function problem(err: ApiError): Response {
  const body: Record<string, unknown> = {
    type: err.type, title: err.title, status: err.status
  };
  if (err.detail !== undefined) body.detail = err.detail;
  return new Response(JSON.stringify(body), { status: err.status, headers: JSON_HEADERS });
}

function internalError(): Response {
  return problem(new ApiError(500, 'https://greek-api/errors/internal',
    'Internal error', 'An unexpected error occurred.'));
}

function jsonOk(data: unknown, cacheSeconds: number | null): Response {
  const headers: Record<string, string> = { ...JSON_HEADERS };
  headers['cache-control'] = cacheSeconds === null
    ? 'no-store'
    : 'public, max-age=' + cacheSeconds;
  return new Response(JSON.stringify(data), { status: 200, headers });
}

async function routeParse(env: Env, url: URL): Promise<Response> {
  const form = url.searchParams.get('form') ?? '';
  const rawMax = url.searchParams.get('max');
  const opts = rawMax === null ? undefined : { max: Number(rawMax) };
  const core = await prefetchCore(env.DB, form);
  const body: ParseResponse = apiParse(core, form, opts);
  return jsonOk(body, 86400);
}

async function routeLemma(env: Env, headwordRaw: string): Promise<Response> {
  /* engine.lemma() matches on the NFC headword; D1 compares TEXT
   * exactly, so normalize and trim before the query. */
  const headword = headwordRaw.trim().normalize('NFC');
  const entry: DictEntry | null = await fetchLemmaEntry(env.DB, headword);
  const core = { lemma: () => entry };
  return jsonOk(apiLemma(core, headword), 86400);
}

async function routeHealth(env: Env): Promise<Response> {
  const c = await fetchCounts(env.DB);
  return jsonOk(apiHealth({ stats: () => ({ entries: c.lemmas, forms: c.forms, stems: c.stems }) }), null);
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path.startsWith('/v1/')) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (request.method !== 'GET') {
      return problem(new ApiError(404, 'https://greek-api/errors/not-found',
        'Unknown endpoint', 'The v1 API serves GET requests only.'));
    }
    try {
      if (path === '/v1/parse') return await routeParse(env, url);
      if (path === '/v1/version') return jsonOk(apiVersion(), 86400);
      if (path === '/v1/health') return await routeHealth(env);
      if (path.startsWith('/v1/lemma/')) {
        return await routeLemma(env, decodeURIComponent(path.slice('/v1/lemma/'.length)));
      }
      return problem(new ApiError(404, 'https://greek-api/errors/not-found',
        'Unknown endpoint', 'No v1 endpoint at this path.'));
    } catch (e) {
      if (e instanceof ApiError) return problem(e);
      return internalError();
    }
  }

  /* static docs (public/) or 404 */
  if (env.ASSETS) return env.ASSETS.fetch(request);
  return problem(new ApiError(404, 'https://greek-api/errors/not-found',
    'Unknown endpoint', 'No endpoint at this path.'));
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handleRequest(request, env)
};
