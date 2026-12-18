/**
 * DriveLedger v3.0 — Phase 2 Verification Suite
 *
 * Verifies:
 * 1. Cloudflare D1 SQLite schema (`migrations/0001_initial_v3.sql`) & weekly Cron sync (`runScheduledGovSync`)
 * 2. Official regulatory endpoints (`/api/gov/telemetry` & `/api/gov/lookup`) incl. UK DVSA MOT rollback detection
 * 3. Weighted 0-100 Engine Verdict (`3.5x` powertrain vs `1.0x` chassis/MOT anti-VETT safeguard)
 * 4. Smart Hybrid "Give-to-Get" Community Invoices API (`/api/invoices`) & P5-P95 statistical outlier quarantine
 * 5. 5-Step Visual Car Finder Quiz regional market filtering, urban DPF physics penalty & multi-step a11y
 * 6. Flagship Dossier UI (`EngineVerdictBanner`, `UnifiedVehicleTimeline`, `CommunityInvoicesPanel`),
 *    Offline PWA (`public/sw.js`), Live PPI Haggle Counter (`PpiStickyBar`), `PpiLiveGovLookupBar` & `ZeroDeadEndBridge`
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
import { runScheduledGovSync } from '../src/worker/govTelemetryApi.js';
import { getPresetById } from '../src/data/vehiclePresets.js';
import {
  computeWeightedEngineDossierVerdict,
  classifyVehicleIdentifier,
} from '../src/data/govRegulatoryBaselines.js';
import { isPresetAvailableInRegion } from '../src/data/regionalMarkets.js';
import { resolveEdgeSeoDocument } from '../src/seo/regionalSsrEngine.js';

function createInMemoryMockD1() {
  const govRows = [];
  const invoiceRows = [];

  return {
    govRows,
    invoiceRows,
    prepare(sql) {
      const normalizedSql = sql.replace(/\s+/g, ' ').trim();
      return {
        bind(...args) {
          return {
            async run() {
              if (normalizedSql.startsWith('INSERT INTO gov_vehicle_telemetry')) {
                govRows.push({
                  id: args[0],
                  preset_id: args[1],
                  source_authority: args[2],
                  region: args[3],
                  recall_count: args[4],
                  complaint_count: args[5],
                  mot_pass_rate_pct: args[6],
                  top_failure_categories_json: args[7],
                  payload_json: args[8],
                });
              } else if (normalizedSql.startsWith('INSERT INTO community_invoices')) {
                invoiceRows.push({
                  id: args[0],
                  preset_id: args[1],
                  engine_code: args[2],
                  region: args[3],
                  assembly_id: args[4],
                  workshop_tier: args[5],
                  parts_amount_local: args[6],
                  labor_amount_local: args[7],
                  amount_local: args[8],
                  currency_code: args[9],
                  amount_usd_norm: args[10],
                  odometer_km: args[11],
                  repair_year: args[12],
                  diy_difficulty: args[13],
                  is_verified_receipt: args[14],
                  is_outlier_quarantined: args[15],
                  created_at: new Date().toISOString(),
                });
              }
              return { success: true };
            },
            async all() {
              if (normalizedSql.includes('FROM gov_vehicle_telemetry')) {
                const presetId = args[0];
                return {
                  results: govRows.filter((r) => r.preset_id === presetId),
                };
              }
              if (normalizedSql.includes('FROM community_invoices')) {
                const presetId = args[0];
                return {
                  results: invoiceRows.filter(
                    (r) => r.preset_id === presetId && r.is_outlier_quarantined === 0
                  ),
                };
              }
              return { results: [] };
            },
          };
        },
      };
    },
  };
}

test('P2-1: D1 SQL migration schema defines all 7 Phase 2/3 tables & weekly Cron sync populates gov_vehicle_telemetry', async () => {
  const sqlPath = path.join(ROOT_DIR, 'migrations/0001_initial_v3.sql');
  assert.ok(fs.existsSync(sqlPath), 'migrations/0001_initial_v3.sql must exist');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  const requiredTables = [
    'gov_vehicle_telemetry',
    'users',
    'magic_link_tokens',
    'garage_vehicles',
    'service_logs',
    'community_invoices',
    'alert_deliveries',
  ];
  for (const tbl of requiredTables) {
    assert.ok(
      sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`),
      `D1 schema must define table ${tbl}`
    );
  }

  const mockDb = createInMemoryMockD1();
  const syncRes = await runScheduledGovSync({ DB: mockDb });
  assert.ok(syncRes.synced >= 40, `Expected Cron sync to upsert >= 40 regulatory records, got ${syncRes.synced}`);
  assert.equal(mockDb.govRows.length, syncRes.synced);
});

test('P2-2: Worker /api/gov/telemetry & /api/gov/lookup classify VINs/UK plates and detect DVSA MOT odometer rollbacks', async () => {
  assert.equal(classifyVehicleIdentifier('HJ18 OYW').type, 'UK_REG');
  assert.equal(classifyVehicleIdentifier('WVWZZZAUZJW000123').type, 'VIN');
  assert.equal(classifyVehicleIdentifier('NOT-A-PLATE-12345').type, 'INVALID');

  const mockDb = createInMemoryMockD1();
  await runScheduledGovSync({ DB: mockDb });

  // 1. Telemetry endpoint returns all 3 official regulatory authorities
  const telReq = new Request(
    'https://mydriveledger.com/api/gov/telemetry?presetId=peugeot-208-12-puretech&region=UK'
  );
  const telRes = await worker.fetch(telReq, { DB: mockDb }, {});
  assert.equal(telRes.status, 200);
  const telJson = await telRes.json();
  assert.equal(telJson.ok, true);
  assert.ok(telJson.regulatory.ukMot.passRatePct > 50);
  assert.ok(
    telJson.regulatory.ukMot.blindSpotWarning.toLowerCase().includes('internal'),
    'UK MOT profile must explicitly warn about internal engine wear blind spots'
  );
  assert.ok(telJson.regulatory.euSafetyGate);
  assert.ok(telJson.regulatory.usNhtsa);
  assert.ok(telJson.regulatory.usEpa);

  // 2. Invalid identifier returns 400
  const badReq = new Request('https://mydriveledger.com/api/gov/lookup?q=BAD_INPUT');
  const badRes = await worker.fetch(badReq, {}, {});
  assert.equal(badRes.status, 400);

  // 3. Unconfigured DVSA key still provides graceful UK registration preview
  const previewReq = new Request('https://mydriveledger.com/api/gov/lookup?q=HJ18%20OYW&region=UK');
  const previewRes = await worker.fetch(previewReq, {}, {});
  assert.equal(previewRes.status, 200);
  const previewJson = await previewRes.json();
  assert.equal(previewJson.ok, true);
  assert.equal(previewJson.identifierType, 'UK_REG');
  assert.equal(previewJson.registration, 'HJ18 OYW');
  assert.ok(previewJson.latestOdometerMiles > 20000);

  // 4. Live DVSA MOT proxy detects odometer rollback across consecutive MOT tests
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('history.mot.api.gov.uk')) {
      return new Response(
        JSON.stringify([
          {
            registration: 'HJ18OYW',
            make: 'VOLKSWAGEN',
            model: 'GOLF',
            fuelType: 'Diesel',
            motTests: [
              {
                testResult: 'PASSED',
                expiryDate: '2027.05.10',
                odometerValue: '54100',
                rfrAndComments: [{ type: 'ADVISORY', text: 'Front brake disc worn, pitted or scored' }],
              },
              {
                testResult: 'PASSED',
                expiryDate: '2026.05.10',
                odometerValue: '89400',
                rfrAndComments: [],
              },
            ],
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response('{}', { status: 404 });
  };

  try {
    const liveReq = new Request('https://mydriveledger.com/api/gov/lookup?q=HJ18OYW&region=UK');
    const liveRes = await worker.fetch(liveReq, { DVSA_MOT_API_KEY: 'test-secret-key' }, {});
    assert.equal(liveRes.status, 200);
    const liveJson = await liveRes.json();
    assert.equal(liveJson.liveApiConfigured, true);
    assert.equal(liveJson.mileageRollbackDetected, true, 'Must detect 89,400 -> 54,100 mi odometer rollback');
    assert.equal(liveJson.latestOdometerMiles, 54100);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('P2-3: Weighted 0-100 Engine Verdict applies 3.5x powertrain weighting so clean MOT pass rates never hide wet-belt/chain flaws', () => {
  const pureTech = getPresetById('peugeot-208-12-puretech');
  const corollaHybrid = getPresetById('toyota-corolla-18-hybrid');

  const pureTechVerdict = computeWeightedEngineDossierVerdict(pureTech, {
    odometerMiles: 68000,
    urbanTripSharePct: 65,
    region: 'UK',
  });
  const corollaVerdict = computeWeightedEngineDossierVerdict(corollaHybrid, {
    odometerMiles: 68000,
    urbanTripSharePct: 65,
    region: 'UK',
  });

  assert.equal(pureTechVerdict.weights.powertrain, 3.5);
  assert.equal(pureTechVerdict.weights.chassisMot, 1.0);
  assert.ok(
    corollaVerdict.weightedScore >= pureTechVerdict.weightedScore + 12,
    `Expected Corolla Hybrid (${corollaVerdict.weightedScore}) to score significantly above 1.2 PureTech wet-belt (${pureTechVerdict.weightedScore})`
  );
  assert.ok(
    pureTechVerdict.chassisMotSubscore > pureTechVerdict.powertrainSubscore,
    '1.2 PureTech superficial chassis/MOT subscore must not inflate its powertrain subscore'
  );
});

test('P2-4: Smart Hybrid Give-to-Get /api/invoices exposes public medians + 3 samples and quarantines P5-P95 troll outliers', async () => {
  const mockDb = createInMemoryMockD1();

  // 1. Locked request: public summary + strictly 3 public samples
  const lockedReq = new Request(
    'https://mydriveledger.com/api/invoices?presetId=vw-golf-20-tdi&region=EU&unlocked=0'
  );
  const lockedRes = await worker.fetch(lockedReq, { DB: mockDb }, {});
  assert.equal(lockedRes.status, 200);
  const lockedJson = await lockedRes.json();
  assert.equal(lockedJson.currencyCode, 'EUR');
  assert.equal(lockedJson.invoices.length, 3);
  assert.ok(lockedJson.lockedHiddenCount >= 3);
  assert.ok(lockedJson.summary.medianLocal > 200);

  // 2. Valid owner invoice submission persists to D1 unquarantined
  const validPost = new Request('https://mydriveledger.com/api/invoices', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      presetId: 'vw-golf-20-tdi',
      region: 'EU',
      assemblyId: 'timing-belt-water-pump',
      workshopTier: 'independent',
      amountLocal: 940,
      odometerKm: 142000,
      repairYear: 2026,
      isVerifiedReceipt: true,
    }),
  });
  const validPostRes = await worker.fetch(validPost, { DB: mockDb }, {});
  assert.equal(validPostRes.status, 201);
  const validPostJson = await validPostRes.json();
  assert.equal(validPostJson.isOutlierQuarantined, false);

  // 3. Extreme $95,000 troll submission is isolated by P5-P95 outlier quarantine
  const trollPost = new Request('https://mydriveledger.com/api/invoices', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      presetId: 'vw-golf-20-tdi',
      region: 'EU',
      assemblyId: 'timing-belt-water-pump',
      workshopTier: 'dealer',
      amountLocal: 95000,
      odometerKm: 120000,
    }),
  });
  const trollRes = await worker.fetch(trollPost, { DB: mockDb }, {});
  const trollJson = await trollRes.json();
  assert.equal(trollJson.isOutlierQuarantined, true, 'Extreme 95,000 EUR invoice must be quarantined');

  // 4. Unlocked request returns clean D1 submission + baseline without the quarantined troll entry
  const unlockedReq = new Request(
    'https://mydriveledger.com/api/invoices?presetId=vw-golf-20-tdi&region=EU&unlocked=1'
  );
  const unlockedRes = await worker.fetch(unlockedReq, { DB: mockDb }, {});
  const unlockedJson = await unlockedRes.json();
  assert.equal(unlockedJson.unlocked, true);
  assert.ok(unlockedJson.invoices.length >= 7);
  assert.ok(
    !unlockedJson.invoices.some((inv) => inv.amountLocal >= 50000),
    'Quarantined outlier must never appear in public or unlocked community ledger'
  );
});

test('P2-5: 5-Step Car Finder Quiz enforces regional market validity, urban DPF penalty, and single-active-step accessibility', async () => {
  const { default: CarFinderQuiz, scoreCarFinderMatches } = await import(
    '../src/components/calculators/CarFinderQuiz.jsx'
  );
  const { UnitProvider } = await import('../src/context/UnitContext.jsx');

  // 1. US market quiz must never recommend EU-only models (Opel, Peugeot, Skoda, etc.)
  const usMatches = scoreCarFinderMatches(
    {
      budgetTier: '18k-30k',
      usageProfile: 'city-short',
      bodyStyle: 'any',
      topPriority: 'reliability',
      powertrainPref: 'any',
    },
    'US'
  );
  assert.equal(usMatches.length, 3);
  for (const m of usMatches) {
    assert.ok(
      isPresetAvailableInRegion(m.preset, 'US'),
      `US Car Finder must not recommend non-US model ${m.preset.id}`
    );
    assert.notEqual(
      String(m.preset.powertrain || '').toLowerCase(),
      'diesel',
      '80% short urban trip profile must not rank a DPF diesel in Top 3'
    );
  }

  // 2. Edge SSR resolves /us/car-finder, /uk/car-finder, and /eu/car-finder with 200 OK
  for (const regSlug of ['us', 'uk', 'eu']) {
    const doc = resolveEdgeSeoDocument(`/${regSlug}/car-finder`);
    assert.ok(doc && doc.status === 200, `/${regSlug}/car-finder must resolve 200 OK at Edge`);
    assert.ok(doc.title.includes('Car Finder'));
  }

  // 3. SSR markup verifies multi-page form guidance (aria-current="step", <progress>, only Step 1 mounted)
  const quizHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(UnitProvider, null, React.createElement(CarFinderQuiz, null))
  );
  assert.ok(quizHtml.includes('aria-current="step"'), 'Quiz stepper must mark active step with aria-current="step"');
  assert.ok(quizHtml.includes('<progress'), 'Quiz must render semantic <progress> element');
  assert.ok(quizHtml.includes('car-finder-step-1'), 'Step 1 must be mounted');
  assert.ok(!quizHtml.includes('car-finder-step-2'), 'Inactive Step 2 must not remain in keyboard Tab order');
});

test('P2-6: Flagship Dossier, Offline PWA, Live PPI Haggle Counter & Zero Dead-End Bridges render clean accessible markup', async () => {
  const { UnitProvider } = await import('../src/context/UnitContext.jsx');
  const { GarageProvider } = await import('../src/context/GarageContext.jsx');
  const { default: EngineVerdictBanner } = await import(
    '../src/components/calculators/tco/EngineVerdictBanner.jsx'
  );
  const { default: UnifiedVehicleTimeline } = await import(
    '../src/components/calculators/tco/UnifiedVehicleTimeline.jsx'
  );
  const { default: CommunityInvoicesPanel } = await import(
    '../src/components/common/CommunityInvoicesPanel.jsx'
  );
  const { default: ZeroDeadEndBridge } = await import(
    '../src/components/common/ZeroDeadEndBridge.jsx'
  );
  const { default: PpiStickyBar } = await import(
    '../src/components/home/ppi/PpiStickyBar.jsx'
  );
  const { default: PpiLiveGovLookupBar } = await import(
    '../src/components/home/ppi/PpiLiveGovLookupBar.jsx'
  );

  const golf = getPresetById('vw-golf-20-tdi');
  const wrapProviders = (node) =>
    React.createElement(UnitProvider, null, React.createElement(GarageProvider, null, node));

  const dossierHtml = ReactDOMServer.renderToStaticMarkup(
    wrapProviders(
      React.createElement(
        'div',
        null,
        React.createElement(EngineVerdictBanner, {
          preset: golf,
          odometerMiles: 74000,
          monthlyCostUsd: 495,
        }),
        React.createElement(UnifiedVehicleTimeline, {
          preset: golf,
          odometerMiles: 74000,
        }),
        React.createElement(CommunityInvoicesPanel, {
          preset: golf,
        }),
        React.createElement(ZeroDeadEndBridge, {
          context: 'tco',
          preset: golf,
        })
      )
    )
  );

  assert.ok(dossierHtml.includes('data-testid="engine-verdict-banner"'));
  assert.ok(dossierHtml.includes('data-testid="unified-vehicle-timeline"'));
  assert.ok(dossierHtml.includes('data-testid="community-invoices-panel"'));
  assert.ok(dossierHtml.includes('data-testid="community-give-to-get-gate"'));
  assert.ok(dossierHtml.includes('data-testid="zero-dead-end-bridge-tco"'));
  assert.ok(dossierHtml.includes('role="region"'), 'Responsive tables must expose role="region"');
  assert.ok(dossierHtml.includes('tabindex="0"'), 'Responsive tables must expose tabindex="0" for keyboard scrolling');
  assert.ok(!dossierHtml.includes('<h1'), 'Sub-panels must use h2/h3 and never inject competing h1 headings');

  const ppiWidgetsHtml = ReactDOMServer.renderToStaticMarkup(
    wrapProviders(
      React.createElement(
        'div',
        null,
        React.createElement(PpiLiveGovLookupBar, {}),
        React.createElement(PpiStickyBar, {
          reviewedCount: 5,
          totalCount: 16,
          progressPct: 31,
          flaggedCount: 2,
          naCount: 0,
          totalDeductionUsd: 1150,
          recommendedOpeningOfferUsd: 16850,
          formatCurrency: (v) => `$${v.toLocaleString('en-US')}`,
          onReset: () => {},
          onOpenSummary: () => {},
        })
      )
    )
  );

  assert.ok(ppiWidgetsHtml.includes('<search>'), 'Gov lookup form must use <search> landmark');
  assert.ok(/autocorrect="off"/i.test(ppiWidgetsHtml), 'Identifier field must disable autocorrect');
  assert.ok(/autocapitalize="none"/i.test(ppiWidgetsHtml), 'Identifier field must disable autocapitalize');
  assert.ok(/spellcheck="false"/i.test(ppiWidgetsHtml), 'Identifier field must disable spellcheck');
  assert.ok(ppiWidgetsHtml.includes('data-testid="ppi-live-haggle-counter"'));
  assert.ok(ppiWidgetsHtml.includes('Justified Discount:'));

  // Offline PWA Service Worker file verification
  const swPath = path.join(ROOT_DIR, 'public/sw.js');
  assert.ok(fs.existsSync(swPath), 'public/sw.js must exist for offline dealership PWA support');
  const swContent = fs.readFileSync(swPath, 'utf8');
  assert.ok(swContent.includes("'/checklist'"), 'Service worker must pre-cache /checklist');
  assert.ok(swContent.includes("'/car-finder'"), 'Service worker must pre-cache /car-finder');
});
