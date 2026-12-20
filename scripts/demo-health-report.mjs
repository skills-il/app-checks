// Posts the results the browse job wrote. Runs only our code, in a job that never loaded a demo.
// Usage: node scripts/demo-health-report.mjs <dev|prod>
import { API_BASE, cleanDemoResults, targetFrom } from './lib.mjs';
import { oidcToken, postJson, readJsonCapped } from './io.mjs';

const target = targetFrom(process.argv[2]);
const results = cleanDemoResults(readJsonCapped('artifacts/demo-results.json'));
if (results === null) {
  console.error('no valid results from the browse job');
  process.exit(1);
}
console.log(`${target}: ${results.length} results`);
if (results.length === 0) process.exit(0);

const token = await oidcToken('agentskills.co.il/app-demo-health');
const { status, text } = await postJson(`${API_BASE[target]}/v1/internal/app-demo-health`, token, { results });
console.log(`posted to ${target}: HTTP ${status}`);
if (status < 200 || status >= 300) {
  console.error(text);
  process.exit(1);
}
