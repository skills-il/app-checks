// The `build` job: this one runs App code (next build runs the App's config), so it has no
// secrets, no token and no permissions, and its result can only ever describe the build. The
// report job reads that result as untrusted data.
import { spawnSync } from 'node:child_process';
import { chownSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { lifecycleScripts } from './lib.mjs';

mkdirSync('out', { recursive: true });
const write = (build) => {
  writeFileSync('out/build-result.json', JSON.stringify({ build }));
  console.log(`build: ${build.status}`);
};

// App code sees only what a build needs, never the runner's ACTIONS_* or GITHUB_* values.
const BUILD_ENV = { PATH: process.env.PATH, HOME: '/tmp/app-home', CI: '1', NEXT_TELEMETRY_DISABLED: '1' };
mkdirSync(BUILD_ENV.HOME, { recursive: true });
// In the workflow container App code runs as the image's `node` user (uid 1000), never as root.
const APP_USER = process.getuid?.() === 0 ? { uid: 1000, gid: 1000 } : {};
if (APP_USER.uid !== undefined) chownSync(BUILD_ENV.HOME, APP_USER.uid, APP_USER.gid);

function run(cmd, args, minutes) {
  const r = spawnSync(cmd, args, { cwd: 'app', stdio: 'inherit', timeout: minutes * 60_000, env: BUILD_ENV, ...APP_USER });
  return r.status === 0;
}

if (!existsSync('app/package.json')) {
  write({ status: 'fail', summary: 'package.json is missing' });
  process.exit(0);
}

let pkg;
try {
  pkg = JSON.parse(readFileSync('app/package.json', 'utf8'));
} catch {
  write({ status: 'fail', summary: 'package.json is not valid JSON' });
  process.exit(0);
}
// Listed before anything runs, from the file as submitted.
const lifecycle_scripts = lifecycleScripts(pkg);

let installed;
if (existsSync('app/package-lock.json')) {
  installed = run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], 10);
} else if (existsSync('app/pnpm-lock.yaml')) {
  installed = run('corepack', ['pnpm', 'install', '--frozen-lockfile', '--ignore-scripts'], 10);
} else {
  write({ status: 'fail', summary: 'No lockfile: the build needs package-lock.json or pnpm-lock.yaml.', lifecycle_scripts });
  process.exit(0);
}
if (!installed) {
  write({ status: 'fail', summary: 'Installing dependencies from the lockfile failed (install scripts were not run).', lifecycle_scripts });
  process.exit(0);
}

const built = run('npx', ['--no-install', 'next', 'build'], 15);
const note = lifecycle_scripts.length ? ` Install scripts were skipped: ${lifecycle_scripts.join(', ')}.` : '';
write(built
  ? { status: 'pass', summary: `next build succeeded.${note}`, lifecycle_scripts }
  : { status: 'fail', summary: `next build failed.${note}`, lifecycle_scripts });
