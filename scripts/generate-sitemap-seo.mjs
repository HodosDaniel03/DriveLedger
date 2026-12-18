/**
 * DriveLedger v3.0 | Regional & Quality-Gated XML Sitemap Suite Generator
 *
 * Emits split sitemaps governed by the 4-rule pSEO Quality Gate & Batching Engine:
 * - public/sitemap-index.xml (XML Sitemap Index for Google Search Console batch tracking)
 * - public/sitemap-core.xml  (Core calculators, Smart Buyer Tools, Legal & 22 Buyer Guides)
 * - public/sitemap-us.xml    (Quality-Gated /us/* routes strictly sold in North America)
 * - public/sitemap-uk.xml    (Quality-Gated /uk/* routes strictly sold in the United Kingdom)
 * - public/sitemap-eu.xml    (Quality-Gated /eu/* routes strictly sold in Europe, incl. Opel)
 * - public/sitemap.xml       (Consolidated Wave-1 canonical <urlset> with zero redirecting/thin URLs)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { GUIDES_DATA } from '../src/data/guidesData.js';
import {
  SUPPORTED_REGIONS,
  buildRegionalPath,
} from '../src/data/regionalMarkets.js';
import {
  ACTIVE_PSEO_BATCH_WAVE,
  getCanonicalIndexablePresets,
  getIndexableBrands,
  evaluateRouteQualityGate,
} from '../src/config/seoIndexingConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');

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

function serializeUrlsetXml(entries) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries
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
}

function serializeSitemapIndexXml(sitemapNames) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    sitemapNames
      .map(
        (name) => `  <sitemap>
    <loc>${escapeXml(`${SITE_ORIGIN}/${name}`)}</loc>
    <lastmod>${TODAY}</lastmod>
  </sitemap>`
      )
      .join('\n'),
    '</sitemapindex>',
  ].join('\n');
}

const REGIONAL_TOOL_ROOTS = [
  { bare: '/', priority: '0.95', changefreq: 'daily' },
  { bare: '/tco', priority: '0.9', changefreq: 'weekly' },
  { bare: '/risk-matrix', priority: '0.9', changefreq: 'weekly' },
  { bare: '/obd-estimator', priority: '0.9', changefreq: 'weekly' },
  { bare: '/compare', priority: '0.9', changefreq: 'weekly' },
  { bare: '/checklist', priority: '0.9', changefreq: 'weekly' },
  { bare: '/car-finder', priority: '0.89', changefreq: 'weekly' },
  { bare: '/quote-checker', priority: '0.88', changefreq: 'weekly' },
  { bare: '/budget-matcher', priority: '0.88', changefreq: 'weekly' },
  { bare: '/deal-analyzer', priority: '0.88', changefreq: 'weekly' },
  { bare: '/vin-lookup', priority: '0.88', changefreq: 'weekly' },
  { bare: '/service-log', priority: '0.86', changefreq: 'weekly' },
  { bare: '/studio', priority: '0.85', changefreq: 'weekly' },
  { bare: '/vehicles', priority: '0.9', changefreq: 'weekly' },
];

export function collectCoreSitemapEntries() {
  const entries = [];
  const seen = new Set();

  function add(pathname, priority = '0.8', changefreq = 'weekly') {
    const full = `${SITE_ORIGIN}${pathname}`;
    if (seen.has(full)) return;
    seen.add(full);
    entries.push({
      pathname,
      loc: escapeXml(full),
      lastmod: TODAY,
      changefreq,
      priority,
    });
  }

  // 1. Global Entry, Core Calculators & Smart Buyer Tools
  add('/', '1.0', 'daily');
  add('/tco', '0.9', 'weekly');
  add('/risk-matrix', '0.9', 'weekly');
  add('/obd-estimator', '0.9', 'weekly');
  add('/compare', '0.9', 'weekly');
  add('/checklist', '0.9', 'weekly');
  add('/car-finder', '0.89', 'weekly');
  add('/quote-checker', '0.88', 'weekly');
  add('/budget-matcher', '0.88', 'weekly');
  add('/deal-analyzer', '0.88', 'weekly');
  add('/vin-lookup', '0.88', 'weekly');
  add('/service-log', '0.86', 'weekly');
  add('/studio', '0.85', 'weekly');
  add('/vehicles', '0.9', 'weekly');
  add('/guides', '0.9', 'weekly');
  add('/methodology', '0.85', 'monthly');
  add('/about', '0.8', 'monthly');
  add('/contact', '0.8', 'monthly');

  // 2. Legal & Governance Routes (6 URLs)
  add('/privacy', '0.7', 'monthly');
  add('/terms', '0.7', 'monthly');
  add('/cookies', '0.7', 'monthly');
  add('/disclaimer', '0.7', 'monthly');
  add('/affiliate-disclosure', '0.7', 'monthly');
  add('/do-not-sell', '0.7', 'monthly');

  // 3. In-Depth Technical Buyer Guides (/guides/:slug)
  for (const guide of GUIDES_DATA) {
    add(`/guides/${guide.slug}`, '0.88', 'weekly');
  }

  return entries;
}

export function collectRegionalSitemapEntries(regionId, { maxWave = ACTIVE_PSEO_BATCH_WAVE } = {}) {
  const entries = [];
  const seen = new Set();

  function tryAdd(barePath, priority = '0.82', changefreq = 'weekly') {
    const regionalPath = buildRegionalPath(barePath, regionId);
    const gate = evaluateRouteQualityGate(regionalPath, { maxWave });
    if (!gate.indexable || !gate.marketValid) return;
    const full = `${SITE_ORIGIN}${regionalPath}`;
    if (seen.has(full)) return;
    seen.add(full);
    entries.push({
      pathname: regionalPath,
      loc: escapeXml(full),
      lastmod: TODAY,
      changefreq,
      priority,
    });
  }

  // 1. Regional Workspace & Tool Hubs
  for (const item of REGIONAL_TOOL_ROOTS) {
    tryAdd(item.bare, item.priority, item.changefreq);
  }

  // 2. Regional Brand Hubs (>= 3 distinct models available in this region)
  for (const brand of getIndexableBrands(regionId)) {
    tryAdd(`/vehicles/${brand.slug}`, '0.86', 'weekly');
  }

  // 3. Regional Flagship Vehicle Dossiers (/us|uk|eu/tco/:presetId)
  const regionPresets = getCanonicalIndexablePresets(regionId);
  for (const preset of regionPresets) {
    tryAdd(`/tco/${preset.id}`, '0.84', 'weekly');
  }

  // 4. Quality-Gated Wave-Filtered PPI Checklists & Primary Engine OBD Fault Dossiers
  for (const preset of regionPresets) {
    tryAdd(`/checklist/${preset.id}`, '0.80', 'weekly');
    if (Array.isArray(preset.commonObdCodes) && preset.commonObdCodes.length > 0) {
      for (const code of preset.commonObdCodes) {
        tryAdd(`/obd/${preset.id}/${String(code).toLowerCase()}`, '0.79', 'weekly');
      }
    }
  }

  return entries;
}

/**
 * Generates the complete split-sitemap suite (core + US + UK + EU + index).
 */
