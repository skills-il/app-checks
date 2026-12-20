// The `report` job: trusted code only. Reads the two artifacts as data, rebuilds the report from
// known fields, mints an OIDC token and posts it to the backend that sent the dispatch.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { API_BASE, buildReport, hashMatches, parsePayload } from './lib.mjs';
import { eventPayload, oidcToken, postJson, readJsonCapped } from './io.mjs';

const payload = parsePayload(eventPayload());
// The validate result counts only if it is byte for byte what the validate job hashed.
const vPath = 'artifacts/validate/validate-result.json';
const vHash = existsSync(vPath) ? createHash('sha256').update(readFileSync(vPath)).digest('hex') : null;
const validate = hashMatches(process.env.VALIDATE_SHA256, vHash) ? readJsonCapped(vPath) : null;
if (!validate) console.log('validate result missing or not the one the validate job wrote: reported as error');

const report = buildReport(payload, {
  validate,
  build: readJsonCapped('artifacts/build/build-result.json'),
});

for (const [name, c] of Object.entries(report.checks)) console.log(`${name}: ${c.status}`);

const token = await oidcToken('agentskills.co.il/app-checks');
const url = `${API_BASE[payload.target]}/v1/internal/app-checks/${payload.versionId}`;
const { status, text } = await postJson(url, token, report);
console.log(`posted to ${payload.target}: HTTP ${status}`);
if (status < 200 || status >= 300) {
  // 401: stale nonce (a newer dispatch replaced it) or a token the backend refused.
  // 409: the SHA is not the version's. Both leave the version as it was.
  console.error(text);
  process.exit(1);
}
