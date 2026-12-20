// Pure helpers shared by the workflow scripts. No network, no filesystem, so they are unit-tested
// in test/lib.test.mjs. Everything here treats its input as hostile: the dispatch payload is
// written by our backend but readable by every job, and the check artifacts can be written by App
// code (the build job runs it).

/** Where each target reports. Fixed: the payload names a target, never a URL. */
export const API_BASE = Object.freeze({
  dev: 'https://api-dev.agentskills.co.il',
  prod: 'https://api.agentskills.co.il',
});

/** Public storage for approved listing images, per environment (both URLs are public). */
export const ASSETS_BASE = Object.freeze({
  dev: 'https://grtnztobmegqnqwnnxod.supabase.co/storage/v1/object/public/app-assets',
  prod: 'https://hszmrbmlspnxfpgaqjhl.supabase.co/storage/v1/object/public/app-assets',
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA = /^[0-9a-f]{40}$/;
const NONCE = /^[A-Za-z0-9_-]{43}$/;
const STATUSES = new Set(['pass', 'fail', 'warn', 'error']);

export class PayloadError extends Error {}

/** The repository_dispatch client_payload, checked field by field. Unknown keys are refused. */
export function parsePayload(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new PayloadError('payload is not an object');
  const allowed = ['version_id', 'repo_id', 'sha', 'dispatch_nonce', 'target'];
  for (const k of Object.keys(p)) if (!allowed.includes(k)) throw new PayloadError(`unexpected key: ${k.slice(0, 40)}`);
  if (typeof p.version_id !== 'string' || !UUID.test(p.version_id)) throw new PayloadError('bad version_id');
  if (!Number.isSafeInteger(p.repo_id) || p.repo_id <= 0) throw new PayloadError('bad repo_id');
  if (typeof p.sha !== 'string' || !SHA.test(p.sha)) throw new PayloadError('bad sha');
  if (typeof p.dispatch_nonce !== 'string' || !NONCE.test(p.dispatch_nonce)) throw new PayloadError('bad dispatch_nonce');
  if (!Object.hasOwn(API_BASE, p.target)) throw new PayloadError('bad target');
  return { versionId: p.version_id, repoId: p.repo_id, sha: p.sha, nonce: p.dispatch_nonce, target: p.target };
}

export function targetFrom(value) {
  if (!Object.hasOwn(API_BASE, value)) throw new PayloadError('target must be dev or prod');
  return value;
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const count = (v) => (Number.isSafeInteger(v) && v >= 0 && v <= 100000 ? v : null);
const err = (summary) => ({ status: 'error', summary });

/**
 * One check result from an artifact, rebuilt from known fields only, so nothing extra reaches the
 * backend's strict schema. A missing or malformed result becomes `error`, never a pass.
 */
export function cleanCheck(name, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !STATUSES.has(raw.status)) {
    return name === 'secrets' ? { ...err('no valid result'), findings: 0 }
      : name === 'dependencies' ? { ...err('no valid result'), critical: 0, high: 0 }
      : err('no valid result');
  }
  const out = { status: raw.status };
  const summary = str(raw.summary, 5000);
  if (summary !== undefined) out.summary = summary;
  switch (name) {
    case 'validator':
      if (Array.isArray(raw.details)) out.details = raw.details.slice(0, 200).map((d) => JSON.parse(JSON.stringify(d ?? null)));
      return out;
    case 'build':
      if (Array.isArray(raw.lifecycle_scripts)) {
        out.lifecycle_scripts = raw.lifecycle_scripts.filter((s) => typeof s === 'string').slice(0, 20).map((s) => s.slice(0, 64));
      }
      return out;
    case 'secrets': {
      const findings = count(raw.findings);
      return findings === null ? { ...err('bad findings count'), findings: 0 } : { ...out, findings };
    }
    case 'dependencies': {
      const critical = count(raw.critical);
      const high = count(raw.high);
      return critical === null || high === null ? { ...err('bad counts'), critical: 0, high: 0 } : { ...out, critical, high };
    }
    default:
      throw new Error(`unknown check ${name}`);
  }
}

/** The report body (contracts/app-checks.md). */
export function buildReport(payload, artifacts) {
  return {
    sha: payload.sha,
    nonce: payload.nonce,
    checks: {
      validator: cleanCheck('validator', artifacts.validate?.validator),
      build: cleanCheck('build', artifacts.build?.build),
      secrets: cleanCheck('secrets', artifacts.validate?.secrets),
      dependencies: cleanCheck('dependencies', artifacts.validate?.dependencies),
    },
  };
}

/** Validator JSON output and exit code to a check result. Exit 2 means the validator failed: error. */
export function validatorStatus(exitCode, result) {
  if (exitCode === 2 || !result || typeof result !== 'object') return err('the validator could not run');
  const errors = Array.isArray(result.errors) ? result.errors : [];
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const status = exitCode === 1 || errors.length > 0 ? 'fail' : warnings.length > 0 ? 'warn' : 'pass';
  return {
    status,
    summary: `${errors.length} errors, ${warnings.length} warnings`,
    details: [...errors, ...warnings].slice(0, 200).map((f) => ({ code: f?.code, file: f?.file, line: f?.line, message: f?.message })),
  };
}

/** `npm audit --json` output to a check result: any critical fails, any high warns. */
export function auditStatus(audit) {
  const v = audit?.metadata?.vulnerabilities;
  if (!v || typeof v !== 'object') return { status: 'error', summary: 'npm audit gave no counts', critical: 0, high: 0 };
  const critical = count(v.critical) ?? 0;
  const high = count(v.high) ?? 0;
  const status = critical > 0 ? 'fail' : high > 0 ? 'warn' : 'pass';
  return { status, summary: `${critical} critical, ${high} high`, critical, high };
}

/** gitleaks JSON report (an array of findings) to a check result. Any finding fails. */
export function secretsStatus(report) {
  if (!Array.isArray(report)) return { status: 'error', summary: 'gitleaks gave no report', findings: 0 };
  const findings = Math.min(report.length, 100000);
  return { status: findings > 0 ? 'fail' : 'pass', summary: findings > 0 ? `${findings} possible secrets` : 'no secrets found', findings };
}

const LIFECYCLE = ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish', 'preprepare', 'postprepare'];

/** The install-time scripts a package.json declares. They are listed for the admin, never run. */
export function lifecycleScripts(pkg) {
  const scripts = pkg && typeof pkg.scripts === 'object' && pkg.scripts ? pkg.scripts : {};
  return LIFECYCLE.filter((k) => typeof scripts[k] === 'string');
}

/** The only demo address the site accepts (same rule as the frontend's demoHost). */
export function isDemoUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/.test(u.hostname) &&
      u.port === '' && u.username === '' && u.password === '' && (u.pathname === '/' || u.pathname === '') && !u.search && !u.hash;
  } catch {
    return false;
  }
}

