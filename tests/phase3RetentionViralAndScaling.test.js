/**
 * DriveLedger v3.0 — Phase 3 Verification Suite
 *
 * Verifies:
 * 1. Location-agnostic calendar date arithmetic & RFC 5545 `.ics` reminder export
 * 2. Passwordless Magic Link D1 auth, one-time replay protection & localStorage garage cloud migration
 * 3. 4 Event-Driven Email Alerts (`INSPECTION_30D`, `INSURANCE_30D`, `NEW_RECALL`, `SEASONAL`) & D1 deduplication Cron
 * 4. DriveLedger Pro ("Email-to-Log") inbound workshop receipt ingestion (`POST /api/garage/inbound-invoice`)
 * 5. Live First-Party Edge Forum Signature SVG Badge (`GET /api/badge/:id.svg`) & BBCode/Markdown embeds
 * 6. Shareable Public Seller Service Dossier (`/dossier/:slug` & `/api/dossier/:slug`) + 100% carVertical exclusivity
 * 7. 9:16 Shorts / TikTok / Reddit Content Studio (`/studio` & `buildViralStudioPackage`) + Phased 500+ Catalog Waves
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

import worker from '../src/worker/index.js';
import { runDailyGarageAlertDispatch } from '../src/worker/garageCloudApi.js';
import {
  parsePlainCalendarDate,
  daysBetweenPlainDates,
  addMonthsToPlainDate,
  generateGarageRemindersIcs,
  encodeStatelessSellerDossierToken,
  decodeStatelessSellerDossierToken,
  buildForumBadgeEmbedSnippets,
} from '../src/data/garageCalendarAndDossierEngine.js';
import {
  CATALOG_EXPANSION_PRESETS,
  getExpandedCatalogForWave,
  planWeeklySitemapReleaseWaves,
} from '../src/data/catalogExpansionWaves.js';
import { resolveEdgeSeoDocument } from '../src/seo/regionalSsrEngine.js';

function createPhase3MockD1() {
  const users = new Map();
  const magicTokens = new Map();
  const garageVehicles = new Map();
  const serviceLogs = new Map();
  const alertDeliveries = new Map();

  return {
    users,
    magicTokens,
    garageVehicles,
    serviceLogs,
    alertDeliveries,
    prepare(sql) {
      const norm = sql.replace(/\s+/g, ' ').trim();
      const executeAll = async (args = []) => {
        if (norm.includes('FROM magic_link_tokens WHERE token_hash = ?1')) {
          const row = magicTokens.get(args[0]);
          return { results: row ? [row] : [] };
        }
        if (norm.includes('FROM garage_vehicles WHERE user_id = ?1')) {
          const list = [...garageVehicles.values()].filter((v) => v.user_id === args[0]);
          return { results: list };
        }
        if (norm.includes('FROM garage_vehicles WHERE public_share_slug = ?1')) {
          const hit = [...garageVehicles.values()].find((v) => v.public_share_slug === args[0]);
          return { results: hit ? [hit] : [] };
        }
        if (norm.includes('FROM service_logs WHERE garage_vehicle_id = ?1')) {
          const list = [...serviceLogs.values()].filter((l) => l.garage_vehicle_id === args[0]);
          return { results: list };
        }
        if (norm.includes('FROM garage_vehicles gv JOIN users u')) {
          const joined = [...garageVehicles.values()]
            .filter((gv) => gv.alerts_enabled === 1)
            .map((gv) => {
              const usr = [...users.values()].find((u) => u.id === gv.user_id);
              return usr ? { ...gv, email: usr.email } : null;
            })
            .filter(Boolean);
          return { results: joined };
        }
        if (norm.includes('FROM alert_deliveries WHERE garage_vehicle_id = ?1')) {
          const key = `${args[0]}::${args[1]}::${args[2]}`;
          const row = alertDeliveries.get(key);
          return { results: row ? [row] : [] };
        }
        return { results: [] };
      };

      return {
        all: () => executeAll([]),
        bind(...args) {
          return {
            all: () => executeAll(args),
            async run() {
              if (norm.startsWith('INSERT INTO magic_link_tokens')) {
                magicTokens.set(args[0], {
                  token_hash: args[0],
                  email: args[1],
                  garage_snapshot_json: args[2],
                  expires_at: args[3],
                  used_at: null,
                });
              } else if (norm.startsWith('UPDATE magic_link_tokens SET used_at')) {
                const row = magicTokens.get(args[0]);
                if (row) row.used_at = new Date().toISOString();
              } else if (norm.startsWith('INSERT INTO users')) {
                users.set(args[1], {
                  id: args[0],
                  email: args[1],
                  preferred_region: args[2],
                });
              } else if (norm.startsWith('INSERT INTO garage_vehicles')) {
                garageVehicles.set(args[0], {
                  id: args[0],
                  user_id: args[1],
                  preset_id: args[2],
                  engine_code: args[3],
                  vin_or_reg: args[4],
                  region: args[5],
                  purchase_price_local: args[6],
                  current_odometer_km: args[7],
                  annual_distance_km: args[8],
                  urban_share_pct: args[9],
                  inspection_due_date: args[10],
                  insurance_renewal_date: args[11],
                  public_share_slug: args[12],
                  alerts_enabled: args[13],
                });
              } else if (
                norm.startsWith('INSERT OR REPLACE INTO service_logs') ||
                norm.startsWith('INSERT INTO service_logs')
              ) {
                const isInbound = norm.includes('1, datetime');
                serviceLogs.set(args[0], {
                  id: args[0],
                  garage_vehicle_id: args[1],
                  category: args[2],
                  assembly_id: args[3],
                  workshop_tier: args[4],
                  amount_local: args[5],
                  currency_code: args[6],
                  odometer_km: args[7],
                  service_date: args[8],
                  notes: args[9],
                  receipt_verified: isInbound ? 1 : args[10],
                });
              } else if (norm.startsWith('INSERT INTO alert_deliveries')) {
                const compositeKey = `${args[1]}::${args[2]}::${args[3]}`;
                alertDeliveries.set(compositeKey, {
                  id: args[0],
                  garage_vehicle_id: args[1],
                  alert_type: args[2],
                  reference_key: args[3],
                });
              }
              return { success: true };
            },
          };
        },
      };
    },
  };
}

test('P3-1: Location-agnostic calendar dates & RFC 5545 .ics reminder export prevent timezone drift', () => {
  const parsed = parsePlainCalendarDate('2027-01-01');
  assert.deepEqual(parsed, { year: 2027, month: 1, day: 1, iso: '2027-01-01' });
  assert.equal(parsePlainCalendarDate('2027-02-30'), null, 'Invalid Feb 30 must return null');

  assert.equal(daysBetweenPlainDates('2026-12-18', '2027-01-17'), 30);
  assert.equal(
    addMonthsToPlainDate('2026-01-31', 1),
    '2026-02-28',
    'Month-end Jan 31 + 1 month must clamp cleanly to Feb 28'
  );

  const ics = generateGarageRemindersIcs({
    vehicleName: 'VW Golf 2.0 TDI',
    presetId: 'vw-golf-20-tdi',
    vinOrReg: 'HJ18 OYW',
    inspectionDueDate: '2027-05-14',
    insuranceRenewalDate: '2027-06-02',
    nextMilestoneTitle: 'DSG DQ381 Wet-Clutch Fluid & Filter',
    nextMilestoneMonthsRemaining: 4,
    referenceTodayIso: '2026-12-18',
  });

  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270514'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270602'));
  assert.ok(ics.includes('TRIGGER:-P30D'));
  assert.ok(ics.includes('TRIGGER:-P7D'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
});

test('P3-2: Passwordless Magic Link D1 auth migrates localStorage garage, enforces one-time token replay protection & syncs D1', async () => {
  const mockDb = createPhase3MockD1();
  const env = { DB: mockDb, MAGIC_LINK_SECRET: 'test-phase3-hmac-secret' };

  const localSnapshot = {
    savedVehicles: [
      {
        presetId: 'peugeot-208-12-puretech',
        odometerMiles: 61000,
        purchasePriceUsd: 14500,
      },
    ],
    serviceLogsByPreset: {
      'peugeot-208-12-puretech': [
        {
          id: 'log-wetbelt-1',
          date: '2026-11-10',
          category: 'repair',
          title: 'Wet Timing Belt & Oil Strainer Clean',
          odometerMiles: 59500,
          costUsd: 980,
          receiptVerified: true,
        },
      ],
    },
    remindersByPreset: {
      'peugeot-208-12-puretech': {
        vinOrReg: 'AB20 XYZ',
        inspectionDueDate: '2027-01-10',
        insuranceRenewalDate: '2027-01-12',
        publicShareSlug: 'peugeot-208-12-puretech-verified1',
        alertsEnabled: true,
      },
    },
  };

  // 1. Request Magic Link with attached localStorage garage snapshot
  const reqLink = new Request('https://mydriveledger.com/api/garage/auth/request-link', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'owner@mydriveledger.com',
      region: 'UK',
      garageSnapshot: localSnapshot,
    }),
  });
  const resLink = await worker.fetch(reqLink, env, {});
  assert.equal(resLink.status, 200);
  const linkJson = await resLink.json();
  assert.equal(linkJson.ok, true);
  assert.ok(linkJson.previewMagicToken, 'Preview mode must return one-time verification token');

  // 2. Verify Magic Link -> creates user, imports garage + service logs into D1, returns signed sessionToken
  const verifyReq = new Request('https://mydriveledger.com/api/garage/auth/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      token: linkJson.previewMagicToken,
      region: 'UK',
    }),
  });
  const verifyRes = await worker.fetch(verifyReq, env, {});
  assert.equal(verifyRes.status, 200);
  const verifyJson = await verifyRes.json();
  assert.equal(verifyJson.ok, true);
  assert.ok(verifyJson.sessionToken.includes('.'));

  // 3. Replaying the same one-time Magic Link token MUST be rejected with 401
  const replayReq = new Request('https://mydriveledger.com/api/garage/auth/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: linkJson.previewMagicToken }),
  });
  const replayRes = await worker.fetch(replayReq, env, {});
  assert.equal(replayRes.status, 401, 'Used magic link token must be rejected on replay');

  // 4. Authenticated GET /api/garage/sync returns migrated D1 vehicles & service logs
  const syncGetReq = new Request('https://mydriveledger.com/api/garage/sync', {
    headers: { authorization: `Bearer ${verifyJson.sessionToken}` },
  });
  const syncGetRes = await worker.fetch(syncGetReq, env, {});
  assert.equal(syncGetRes.status, 200);
  const syncGetJson = await syncGetRes.json();
  assert.equal(syncGetJson.vehicles.length, 1);
  assert.equal(syncGetJson.serviceLogs.length, 1);
  assert.equal(syncGetJson.vehicles[0].public_share_slug, 'peugeot-208-12-puretech-verified1');
});

test('P3-3: Daily Alert Cron evaluates 4 event triggers with strict D1 deduplication & Inbound Email-to-Log works', async () => {
  const mockDb = createPhase3MockD1();
  const env = { DB: mockDb, INBOUND_EMAIL_WEBHOOK_SECRET: 'pro-inbound-key' };

  mockDb.users.set('driver@example.com', {
    id: 'usr_alert_1',
    email: 'driver@example.com',
    preferred_region: 'UK',
  });
  mockDb.garageVehicles.set('gv_alert_1', {
    id: 'gv_alert_1',
    user_id: 'usr_alert_1',
    preset_id: 'peugeot-208-12-puretech',
    region: 'UK',
    inspection_due_date: '2026-11-18', // 15 days after 2026-11-03 -> INSPECTION_30D
    insurance_renewal_date: '2026-11-25', // 22 days after 2026-11-03 -> INSURANCE_30D
    alerts_enabled: 1,
  });

  // Reference date in November also triggers SEASONAL (Winter) + NEW_RECALL (1.2 PureTech EU Safety Gate)
  const firstRun = await runDailyGarageAlertDispatch(env, '2026-11-03');
  assert.equal(firstRun.scanned, 1);
  assert.equal(firstRun.alertsQueued, 4, 'Must queue all 4 event-driven alert types on first run');

  // Running Cron a second time MUST send 0 duplicate emails!
  const secondRun = await runDailyGarageAlertDispatch(env, '2026-11-03');
  assert.equal(secondRun.alertsQueued, 0, 'Alert deduplication must suppress repeat emails');
  assert.equal(secondRun.duplicatesSkipped, 4);

  // DriveLedger Pro Inbound Email-to-Log receipt ingestion
  const inboundReq = new Request('https://mydriveledger.com/api/garage/inbound-invoice', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-driveledger-inbound-secret': 'pro-inbound-key',
    },
    body: JSON.stringify({
      garageVehicleId: 'gv_alert_1',
      amountLocal: 640,
      currencyCode: 'GBP',
      odometerKm: 98200,
      serviceDate: '2026-11-03',
      summary: 'Independent Specialist Oil & Wet-Belt Strainer Inspection',
    }),
  });
  const inboundRes = await worker.fetch(inboundReq, env, {});
  assert.equal(inboundRes.status, 201);
  const inboundJson = await inboundRes.json();
  assert.equal(inboundJson.receiptVerified, true);
});

test('P3-4: Live Edge Forum Badge (/api/badge/:id.svg) & Public Seller Service Dossier (/dossier/:slug) enforce carVertical exclusivity', async () => {
  const mockDb = createPhase3MockD1();
  mockDb.garageVehicles.set('gv_seller_1', {
    id: 'gv_seller_1',
    user_id: 'usr_1',
    preset_id: 'vw-golf-20-tdi',
    engine_code: 'EA288 2.0 TDI',
    vin_or_reg: 'WVWZZZAUZJW123456',
    region: 'EU',
    current_odometer_km: 138000,
    inspection_due_date: '2027-08-15',
    public_share_slug: 'vw-golf-20-tdi-9f2a1c',
    alerts_enabled: 1,
  });
  mockDb.serviceLogs.set('log_seller_1', {
    id: 'log_seller_1',
    garage_vehicle_id: 'gv_seller_1',
    category: 'maintenance',
    amount_local: 540,
    currency_code: 'EUR',
    odometer_km: 120000,
    service_date: '2026-06-12',
    notes: 'DQ381 DSG Wet-Clutch Oil & Filter Service',
    receipt_verified: 1,
  });

  // 1. Live Edge SVG Forum Badge
  const badgeReq = new Request(
    'https://mydriveledger.com/api/badge/vw-golf-20-tdi.svg?reg=EU&odo=85000&logs=3'
  );
  const badgeRes = await worker.fetch(badgeReq, { DB: mockDb }, {});
  assert.equal(badgeRes.status, 200);
  assert.ok(badgeRes.headers.get('content-type').includes('image/svg+xml'));
  const svgText = await badgeRes.text();
  assert.ok(svgText.includes('<svg'));
  assert.ok(svgText.includes('/km'), 'EU badge must render cost per km');
  assert.ok(svgText.includes('3 logs'));

  const embedSnippets = buildForumBadgeEmbedSnippets({
    presetId: 'vw-golf-20-tdi',
    vehicleName: 'VW Golf 2.0 TDI',
    region: 'EU',
    odometerMiles: 85000,
  });
  assert.ok(embedSnippets.bbcode.includes('[img]https://mydriveledger.com/api/badge/vw-golf-20-tdi.svg'));

  // 2. D1-backed Public Seller Dossier API + Stateless token round-trip
  const d1DossierReq = new Request('https://mydriveledger.com/api/dossier/vw-golf-20-tdi-9f2a1c');
  const d1DossierRes = await worker.fetch(d1DossierReq, { DB: mockDb }, {});
  assert.equal(d1DossierRes.status, 200);
  const d1Dossier = await d1DossierRes.json();
  assert.equal(d1Dossier.source, 'd1_verified_garage');
  assert.equal(d1Dossier.serviceLogs.length, 1);
  assert.equal(d1Dossier.vinOrRegMasked, 'WVWZZZAU*****3456', 'Public dossier must mask middle VIN digits');
  assert.equal(d1Dossier.buyerActions.carVerticalPartner, 'carVertical');
  assert.ok(
    !/carfax|autodna|autocheck|epicvin/i.test(JSON.stringify(d1Dossier)),
    'Seller dossier must maintain 100% carVertical exclusivity'
  );

  const statelessToken = encodeStatelessSellerDossierToken({
    presetId: 'bmw-320d-b47',
    region: 'UK',
    odometerMiles: 72000,
    vinOrReg: 'HJ19 ABC',
    serviceLogs: [{ date: '2026-09-01', title: 'ZF 8HP ATF Pan & Fluid', odometerMiles: 68000, costUsd: 620 }],
  });
  assert.ok(decodeStatelessSellerDossierToken(statelessToken));

  const ssrDoc = resolveEdgeSeoDocument(`/dossier/${statelessToken}`);
  assert.ok(ssrDoc && ssrDoc.status === 200);
  assert.equal(ssrDoc.robots, 'noindex, follow');

  // 3. SSR Render of PublicSellerDossierPage
  const { UnitProvider } = await import('../src/context/UnitContext.jsx');
  const { default: PublicSellerDossierPage } = await import(
    '../src/pages/PublicSellerDossierPage.jsx'
  );
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(
      UnitProvider,
      null,
      React.createElement(PublicSellerDossierPage, { dossierSlug: statelessToken })
    )
  );
  assert.ok(html.includes('data-testid="public-seller-dossier-page"'));
  assert.ok(html.includes('data-testid="seller-dossier-carvertical-cta"'));
  assert.ok(html.includes('Verify VIN on carVertical (-20%)'));
});

test('P3-5: 9:16 Shorts / TikTok / Reddit Content Studio & Phased 500+ Catalog Wave Planner pass all invariants', async () => {
  const {
    default: ViralContentStudioPage,
    buildViralStudioPackage,
  } = await import('../src/pages/ViralContentStudioPage.jsx');
  const { UnitProvider } = await import('../src/context/UnitContext.jsx');
  const { GarageProvider } = await import('../src/context/GarageContext.jsx');
  const { default: CloudGarageRemindersPanel } = await import(
    '../src/components/calculators/garage/CloudGarageRemindersPanel.jsx'
  );

  // 1. All 3 Content Studio modes generate 4 9:16 slides, timed 45s script & Reddit Markdown table
  for (const mode of ['dossier', 'rivalry', 'obd']) {
    const pkg = buildViralStudioPackage({
      mode,
      primaryPresetId: 'peugeot-208-12-puretech',
      rivalPresetId: 'toyota-corolla-18-hybrid',
      obdCode: 'P0016',
      region: 'UK',
    });
    assert.equal(pkg.slides.length, 4, `Studio mode ${mode} must produce 4 9:16 slides`);
    assert.ok(pkg.script45s.includes('[0:00–0:03 HOOK]'));
    assert.ok(pkg.script45s.includes('£'), 'UK studio package must use native £ GBP');
    assert.ok(pkg.redditMarkdown.includes('| :--- |'), 'Studio must emit valid Reddit Markdown table');
  }

  for (const regSlug of ['us', 'uk', 'eu']) {
    const doc = resolveEdgeSeoDocument(`/${regSlug}/studio`);
    assert.ok(doc && doc.status === 200, `/${regSlug}/studio must resolve 200 OK at Edge`);
  }

  const studioHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(UnitProvider, null, React.createElement(ViralContentStudioPage, null))
  );
  assert.ok(studioHtml.includes('data-testid="viral-content-studio-page"'));
  assert.ok(studioHtml.includes('data-testid="studio-9x16-preview"'));

  const garagePanelHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(
      UnitProvider,
      null,
      React.createElement(
        GarageProvider,
        null,
        React.createElement(CloudGarageRemindersPanel, {
          activeVehicle: CATALOG_EXPANSION_PRESETS[0],
          odometerMiles: 52000,
          sinkingForecast: { nextMilestone: { title: 'Transmission Service' }, monthsRemaining: 6 },
          activeServiceLogs: [],
        })
      )
    )
  );
  assert.ok(garagePanelHtml.includes('data-testid="cloud-garage-reminders-panel"'));
  assert.ok(garagePanelHtml.includes('data-testid="garage-export-ics-btn"'));

  // 2. Catalog Expansion Waves & Weekly 150-300 URL Budget Governance
  const expanded = getExpandedCatalogForWave(3);
  assert.ok(
    expanded.length >= 191,
    `Expected Wave-3 expanded catalog >= 191 models, got ${expanded.length}`
  );
  const corsaE = CATALOG_EXPANSION_PRESETS.find((p) => p.id === 'opel-corsa-f-50kwh-electric');
  assert.ok(corsaE && !corsaE.markets.includes('US'), 'Opel Corsa-e must never target US market');
  const silverado = CATALOG_EXPANSION_PRESETS.find((p) => p.id === 'chevrolet-silverado-1500-53-l84');
  assert.deepEqual(silverado.markets, ['US'], 'Silverado 5.3 L84 must target US market only');

  const wavePlan = planWeeklySitemapReleaseWaves({
    targetWaveSize: 200,
    searchConsoleTelemetry: [
      { urlPath: '/eu/obd/opel-corsa-f-50kwh-electric/u0100', ageDays: 105, impressions90d: 0, parentPath: '/eu/tco/opel-corsa-f-50kwh-electric' },
      { urlPath: '/uk/tco/toyota-yaris-xp210-15-hybrid', ageDays: 105, impressions90d: 420 },
    ],
  });
  assert.ok(wavePlan.totalQualifiedExpansionUrls >= 60);
  assert.ok(wavePlan.waves.every((w) => w.withinSafeBudget && w.urlCount <= 300));
  assert.equal(wavePlan.killRuleActions[0].action, 'CONSOLIDATE_301');
  assert.equal(wavePlan.killRuleActions[1].action, 'KEEP');
});
