import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  API_BASE, PayloadError, parsePayload, buildReport, cleanCheck, validatorStatus, auditStatus,
  secretsStatus, lifecycleScripts, isDemoUrl, demoStatus, assetUrl, isSlug, wantsDemoCheck,
} from '../scripts/lib.mjs';

const good = {
  version_id: '11111111-1111-4111-8111-111111111111',
  repo_id: 1504258740,
  sha: 'a'.repeat(40),
  dispatch_nonce: 'A'.repeat(43),
  target: 'dev',
};

test('a valid payload parses, and only dev or prod targets exist', () => {
  assert.deepEqual(parsePayload(good), { versionId: good.version_id, repoId: good.repo_id, sha: good.sha, nonce: good.dispatch_nonce, target: 'dev' });
  assert.deepEqual(Object.keys(API_BASE).sort(), ['dev', 'prod']);
  assert.equal(API_BASE.prod, 'https://api.agentskills.co.il');
});

test('the payload cannot name a URL or smuggle anything in', () => {
  for (const bad of [
    { ...good, target: 'https://evil.example' },
    { ...good, target: '__proto__' },
    { ...good, target: 'constructor' },
    { ...good, callback_url: 'https://evil.example' },
    { ...good, sha: 'A'.repeat(40) },
    { ...good, sha: 'a'.repeat(39) },
    { ...good, repo_id: '1' },
    { ...good, repo_id: -1 },
    { ...good, version_id: 'x; rm -rf /' },
    { ...good, dispatch_nonce: 'short' },
    null,
    [],
  ]) assert.throws(() => parsePayload(bad), PayloadError);
});

test('a missing or forged artifact never becomes a pass', () => {
  const p = parsePayload(good);
  const r = buildReport(p, {});
  for (const c of Object.values(r.checks)) assert.equal(c.status, 'error');
  assert.deepEqual(r.checks.secrets, { status: 'error', summary: 'no valid result', findings: 0 });
  assert.equal(r.sha, good.sha);
  assert.equal(r.nonce, good.dispatch_nonce);

  const forged = buildReport(p, {
    build: { build: { status: 'pass', summary: 'ok', lifecycle_scripts: ['postinstall'], extra: 'x', validator: { status: 'pass' } } },
    validate: { validator: { status: 'approved' }, secrets: { status: 'pass', findings: -1 }, dependencies: { status: 'pass', critical: 'zero', high: 0 } },
  });
  assert.deepEqual(forged.checks.build, { status: 'pass', summary: 'ok', lifecycle_scripts: ['postinstall'] });
  assert.equal(forged.checks.validator.status, 'error');
  assert.equal(forged.checks.secrets.status, 'error');
  assert.equal(forged.checks.dependencies.status, 'error');
});

test('long text and lists are cut to what the backend accepts', () => {
  const c = cleanCheck('build', { status: 'fail', summary: 'x'.repeat(9000), lifecycle_scripts: Array(50).fill('y'.repeat(100)) });
  assert.equal(c.summary.length, 5000);
  assert.equal(c.lifecycle_scripts.length, 20);
  assert.equal(c.lifecycle_scripts[0].length, 64);
  assert.equal(cleanCheck('validator', { status: 'warn', details: Array(500).fill({}) }).details.length, 200);
});

test('validator, audit and gitleaks results map to statuses', () => {
  assert.equal(validatorStatus(2, null).status, 'error');
  assert.equal(validatorStatus(1, { errors: [{ code: 'x' }], warnings: [] }).status, 'fail');
  assert.equal(validatorStatus(0, { errors: [], warnings: [{ code: 'w' }] }).status, 'warn');
  assert.equal(validatorStatus(0, { errors: [], warnings: [] }).status, 'pass');
  assert.equal(auditStatus({ metadata: { vulnerabilities: { critical: 1, high: 0 } } }).status, 'fail');
  assert.equal(auditStatus({ metadata: { vulnerabilities: { critical: 0, high: 2 } } }).status, 'warn');
  assert.equal(auditStatus({ metadata: { vulnerabilities: { critical: 0, high: 0 } } }).status, 'pass');
  assert.equal(auditStatus({}).status, 'error');
  assert.equal(secretsStatus([]).status, 'pass');
  assert.equal(secretsStatus([{}, {}]).findings, 2);
  assert.equal(secretsStatus(null).status, 'error');
});

