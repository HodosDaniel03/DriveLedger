/**
 * DriveLedger v3.0 — Phase 1 Verification Suite
 *
 * Verifies:
 * 1. Regional market classification & Opel/European currency fix (€ EUR vs £ GBP vs $ USD)
 * 2. Cloudflare Edge SSR Worker 200 OK HTML responses for OAI-SearchBot, ClaudeBot, PerplexityBot & Googlebot
 * 3. Deterministic 301 redirects for market-invalid (/us/vehicles/opel) & legacy unprefixed vehicle URLs
 * 4. 4-Rule pSEO Quality Gate, Batch Waves, Split Regional Sitemaps & Quarterly Kill Rule
 * 5. 100% carVertical VIN-check exclusivity firewall & unmonetized partner slot disabling
 * 6. Dynamic 1200x630 Open Graph SVG preview card generation (/og/*)
 * 7. Semantic <a href> navigation links across Navbar desktop & mobile menus
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { transpileJsx } from '../scripts/jsx-loader.mjs';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidateBase = path.resolve(parentDir, specifier);
      for (const ext of ['', '.js', '.jsx', '/index.js', '/index.jsx', '.ts']) {
        const full = candidateBase + ext;
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return { url: pathToFileURL(full).href, shortCircuit: true };
        }
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.jsx')) {
      const filePath = fileURLToPath(url);
      const raw = fs.readFileSync(filePath, 'utf8');
      return { format: 'module', source: transpileJsx(raw), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

import worker from '../src/worker/index.js';
import { getBrandBySlug } from '../src/data/brandDirectory.js';
import { getPresetById } from '../src/data/vehiclePresets.js';
import {
  stripRegionPrefix,
  buildRegionalPath,
  resolveCountryToRegion,
} from '../src/data/regionalMarkets.js';
import {
  evaluateRouteQualityGate,
  evaluateQuarterlyKillRule,
} from '../src/config/seoIndexingConfig.js';
import {
  affiliatePartners,
  isPartnerSlotEnabled,
  assertCarVerticalExclusivity,
} from '../src/config/monetizationConfig.js';
import { REGIONAL_PARTNER_URLS } from '../src/data/affiliatePartners.js';

const { ThemeProvider } = await import('../src/context/ThemeContext.jsx');
const { UnitProvider } = await import('../src/context/UnitContext.jsx');
const { GarageProvider } = await import('../src/context/GarageContext.jsx');
const { default: Navbar } = await import('../src/components/layout/Navbar.jsx');
const { default: AffiliateCTA } = await import('../src/components/monetization/AffiliateCTA.jsx');
const { default: TopTabAffiliateBanner } = await import(
  '../src/components/monetization/TopTabAffiliateBanner.jsx'
);

const MOCK_ENV = {
  ASSETS: {
    async fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === '/index.html') {
        const distIndex = path.join(ROOT_DIR, 'dist', 'index.html');
        const body = fs.existsSync(distIndex)
          ? fs.readFileSync(distIndex, 'utf8')
          : '<!DOCTYPE html><html lang="en"><head><title>Base</title><meta name="description" content="Base" /><link rel="canonical" href="https://mydriveledger.com/" /></head><body><div id="root"></div></body></html>';
        return new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (u.pathname.startsWith('/sitemap') && u.pathname.endsWith('.xml')) {
        const pubFile = path.join(ROOT_DIR, 'public', u.pathname.slice(1));
        if (fs.existsSync(pubFile)) {
          return new Response(fs.readFileSync(pubFile, 'utf8'), { status: 200 });
        }
      }
      return new Response('Static Fallback', { status: 200 });
    },
  },
};

test('1. Regional Market Classification: Opel is EU-only (€), Land Rover is UK-primary (£), F-150 is US-only ($)', () => {
  const opel = getBrandBySlug('opel');
  assert.deepEqual(opel.markets, ['EU'], 'Opel must only exist in EU (badged Vauxhall in UK, absent in US)');
  assert.equal(opel.primaryRegion, 'EU');

  const landRover = getBrandBySlug('land-rover');
  assert.equal(landRover.primaryRegion, 'UK');
  assert.ok(landRover.markets.includes('UK') && landRover.markets.includes('EU'));

  const f150 = getPresetById('ford-f150-ecoboost');
  assert.deepEqual(f150.markets, ['US']);
  assert.equal(f150.primaryRegion, 'US');

  const camry = getPresetById('toyota-camry-hybrid');
  assert.deepEqual(camry.markets, ['US', 'UK', 'EU']);

  assert.deepEqual(stripRegionPrefix('/eu/vehicles/opel'), {
    region: 'EU',
    hasExplicitRegion: true,
    barePath: '/vehicles/opel',
  });
  assert.equal(buildRegionalPath('/vehicles/opel', 'EU'), '/eu/vehicles/opel');
  assert.equal(buildRegionalPath('/guides/used-bmw-3-series-buying-checklist', 'EU'), '/guides/used-bmw-3-series-buying-checklist');
  assert.equal(resolveCountryToRegion('GB'), 'UK');
  assert.equal(resolveCountryToRegion('DE'), 'EU');
  assert.equal(resolveCountryToRegion('HU'), 'EU');
  assert.equal(resolveCountryToRegion('US'), 'US');
});

test('2. Edge SSR & AI Bots (OAI-SearchBot, ClaudeBot, PerplexityBot): Returns 200 localized HTML with € on /eu/vehicles/opel & £ on /uk/', async () => {
  const bots = [
    'Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)',
    'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
    'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  ];

  for (const ua of bots) {
    const res = await worker.fetch(
      new Request('https://mydriveledger.com/eu/vehicles/opel', {
        headers: { 'user-agent': ua },
      }),
      MOCK_ENV,
      {}
    );
    assert.equal(res.status, 200, `Bot ${ua} must receive 200 OK on /eu/vehicles/opel`);
    assert.equal(res.headers.get('x-driveledger-region'), 'EU');
    const html = await res.text();
    assert.ok(html.includes('€'), '/eu/vehicles/opel must render Euro (€) pricing');
    assert.ok(!/<title>[^<]*\$/.test(html), '/eu/vehicles/opel <title> must never display USD ($)');
    assert.ok(
      html.includes('<link rel="canonical" href="https://mydriveledger.com/eu/vehicles/opel" />'),
      'Must emit self-referencing /eu/vehicles/opel canonical'
    );
    assert.ok(html.includes('hreflang="en"'), 'Must emit EU hreflang');
    assert.ok(!html.includes('hreflang="en-us"'), 'Opel must NOT emit en-us hreflang');
    assert.ok(html.includes('<a href="/eu/tco/'), 'Must expose crawlable <a href> links to EU vehicle dossiers');
  }

  // Verify UK GBP (£) rendering on /uk/checklist/nissan-qashqai-j11-15-dci
  const ukRes = await worker.fetch(
    new Request('https://mydriveledger.com/uk/checklist/nissan-qashqai-j11-15-dci', {
      headers: { 'user-agent': bots[0] },
    }),
    MOCK_ENV,
    {}
  );
  assert.equal(ukRes.status, 200);
  const ukHtml = await ukRes.text();
  assert.ok(ukHtml.includes('<html lang="en-GB"'), 'UK SSR must set lang="en-GB"');
  assert.ok(ukHtml.includes('£'), 'UK PPI checklist must render GBP (£) negotiation figures');
  assert.ok(ukHtml.includes('DVSA MOT'), 'UK SSR must reference UK DVSA MOT authority');
});

test('3. Deterministic 301 Redirects: Blocks fake market routes (/us/vehicles/opel) & upgrades legacy URLs', async () => {
  const cases = [
    ['/us/vehicles/opel', 'https://mydriveledger.com/eu/vehicles/opel'],
    ['/uk/vehicles/opel', 'https://mydriveledger.com/eu/vehicles/opel'],
    ['/vehicles/opel', 'https://mydriveledger.com/eu/vehicles/opel'],
    ['/eu/tco/ford-f150-ecoboost', 'https://mydriveledger.com/us/tco/ford-f150-ecoboost'],
    ['/tco/ford-f150-ecoboost', 'https://mydriveledger.com/us/tco/ford-f150-ecoboost'],
    ['/eu/guides/how-to-spot-odometer-rollback', 'https://mydriveledger.com/guides/how-to-spot-odometer-rollback'],
  ];

  for (const [inputPath, expectedLocation] of cases) {
    const res = await worker.fetch(
      new Request(`https://mydriveledger.com${inputPath}`),
      MOCK_ENV,
      {}
    );
    assert.equal(res.status, 301, `Expected 301 redirect for ${inputPath}`);
    assert.equal(res.headers.get('location'), expectedLocation);
  }
});

test('4. pSEO Quality Gate & Quarterly Kill Rule: Enforces data thresholds and 90-day consolidation', () => {
  const validEuDossier = evaluateRouteQualityGate('/eu/tco/vw-golf-20-tdi');
  assert.equal(validEuDossier.indexable, true);
  assert.equal(validEuDossier.robots, 'index, follow');
  assert.ok(validEuDossier.qualityScore >= 70);

  const invalidUsOpel = evaluateRouteQualityGate('/us/vehicles/opel');
  assert.equal(invalidUsOpel.indexable, false);
  assert.equal(invalidUsOpel.marketValid, false);
  assert.equal(invalidUsOpel.redirectTo, '/eu/vehicles/opel');

  const incompatibleEvDpf = evaluateRouteQualityGate('/us/obd/tesla-model-3-lr/p2002');
  assert.equal(incompatibleEvDpf.indexable, false);

  assert.deepEqual(
    evaluateQuarterlyKillRule({ impressions90d: 0, ageDays: 95, parentPath: '/eu/tco/vw-golf-20-tdi' }),
    { action: 'CONSOLIDATE_301', targetPath: '/eu/tco/vw-golf-20-tdi' }
  );
  assert.deepEqual(
    evaluateQuarterlyKillRule({ impressions90d: 14, ageDays: 120, parentPath: '/eu/tco/vw-golf-20-tdi' }),
    { action: 'KEEP', targetPath: null }
  );
});

test('5. Monetization Firewall: 100% carVertical exclusivity & unmonetized partner slots disabled', () => {
  assert.equal(assertCarVerticalExclusivity(), true);
  assert.equal(isPartnerSlotEnabled('vinCheck'), true);
  assert.equal(isPartnerSlotEnabled('obdScanner'), false);
  assert.equal(isPartnerSlotEnabled('autoInsurance'), false);
  assert.equal(isPartnerSlotEnabled('partsLookup'), false);
  assert.equal(isPartnerSlotEnabled('warranty'), false);

  // Simulate accidental injection of competing VIN domain -> firewall must throw
  const origHref = REGIONAL_PARTNER_URLS['vin-check'].US.href;
  try {
    REGIONAL_PARTNER_URLS['vin-check'].US.href = 'https://www.carfax.com/vehicle-history';
    assert.throws(() => assertCarVerticalExclusivity(), /carVertical is strictly exclusive/);
  } finally {
    REGIONAL_PARTNER_URLS['vin-check'].US.href = origHref;
  }

  // Render AffiliateCTA & TopTabAffiliateBanner: vin-check renders carVertical, non-VIN renders empty
  const wrap = (el) =>
    ReactDOMServer.renderToStaticMarkup(
      React.createElement(ThemeProvider, null, React.createElement(UnitProvider, null, el))
    );

  const vinHtml = wrap(React.createElement(AffiliateCTA, { type: 'vin-check', vehicleName: 'BMW 320d' }));
  assert.ok(vinHtml.includes('carvertical.deal'), 'vin-check CTA must render carVertical affiliate URL');

  assert.equal(wrap(React.createElement(AffiliateCTA, { type: 'obd-scanner' })), '');
  assert.equal(wrap(React.createElement(AffiliateCTA, { type: 'warranty' })), '');
  assert.equal(wrap(React.createElement(AffiliateCTA, { type: 'insurance-finance' })), '');
  assert.equal(wrap(React.createElement(TopTabAffiliateBanner, { type: 'obd-scanner' })), '');
  assert.equal(affiliatePartners.vinCheck.enabled, true);
});

test('6. Dynamic Open Graph Preview Cards (/og/*): Serves localized 1200x630 SVG telemetry cards', async () => {
  const endpoints = [
    ['/og/vehicle/eu/peugeot-208-12-puretech.svg', '€'],
    ['/og/compare/uk/vw-golf-20-tdi-vs-toyota-corolla-18-hybrid.svg', '£'],
    ['/og/garage.svg?garage=vw-golf-20-tdi,toyota-camry-hybrid&region=EU', '€'],
    ['/og/brand/eu/opel.svg', 'Opel'],
  ];

  for (const [ep, expectedToken] of endpoints) {
    const res = await worker.fetch(new Request(`https://mydriveledger.com${ep}`), MOCK_ENV, {});
    assert.equal(res.status, 200, `OG endpoint ${ep} must return 200`);
    assert.ok(res.headers.get('content-type')?.includes('image/svg+xml'));
    const svg = await res.text();
    assert.ok(svg.includes('width="1200" height="630"'), 'OG card must be 1200x630');
    assert.ok(svg.includes(expectedToken), `OG card ${ep} must contain ${expectedToken}`);
  }
});

test('7. Semantic <a href> Navigation: Navbar More menu & mobile drawer use real anchor links', () => {
  const navHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        UnitProvider,
        null,
        React.createElement(
          GarageProvider,
          null,
          React.createElement(Navbar, {
            activeTab: 'overview',
            onSelectTab: () => {},
            selectedPresetId: null,
          })
        )
      )
    )
  );

  const requiredAnchorHrefs = [
    '/tco',
    '/risk-matrix',
    '/obd-estimator',
    '/guides',
    '/vehicles',
    '/compare',
    '/checklist',
    '/quote-checker',
    '/budget-matcher',
    '/deal-analyzer',
    '/vin-lookup',
    '/service-log',
    '/methodology',
    '/about',
    '/contact',
  ];

  for (const href of requiredAnchorHrefs) {
    assert.ok(
      navHtml.includes(`href="${href}"`),
      `Navbar SSR markup must expose crawlable <a href="${href}"> link`
    );
  }
});