export function generateRegionalSitemaps({ maxWave = ACTIVE_PSEO_BATCH_WAVE } = {}) {
  const coreEntries = collectCoreSitemapEntries();
  const byRegion = {};
  for (const reg of SUPPORTED_REGIONS) {
    byRegion[reg] = collectRegionalSitemapEntries(reg, { maxWave });
  }

  const sitemaps = {
    'sitemap-core.xml': {
      xml: serializeUrlsetXml(coreEntries),
      count: coreEntries.length,
      entries: coreEntries,
    },
    'sitemap-us.xml': {
      xml: serializeUrlsetXml(byRegion.US),
      count: byRegion.US.length,
      entries: byRegion.US,
    },
    'sitemap-uk.xml': {
      xml: serializeUrlsetXml(byRegion.UK),
      count: byRegion.UK.length,
      entries: byRegion.UK,
    },
    'sitemap-eu.xml': {
      xml: serializeUrlsetXml(byRegion.EU),
      count: byRegion.EU.length,
      entries: byRegion.EU,
    },
  };

  const indexXml = serializeSitemapIndexXml(Object.keys(sitemaps));
  const consolidatedEntries = [
    ...coreEntries,
    ...byRegion.US,
    ...byRegion.UK,
    ...byRegion.EU,
  ];
  const consolidatedXml = serializeUrlsetXml(consolidatedEntries);

  return {
    indexXml,
    consolidatedXml,
    totalCount: consolidatedEntries.length,
    sitemaps,
  };
}

/**
 * Generates the consolidated canonical XML `<urlset>` (`public/sitemap.xml`).
 */
export function generateSitemapXml(options = {}) {
  const suite = generateRegionalSitemaps(options);
  return {
    xml: suite.consolidatedXml,
    count: suite.totalCount,
    indexXml: suite.indexXml,
    sitemaps: suite.sitemaps,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const suite = generateRegionalSitemaps();
    fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), suite.consolidatedXml, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap-index.xml'), suite.indexXml, 'utf8');
    for (const [filename, data] of Object.entries(suite.sitemaps)) {
      fs.writeFileSync(path.join(PUBLIC_DIR, filename), data.xml, 'utf8');
    }
    console.log(
      `[Sitemap Generator] Generated ${suite.totalCount} Quality-Gated canonical URLs across core (${suite.sitemaps['sitemap-core.xml'].count}), US (${suite.sitemaps['sitemap-us.xml'].count}), UK (${suite.sitemaps['sitemap-uk.xml'].count}), and EU (${suite.sitemaps['sitemap-eu.xml'].count}).`
    );
  } catch (err) {
    console.error('[Sitemap Generator] Failed to generate regional sitemaps:', err);
    process.exit(1);
  }
}