test('install-time scripts are listed, not other scripts', () => {
  assert.deepEqual(lifecycleScripts({ scripts: { postinstall: 'x', build: 'next build', prepare: 'y' } }), ['postinstall', 'prepare']);
  assert.deepEqual(lifecycleScripts({}), []);
  assert.deepEqual(lifecycleScripts(null), []);
});

test('only a single-label vercel.app production address is a demo', () => {
  assert.ok(isDemoUrl('https://tip-splitter.vercel.app/'));
  assert.ok(isDemoUrl('https://tip-splitter.vercel.app'));
  for (const bad of [
    'http://tip.vercel.app/', 'https://a.b.vercel.app/', 'https://tip.vercel.app:8443/', 'https://u:p@tip.vercel.app/',
    'https://tip.vercel.app.evil.example/', 'https://tip.vercel.app/admin', 'https://169.254.169.254/', 'javascript:alert(1)', null,
  ]) assert.equal(isDemoUrl(bad), false, String(bad));
});

test('a demo that did not load fails; one that drifted past 15% is diff', () => {
  assert.equal(demoStatus({ loaded: false, diffRatio: 0 }), 'fail');
  assert.equal(demoStatus({ loaded: true, diffRatio: 0.2 }), 'diff');
  assert.equal(demoStatus({ loaded: true, diffRatio: 0.15 }), 'ok');
  assert.equal(demoStatus({ loaded: true }), 'ok');
});

test('image paths are encoded per segment and cannot climb out', () => {
  assert.equal(assetUrl('prod', 'apps/x/screenshot desktop.webp'),
    'https://hszmrbmlspnxfpgaqjhl.supabase.co/storage/v1/object/public/app-assets/apps/x/screenshot%20desktop.webp');
  assert.equal(assetUrl('dev', '../secret'), null);
  assert.throws(() => assetUrl('staging', 'a'), PayloadError);
  assert.ok(isSlug('rent-ledger'));
  assert.equal(isSlug('Rent'), false);
});

import { cleanDemoResults, hashMatches } from '../scripts/lib.mjs';

test('demo results from the browse job are rebuilt, deduplicated and capped', () => {
  assert.deepEqual(cleanDemoResults({ results: [
    { slug: 'a', status: 'ok', extra: 1 }, { slug: 'a', status: 'fail' }, { slug: 'Bad', status: 'ok' },
    { slug: 'b', status: 'approved' }, { slug: 'c', status: 'diff' },
  ] }), [{ slug: 'a', status: 'ok' }, { slug: 'c', status: 'diff' }]);
  assert.equal(cleanDemoResults(null), null);
  assert.equal(cleanDemoResults({ results: Array.from({ length: 2000 }, (_, i) => ({ slug: `s${i}`, status: 'ok' })) }).length, 1000);
});

test('the validate result is used only when its hash matches the one the validate job output', () => {
  const h = 'a'.repeat(64);
  assert.ok(hashMatches(h, h));
  assert.equal(hashMatches(h, 'b'.repeat(64)), false);
  assert.equal(hashMatches('', ''), false);
  assert.equal(hashMatches(undefined, undefined), false);
});

test('wantsDemoCheck: a Paused App is still checked, since its page still shows the demo (T163)', () => {
  const a = { slug: 'tip-splitter', demo_state: 'live', paused: false, demo_url: 'https://tip-splitter.vercel.app/' };
  assert.equal(wantsDemoCheck(a, null), true);
  assert.equal(wantsDemoCheck({ ...a, paused: true }, null), true);
  assert.equal(wantsDemoCheck({ ...a, demo_state: 'screenshot' }, null), false);
  assert.equal(wantsDemoCheck({ ...a, demo_url: 'https://evil.example/' }, null), false);
  assert.equal(wantsDemoCheck({ ...a, slug: '../x' }, null), false);
  assert.equal(wantsDemoCheck(a, 'other-app'), false);
  assert.equal(wantsDemoCheck(a, 'tip-splitter'), true);
});
