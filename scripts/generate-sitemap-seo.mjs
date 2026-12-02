/**
 * DriveLedger | Curated XML Sitemap Generator
 *
 * Generates public/sitemap.xml at build-time containing exclusively high-value,
 * non-duplicative `index, follow` canonical URLs governed by `seoIndexingConfig.js`:
 * 1. Core workspace, directory & editorial routes (11 canonical URLs)
 * 2. Legal & governance routes (6 canonical URLs)
 * 3. Substantive Brand Hub pages with >= 3 distinct models (/vehicles/:brand)
 * 4. In-Depth Technical Buyer Guides (/guides/:slug)
 * 5. Primary Consolidated Vehicle Dossiers (/tco/:presetId, deduplicated)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { GUIDES_DATA } from '../src/data/guidesData.js';
import {
  getCanonicalIndexablePresets,
  getIndexableBrands,
} from '../src/config/seoIndexingConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SITEMAP_PATH = path.resolve(ROOT_DIR, 'public', 'sitemap.xml');

const SITE_ORIGIN = 'https://mydriveledger.com';
const TODAY = new Date().toISOString().split('T')[0];

function escapeXml(unsafe) {
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateSitemapXml() {
  const urlEntries = [];
  const addedUrls = new Set();

  function addUrl(loc, priority = '0.8', changefreq = 'weekly') {
    const cleanLoc = loc.trim();
    if (addedUrls.has(cleanLoc)) return;
    addedUrls.add(cleanLoc);
    urlEntries.push({
      loc: escapeXml(cleanLoc),
      lastmod: TODAY,
      changefreq,
      priority,
    });
  }

  // 1. Core Platform & Editorial Routes (11 URLs)
  addUrl(`${SITE_ORIGIN}/`, '1.0', 'daily');
  addUrl(`${SITE_ORIGIN}/tco`, '0.9', 'weekly');
  addUrl(`${SITE_ORIGIN}/risk-matrix`, '0.9', 'weekly');
  addUrl(`${SITE_ORIGIN}/obd-estimator`, '0.9', 'weekly');
  addUrl(`${SITE_ORIGIN}/compare`, '0.9', 'weekly');
  addUrl(`${SITE_ORIGIN}/checklist`, '0.9', 'weekly');
  addUrl(`${SITE_ORIGIN}/vehicles`, '0.9', 'weekly');
  addUrl(`${SITE_ORIGIN}/guides`, '0.9', 'weekly');
  addUrl(`${SITE_ORIGIN}/methodology`, '0.85', 'monthly');
  addUrl(`${SITE_ORIGIN}/about`, '0.8', 'monthly');
  addUrl(`${SITE_ORIGIN}/contact`, '0.8', 'monthly');

  // 2. Legal & Governance Routes (6 URLs)
  addUrl(`${SITE_ORIGIN}/privacy`, '0.7', 'monthly');
  addUrl(`${SITE_ORIGIN}/terms`, '0.7', 'monthly');
  addUrl(`${SITE_ORIGIN}/cookies`, '0.7', 'monthly');
  addUrl(`${SITE_ORIGIN}/disclaimer`, '0.7', 'monthly');
  addUrl(`${SITE_ORIGIN}/affiliate-disclosure`, '0.7', 'monthly');
  addUrl(`${SITE_ORIGIN}/do-not-sell`, '0.7', 'monthly');

  // 3. In-Depth Technical Buyer Guides (/guides/:slug)
  for (const guide of GUIDES_DATA) {
    addUrl(`${SITE_ORIGIN}/guides/${guide.slug}`, '0.88', 'weekly');
  }

  // 4. Substantive Brand Hub Pages (/vehicles/:brand, >= 3 distinct models)
  for (const brand of getIndexableBrands()) {
    addUrl(`${SITE_ORIGIN}/vehicles/${brand.slug}`, '0.85', 'weekly');
  }

  // 5. Consolidated Flagship Vehicle Dossier Pages (/tco/:presetId, deduplicated)
  for (const preset of getCanonicalIndexablePresets()) {
    addUrl(`${SITE_ORIGIN}/tco/${preset.id}`, '0.82', 'weekly');
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urlEntries
      .map(
        (entry) => `  <url>
    <loc>${entry.loc}</loc>
    <lastmod>${entry.lastmod}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
      )
      .join('\n'),
    '</urlset>',
  ].join('\n');

  return { xml, count: urlEntries.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const { xml, count } = generateSitemapXml();
    fs.writeFileSync(SITEMAP_PATH, xml, 'utf8');
    console.log(`[Sitemap Generator] Successfully generated ${count} curated canonical URLs at ${SITEMAP_PATH}`);
  } catch (err) {
    console.error('[Sitemap Generator] Failed to generate sitemap.xml:', err);
    process.exit(1);
  }
}
