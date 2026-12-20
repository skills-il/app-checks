// Small runtime helpers for the workflow scripts (network and files). Logic lives in lib.mjs.
import { readFileSync, statSync } from 'node:fs';

/** The dispatch event's client_payload, as written by GitHub for this run. */
export function eventPayload() {
  const path = process.env.GITHUB_EVENT_PATH;
  if (!path) throw new Error('GITHUB_EVENT_PATH is not set');
  return JSON.parse(readFileSync(path, 'utf8')).client_payload;
}

/** Reads a JSON file an earlier job wrote, refusing anything large. Missing or broken: null. */
export function readJsonCapped(path, maxBytes = 1_000_000) {
  try {
    if (statSync(path).size > maxBytes) return null;
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** An Actions OIDC token for one audience. Needs `id-token: write` on the job. Never logged. */
export async function oidcToken(audience) {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const bearer = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !bearer) throw new Error('no OIDC request env: the job needs permissions id-token: write');
  const res = await fetch(`${url}&audience=${encodeURIComponent(audience)}`, {
    headers: { authorization: `Bearer ${bearer}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`OIDC token request refused: HTTP ${res.status}`);
  const { value } = await res.json();
  if (typeof value !== 'string' || value.split('.').length !== 3) throw new Error('OIDC token missing from response');
  return value;
}

/** POSTs JSON with a bearer token. Redirects are refused, so the token goes only where we aimed it. */
export async function postJson(url, token, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  return { status: res.status, text: (await res.text()).slice(0, 500) };
}

export async function getJson(url) {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}