/** FR-009: a demo that loads but differs from its approval screenshot by more than this is `diff`. */
export const MAX_DIFF_RATIO = 0.15;

export function demoStatus({ loaded, diffRatio }) {
  if (!loaded) return 'fail';
  if (typeof diffRatio !== 'number' || Number.isNaN(diffRatio)) return 'ok';
  return diffRatio > MAX_DIFF_RATIO ? 'diff' : 'ok';
}

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
export const isSlug = (s) => typeof s === 'string' && SLUG.test(s);

/** Public URL of an approved image path, each segment encoded. */
export function assetUrl(target, path) {
  if (typeof path !== 'string' || path.includes('..')) return null;
  return `${ASSETS_BASE[targetFrom(target)]}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

const DEMO_STATUSES = new Set(['ok', 'diff', 'fail']);

/**
 * Demo results written by the browse job, which loads untrusted pages. Rebuilt from known fields;
 * duplicate or malformed rows are dropped, never passed on.
 */
export function cleanDemoResults(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.results)) return null;
  const seen = new Set();
  const out = [];
  for (const r of raw.results.slice(0, 1000)) {
    if (!r || !isSlug(r.slug) || !DEMO_STATUSES.has(r.status) || seen.has(r.slug)) continue;
    seen.add(r.slug);
    out.push({ slug: r.slug, status: r.status });
  }
  return out;
}

/** True when the bytes read back are exactly what the validate job hashed. */
export function hashMatches(expectedHex, actualHex) {
  return typeof expectedHex === 'string' && /^[0-9a-f]{64}$/.test(expectedHex) && expectedHex === actualHex;
}

/**
 * Whether the weekly run loads this App's demo (FR-009). A Paused App is checked too: its page
 * stays public and still offers the demo, so a broken one must still fall back to the screenshot
 * (T163 in the monorepo spec). `only` limits a manual run to one slug.
 */
export function wantsDemoCheck(app, only) {
  return Boolean(app) && isSlug(app.slug) && app.demo_state === 'live' && isDemoUrl(app.demo_url) && (!only || app.slug === only);
}
