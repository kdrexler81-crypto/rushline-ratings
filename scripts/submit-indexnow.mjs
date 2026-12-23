import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/IndexNow';
const INDEXNOW_KEY = '18a9e081fb274cbaa55f0dd95ce6fda0';
const MAX_URLS_PER_BATCH = 10000;
const REQUEST_TIMEOUT_MS = 10000;
const KEY_CHECK_MAX_ATTEMPTS = 3;
const KEY_CHECK_DELAY_MS = 1500;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITEMAP_PATH = path.resolve(__dirname, '..', 'public', 'sitemap.xml');

const isVercelProdMode = process.argv.includes('--vercel-prod');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractSitemapUrls(xml) {
  const urls = [];
  const seen = new Set();
  const locRegex = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
  let match;
  while ((match = locRegex.exec(xml)) !== null) {
    const url = decodeXmlEntities(match[1].trim());
    if (url && !seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  }
  return urls;
}

async function verifyKeyFileLive(keyLocation) {
  let lastReason = 'unknown error';

  for (let attempt = 1; attempt <= KEY_CHECK_MAX_ATTEMPTS; attempt += 1) {
    try {
      const res = await fetchWithTimeout(keyLocation, { method: 'GET' });
      const body = (await res.text().catch(() => '')).trim();
      if (res.status === 200 && body === INDEXNOW_KEY) {
        console.log(`[indexnow] Verified live key file at ${keyLocation} (attempt ${attempt}/${KEY_CHECK_MAX_ATTEMPTS}).`);
        return true;
      }
      lastReason = `HTTP ${res.status}${body !== INDEXNOW_KEY ? ' (body mismatch)' : ''}`;
    } catch (err) {
      lastReason = err?.name === 'AbortError' ? 'request timed out' : err?.message || String(err);
    }

    if (attempt < KEY_CHECK_MAX_ATTEMPTS) {
      console.warn(
        `[indexnow] Key file check attempt ${attempt}/${KEY_CHECK_MAX_ATTEMPTS} failed (${lastReason}); retrying in ${KEY_CHECK_DELAY_MS}ms...`
      );
      await sleep(KEY_CHECK_DELAY_MS);
    }
  }

  console.warn(
    `[indexnow] Warning: Key file at ${keyLocation} was not live after ${KEY_CHECK_MAX_ATTEMPTS} attempts (${lastReason}). Skipping IndexNow submission without failing deploy.`
  );
  return false;
}

function isTransientStatus(status) {
  return status === 403 || status === 429 || status >= 500;
}

async function main() {
  const isDryRun = process.argv.includes('--dry-run');

  if (isVercelProdMode && process.env.VERCEL_ENV !== 'production') {
    console.log('[indexnow] Skipping (VERCEL_ENV !== production)');
    return;
  }

  if (!fs.existsSync(SITEMAP_PATH)) {
    const message = `[indexnow] Sitemap not found at ${SITEMAP_PATH}. Run "npm run build" first.`;
    if (isVercelProdMode) {
      console.warn(`${message} Skipping without failing deploy.`);
      return;
    }
    console.error(message);
    process.exit(1);
  }

  const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const urlList = extractSitemapUrls(xml);

  if (urlList.length === 0) {
    const message = `[indexnow] No <loc> URLs found in ${SITEMAP_PATH}.`;
    if (isVercelProdMode) {
      console.warn(`${message} Skipping without failing deploy.`);
      return;
    }
    console.error(message);
    process.exit(1);
  }

  let parsedFirstUrl;
  try {
    parsedFirstUrl = new URL(urlList[0]);
  } catch (err) {
    const message = `[indexnow] Invalid first <loc> URL "${urlList[0]}": ${err.message}`;
    if (isVercelProdMode) {
      console.warn(`${message} Skipping without failing deploy.`);
      return;
    }
    console.error(message);
    process.exit(1);
  }

  const host = parsedFirstUrl.host;
  const keyLocation = `https://${host}/${INDEXNOW_KEY}.txt`;

  if (isDryRun) {
    console.log('[indexnow] Dry run (no network request sent)');
    console.log(`  host:        ${host}`);
    console.log(`  keyLocation: ${keyLocation}`);
    console.log(`  urlCount:    ${urlList.length}`);
    console.log('  first 5 URLs:');
    urlList.slice(0, 5).forEach((u, idx) => {
      console.log(`    ${idx + 1}. ${u}`);
    });
    return;
  }

  if (isVercelProdMode) {
    const keyLive = await verifyKeyFileLive(keyLocation);
    if (!keyLive) {
      return;
    }
  }

  const totalBatches = Math.ceil(urlList.length / MAX_URLS_PER_BATCH);

  for (let i = 0; i < urlList.length; i += MAX_URLS_PER_BATCH) {
    const batch = urlList.slice(i, i + MAX_URLS_PER_BATCH);
    const batchNum = Math.floor(i / MAX_URLS_PER_BATCH) + 1;
    const payload = {
      host,
      key: INDEXNOW_KEY,
      keyLocation,
      urlList: batch,
    };

    let res;
    try {
      res = await fetchWithTimeout(INDEXNOW_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      const reason = err?.name === 'AbortError' ? 'network timeout' : err?.message || String(err);
      if (isVercelProdMode) {
        console.warn(`[indexnow] Warning: Submission failed (${reason}). Exiting 0 to protect production deploy.`);
        return;
      }
      console.error(`[indexnow] Submission failed (${reason}).`);
      process.exit(1);
    }

    const batchLabel = totalBatches > 1 ? ` (batch ${batchNum}/${totalBatches})` : '';
    console.log(`[indexnow] POST ${INDEXNOW_ENDPOINT}${batchLabel} -> HTTP ${res.status} (${batch.length} URLs)`);

    if (res.status !== 200 && res.status !== 202) {
      const responseBody = await res.text().catch(() => '');
      const detail = responseBody ? `: ${responseBody}` : '';
      if (isVercelProdMode) {
        const label = isTransientStatus(res.status) ? 'transient error' : 'non-200/202 response';
        console.warn(
          `[indexnow] Warning: IndexNow returned ${label} HTTP ${res.status}${detail}. Exiting 0 to protect production deploy.`
        );
        return;
      }
      console.error(`[indexnow] Submission failed with HTTP ${res.status}${detail}`);
      process.exit(1);
    }
  }

  console.log(`[indexnow] Submitted ${urlList.length} URLs for ${host} cleanly.`);
}

main().catch((err) => {
  if (isVercelProdMode) {
    console.warn(`[indexnow] Warning: Unexpected error (${err?.message || err}). Exiting 0 to protect production deploy.`);
    return;
  }
  console.error(`[indexnow] Unexpected error: ${err?.stack || err}`);
  process.exit(1);
});
