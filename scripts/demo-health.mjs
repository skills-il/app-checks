// Weekly Live demo health (FR-009). For every published, not-Paused App whose demo is live: load
// the demo once in a fresh browser context at 1440x900, compare it with the approval screenshot,
// and post one batch to the backend. The backend counts failures across weeks and decides; this
// script only reports what it saw. Usage: node scripts/demo-health.mjs <dev|prod> [slug]
import { chromium } from 'playwright';
import { API_BASE, assetUrl, demoStatus, isDemoUrl, isSlug, targetFrom } from './lib.mjs';
import { getJson, oidcToken, postJson } from './io.mjs';

const target = targetFrom(process.argv[2]);
const only = process.argv[3] && isSlug(process.argv[3]) ? process.argv[3] : null;
const api = API_BASE[target];

async function liveDemos() {
  const out = [];
  for (let page = 1; page <= 50; page++) {
    const { items, total, page_size } = await getJson(`${api}/v1/apps?page=${page}`);
    for (const a of items ?? []) {
      if (isSlug(a.slug) && a.demo_state === 'live' && !a.paused && isDemoUrl(a.demo_url) && (!only || a.slug === only)) out.push(a);
    }
    if (!items?.length || page * page_size >= total) break;
  }
  return out;
}

/** Share of pixels that differ by more than ~10% on any channel, measured in a blank page. */
async function diffRatio(browser, shotPng, approvalDataUrl) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(
      async ({ a, b }) => {
        const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
        const [ia, ib] = await Promise.all([load(a), load(b)]);
        const W = 1440, H = 900;
        const px = (img) => { const c = new OffscreenCanvas(W, H); const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; };
        const pa = px(ia), pb = px(ib);
        let differing = 0;
        for (let i = 0; i < pa.length; i += 4) {
          if (Math.abs(pa[i] - pb[i]) > 25 || Math.abs(pa[i + 1] - pb[i + 1]) > 25 || Math.abs(pa[i + 2] - pb[i + 2]) > 25) differing++;
        }
        return differing / (W * H);
      },
      { a: `data:image/png;base64,${shotPng.toString('base64')}`, b: approvalDataUrl },
    );
  } catch {
    return undefined; // No comparison possible: judged on loading alone.
  } finally {
    await page.close();
  }
}

async function check(browser, app) {
  let shot;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: false, serviceWorkers: 'block' });
  try {
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const res = await page.goto(app.demo_url, { waitUntil: 'load', timeout: 30000 });
    if (!res || res.status() >= 400) return 'fail';
    await page.waitForTimeout(2000);
    shot = await page.screenshot({ type: 'png' });
  } catch {
    return 'fail';
  } finally {
    await ctx.close();
  }
  let ratio;
  try {
    const detail = await getJson(`${api}/v1/apps/${app.slug}`);
    const desktop = (detail.media ?? []).find((m) => m.kind === 'screenshot_desktop');
    const url = desktop ? assetUrl(target, desktop.path) : null;
    if (url) {
      // Fetched here and passed as a data URL, so the canvas is never tainted by another origin.
      const img = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
      const type = img.headers.get('content-type') ?? '';
      const bytes = Buffer.from(await img.arrayBuffer());
      if (img.ok && /^image\/(png|jpeg|webp)$/.test(type) && bytes.length <= 10_000_000) {
        ratio = await diffRatio(browser, shot, `data:${type};base64,${bytes.toString('base64')}`);
      }
    }
  } catch {
    ratio = undefined;
  }
  console.log(`${app.slug}: loaded, diff ${ratio === undefined ? 'n/a' : ratio.toFixed(3)}`);
  return demoStatus({ loaded: true, diffRatio: ratio });
}

const apps = await liveDemos();
console.log(`${target}: ${apps.length} live demos`);
const browser = await chromium.launch();
const results = [];
for (const app of apps.slice(0, 1000)) results.push({ slug: app.slug, status: await check(browser, app) });
await browser.close();

for (const r of results) console.log(`${r.slug}: ${r.status}`);
if (results.length === 0) process.exit(0);

const token = await oidcToken('agentskills.co.il/app-demo-health');
const { status, text } = await postJson(`${api}/v1/internal/app-demo-health`, token, { results });
console.log(`posted ${results.length} results to ${target}: HTTP ${status}`);
if (status < 200 || status >= 300) {
  console.error(text);
  process.exit(1);
}
