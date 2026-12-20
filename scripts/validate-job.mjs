// The `validate` job: runs no App code. Inputs are files the workflow already fetched:
//   app/                     the App at the pinned SHA
//   out/validator.json + out/validator.exit   from tools/app-validator.cjs
//   out/gitleaks.json        from gitleaks
//   out/audit.json           from npm audit --package-lock-only, or absent
// Writes out/validate-result.json for the report job.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { auditStatus, secretsStatus, validatorStatus } from './lib.mjs';
import { readJsonCapped } from './io.mjs';

const exitCode = Number(existsSync('out/validator.exit') ? readFileSync('out/validator.exit', 'utf8').trim() : '2');
const validator = validatorStatus(exitCode, readJsonCapped('out/validator.json'));
const secrets = secretsStatus(readJsonCapped('out/gitleaks.json', 5_000_000));

let dependencies;
if (existsSync('out/audit-refused')) {
  dependencies = { status: 'error', summary: 'npm-shrinkwrap.json is a symbolic link, so the audit could not read it.', critical: 0, high: 0 };
} else if (existsSync('app/package-lock.json')) {
  dependencies = auditStatus(readJsonCapped('out/audit.json', 20_000_000));
} else {
  dependencies = {
    status: 'warn',
    summary: 'No package-lock.json, so npm audit could not run. pnpm-lock.yaml and yarn.lock are not audited yet.',
    critical: 0,
    high: 0,
  };
}

writeFileSync('out/validate-result.json', JSON.stringify({ validator, secrets, dependencies }));
console.log(`validator: ${validator.status}, secrets: ${secrets.status}, dependencies: ${dependencies.status}`);
