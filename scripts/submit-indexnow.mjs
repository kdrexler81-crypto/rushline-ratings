import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/IndexNow';
const INDEXNOW_KEY = '18a9e081fb274cbaa55f0dd95ce6fda0';
const MAX_URLS_PER_BATCH = 10000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITEMAP_PATH = path.resolve(__dirname, '..', 'public', 'sitemap.xml');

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

async function main() {
  const isDryRun = process.argv.includes('--dry-run');

  if (!fs.existsSync(SITEMAP_PATH)) {
    console.error(`[indexnow] Sitemap not found at ${SITEMAP_PATH}. Run "npm run build" first.`);
    process.exit(1);
  }

  const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const urlList = extractSitemapUrls(xml);

  if (urlList.length === 0) {
    console.error(`[indexnow] No <loc> URLs found in ${SITEMAP_PATH}.`);
    process.exit(1);
  }

  let parsedFirstUrl;
  try {
    parsedFirstUrl = new URL(urlList[0]);
  } catch (err) {
    console.error(`[indexnow] Invalid first <loc> URL "${urlList[0]}": ${err.message}`);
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

    const res = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    const batchLabel = totalBatches > 1 ? ` (batch ${batchNum}/${totalBatches})` : '';
    console.log(`[indexnow] POST ${INDEXNOW_ENDPOINT}${batchLabel} -> HTTP ${res.status} (${batch.length} URLs)`);

    if (res.status !== 200 && res.status !== 202) {
      const responseBody = await res.text().catch(() => '');
      console.error(
        `[indexnow] Submission failed with HTTP ${res.status}${responseBody ? `: ${responseBody}` : ''}`
      );
      process.exit(1);
    }
  }

  console.log(`[indexnow] Submitted ${urlList.length} URLs for ${host} cleanly.`);
}

main().catch((err) => {
  console.error(`[indexnow] Unexpected error: ${err?.stack || err}`);
  process.exit(1);
});
