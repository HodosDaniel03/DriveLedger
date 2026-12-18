import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  MULTI_CODE_CORRELATION_RULES,
  correlateMultipleObdCodes,
  suggestRelatedObdCodes,
} from '../src/data/obdCorrelationEngine.js';
import { OBD_CODES, calculateObdWorkshopEstimate } from '../src/data/obdCodes.js';
import { VEHICLE_PRESETS } from '../src/data/vehiclePresets.js';
import { isObdCompatibleWithVehicle } from '../src/data/seoMatrixData.js';

const HUNGARIAN_ACCENT_REGEX = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;

function assertFiniteEstimateShape(res) {
  assert.ok(Array.isArray(res.naiveCombinedEstimateUsd) && res.naiveCombinedEstimateUsd.length === 2);
  assert.ok(Array.isArray(res.deduplicatedEstimateUsd) && res.deduplicatedEstimateUsd.length === 2);
  assert.ok(Array.isArray(res.estimatedOverlapSavingsRangeUsd) && res.estimatedOverlapSavingsRangeUsd.length === 2);

  for (const val of [
    ...res.naiveCombinedEstimateUsd,
    ...res.deduplicatedEstimateUsd,
    ...res.estimatedOverlapSavingsRangeUsd,
    res.estimatedOverlapSavingsUsd,
    res.overlapDiscountPct,
  ]) {
    assert.equal(typeof val, 'number');
    assert.ok(Number.isFinite(val), `Expected finite number, got ${val}`);
    assert.ok(val >= 0, `Expected non-negative number, got ${val}`);
  }

  assert.ok(res.naiveCombinedEstimateUsd[0] <= res.naiveCombinedEstimateUsd[1]);
  assert.ok(res.deduplicatedEstimateUsd[0] <= res.deduplicatedEstimateUsd[1]);
  assert.ok(res.deduplicatedEstimateUsd[0] <= res.naiveCombinedEstimateUsd[0]);
  assert.ok(res.deduplicatedEstimateUsd[1] <= res.naiveCombinedEstimateUsd[1]);
}

function assertNoHungarianAccents(res) {
  const serialized = JSON.stringify(res);
  assert.equal(HUNGARIAN_ACCENT_REGEX.test(serialized), false, `Found Hungarian accent in output: ${serialized}`);
}

test('1. Source file & rules contain 100% English copy with zero Hungarian accents', () => {
  const srcPath = path.resolve(process.cwd(), 'src/data/obdCorrelationEngine.js');
  const raw = fs.readFileSync(srcPath, 'utf8');
  assert.equal(
    HUNGARIAN_ACCENT_REGEX.test(raw),
    false,
    'src/data/obdCorrelationEngine.js must not contain Hungarian accented characters'
  );
  assert.ok(Array.isArray(MULTI_CODE_CORRELATION_RULES));
  assert.ok(MULTI_CODE_CORRELATION_RULES.length >= 9);
  for (const rule of MULTI_CODE_CORRELATION_RULES) {
    assert.ok(rule.id);
    assert.ok(rule.primaryCascadeTitle.length > 10);
    assert.ok(rule.sharedRootCauseExplanation.length > 30);
    assert.ok(rule.antiUpsellWarning.length > 20);
    assert.ok(rule.orderedInspectionSteps.length >= 3 && rule.orderedInspectionSteps.length <= 5);
    assert.ok(rule.overlapDiscountPct >= 0.22 && rule.overlapDiscountPct <= 0.35);
  }
});

test('2. All required real-world multi-DTC cascade rules match accurately', () => {
  const requiredCascades = [
    { codes: ['P0171', 'P0300'], expectedText: /vacuum|pcv|unmetered|lean/i },
    { codes: ['P0171', 'P0301'], expectedText: /vacuum|pcv|unmetered|lean/i },
    { codes: ['P0128', 'P2002'], expectedText: /thermostat|75c|regen/i },
    { codes: ['P0128', 'P2463'], expectedText: /thermostat|75c|regen/i },
    { codes: ['P0299', 'P2002'], expectedText: /intercooler|boost|soot|dpf/i },
    { codes: ['P0401', 'P2002'], expectedText: /egr|cooler|soot|dpf/i },
    { codes: ['P0087', 'P0300'], expectedText: /fuel rail|hpfp|starvation/i },
    { codes: ['P0087', 'P0299'], expectedText: /fuel rail|hpfp|starvation|boost/i },
    { codes: ['P0420', 'P0300'], expectedText: /before.*cat|upstream|misfire/i, antiUpsellText: /before/i },
    { codes: ['P0420', 'P0171'], expectedText: /before.*cat|upstream|lean/i, antiUpsellText: /before/i },
    { codes: ['U0100', 'P0700'], expectedText: /can|ground|voltage|tcm/i },
  ];

  for (const scenario of requiredCascades) {
    const res = correlateMultipleObdCodes(scenario.codes);
    assert.equal(res.isMultiCode, true);
    assert.equal(res.matchType, 'rule', `Expected explicit rule match for ${scenario.codes.join('+')}`);
    assert.deepEqual(res.codes, scenario.codes);
    assert.ok(
      scenario.expectedText.test(`${res.primaryCascadeTitle} ${res.sharedRootCauseExplanation}`),
      `Missing expected cascade description for ${scenario.codes.join('+')}`
    );
    if (scenario.antiUpsellText) {
      assert.ok(scenario.antiUpsellText.test(res.antiUpsellWarning));
    }
    assert.ok(res.orderedInspectionSteps.length >= 3 && res.orderedInspectionSteps.length <= 5);
    assert.ok(res.overlapDiscountPct >= 22 && res.overlapDiscountPct <= 35);
    assert.ok(res.estimatedOverlapSavingsUsd > 0);
    assertFiniteEstimateShape(res);
    assertNoHungarianAccents(res);
  }
});

test('3. Compound 3-4 code cascades synthesize multiple rules & respect 22%-35% overlap cap', () => {
  const res1 = correlateMultipleObdCodes(['P0420', 'P0300', 'P0171']);
  assert.equal(res1.isMultiCode, true);
  assert.equal(res1.matchType, 'rule');
  assert.equal(res1.codes.length, 3);
  assert.ok(res1.matchedRuleIds.length >= 2);
  assert.ok(res1.overlapDiscountPct >= 22 && res1.overlapDiscountPct <= 35);
  assertFiniteEstimateShape(res1);

  const res2 = correlateMultipleObdCodes(['P0128', 'P0299', 'P0401', 'P2002']);
  assert.equal(res2.isMultiCode, true);
  assert.equal(res2.codes.length, 4);
  assert.ok(res2.matchedRuleIds.length >= 3);
  assert.ok(res2.overlapDiscountPct >= 22 && res2.overlapDiscountPct <= 35);
  assertFiniteEstimateShape(res2);
});

test('4. Dynamic correlation fallback handles shared category, shared keywords, and distinct systems', () => {
  // Shared systemCategory ('Emissions & Exhaust') without explicit rule
  const sharedCat = correlateMultipleObdCodes(['P0455', 'P0442']);
  assert.equal(sharedCat.isMultiCode, true);
  assert.equal(sharedCat.matchType, 'dynamic');
  assert.ok(sharedCat.sharedCategories.includes('Emissions & Exhaust'));
  assert.ok(sharedCat.orderedInspectionSteps.length >= 3 && sharedCat.orderedInspectionSteps.length <= 5);
  assert.ok(sharedCat.overlapDiscountPct >= 22 && sharedCat.overlapDiscountPct <= 35);
  assert.ok(sharedCat.estimatedOverlapSavingsUsd > 0);
  assertFiniteEstimateShape(sharedCat);

  // Shared rootCauses keywords across different categories (P0299 Forced Induction & Air + P0401 Emissions & Exhaust)
  const sharedKw = correlateMultipleObdCodes(['P0299', 'P0401']);
  assert.equal(sharedKw.isMultiCode, true);
  assert.equal(sharedKw.matchType, 'dynamic');
  assert.ok(sharedKw.sharedKeywords.length >= 1);
  assert.ok(sharedKw.orderedInspectionSteps.length >= 3 && sharedKw.orderedInspectionSteps.length <= 5);
  assert.ok(sharedKw.overlapDiscountPct >= 22 && sharedKw.overlapDiscountPct <= 35);
  assertFiniteEstimateShape(sharedKw);

  // Separate subsystems (P0455 EVAP + P0A80 HV Battery) still return graceful 2-code estimate
  const distinctSys = correlateMultipleObdCodes(['P0455', 'P0A80']);
  assert.equal(distinctSys.isMultiCode, true);
  assert.equal(distinctSys.matchType, 'dynamic');
  assert.ok(distinctSys.orderedInspectionSteps.length >= 3 && distinctSys.orderedInspectionSteps.length <= 5);
  assert.ok(distinctSys.overlapDiscountPct >= 22 && distinctSys.overlapDiscountPct <= 35);
  assertFiniteEstimateShape(distinctSys);
  assertNoHungarianAccents(distinctSys);
});

test('5. Graceful 0-1 code handling, deduplication, normalization, and max-4 capping', () => {
  for (const emptyInput of [[], null, undefined, ['', null, undefined, 'P9999', 'BADCODE']]) {
    const res = correlateMultipleObdCodes(emptyInput);
    assert.equal(res.isMultiCode, false);
    assert.deepEqual(res.codes, []);
    assert.equal(res.estimatedOverlapSavingsUsd, 0);
    assertFiniteEstimateShape(res);
  }

  // Case-insensitive & whitespace deduplication down to 1 code
  const singleDup = correlateMultipleObdCodes([' p0171 ', 'P0171', 'p0171']);
  assert.equal(singleDup.isMultiCode, false);
  assert.deepEqual(singleDup.codes, ['P0171']);
  assert.equal(singleDup.matchType, 'single');
  assert.equal(singleDup.estimatedOverlapSavingsUsd, 0);
  assert.deepEqual(singleDup.naiveCombinedEstimateUsd, singleDup.deduplicatedEstimateUsd);
  assert.ok(singleDup.orderedInspectionSteps.length >= 3);
  assertFiniteEstimateShape(singleDup);

  // Max 4 valid codes cap
  const capped = correlateMultipleObdCodes(['p0171', 'p0300', 'P0171', 'p0420', 'p0101', 'p2002']);
  assert.equal(capped.isMultiCode, true);
  assert.deepEqual(capped.codes, ['P0171', 'P0300', 'P0420', 'P0101']);
  assert.deepEqual(capped.truncatedExtraCodes, ['P2002']);
  assertFiniteEstimateShape(capped);
});

test('6. Labor tier scaling & extreme vehicle wear-factor clamping produce zero NaN/Infinity/negative', () => {
  const tiers = ['diy', 'independent', 'dealership'];
  const estimates = tiers.map((tier) => correlateMultipleObdCodes(['P0128', 'P2002'], null, tier));

  // Dealership >= Independent >= DIY
  assert.ok(estimates[2].naiveCombinedEstimateUsd[1] > estimates[1].naiveCombinedEstimateUsd[1]);
  assert.ok(estimates[1].naiveCombinedEstimateUsd[1] > estimates[0].naiveCombinedEstimateUsd[1]);

  for (const est of estimates) {
    assertFiniteEstimateShape(est);
    assert.ok(est.estimatedOverlapSavingsUsd > 0);
    assert.ok(est.overlapDiscountPct >= 22 && est.overlapDiscountPct <= 35);
  }

  // Verify exact sum matches calculateObdWorkshopEstimate for naiveCombinedEstimateUsd
  const golfTdi = VEHICLE_PRESETS.find((v) => v.id === 'vw-golf-20-tdi');
  const resWithVehicle = correlateMultipleObdCodes(['P0128', 'P2002'], golfTdi, 'independent');
  const p0128Est = calculateObdWorkshopEstimate(
    OBD_CODES.find((c) => c.code === 'P0128'),
    'independent',
    { vehicle: golfTdi }
  );
  const p2002Est = calculateObdWorkshopEstimate(
    OBD_CODES.find((c) => c.code === 'P2002'),
    'independent',
    { vehicle: golfTdi }
  );
  assert.deepEqual(resWithVehicle.naiveCombinedEstimateUsd, [
    p0128Est.minTotalUsd + p2002Est.minTotalUsd,
    p0128Est.maxTotalUsd + p2002Est.maxTotalUsd,
  ]);

  // Extreme/corrupted vehicle maintenanceWearFactor inputs
  for (const badWear of [0, -500, NaN, Infinity, -Infinity, 1000000, 'garbage']) {
    const res = correlateMultipleObdCodes(
      ['P0171', 'P0300'],
      { maintenanceWearFactor: badWear },
      'invalid-tier'
    );
    assert.equal(res.laborTierId, 'independent');
    assertFiniteEstimateShape(res);
  }
});

test('7. suggestRelatedObdCodes respects powertrain compatibility across Diesel, Petrol, Hybrid, EV, and null', () => {
  const dieselVehicle = VEHICLE_PRESETS.find((v) => v.id === 'vw-golf-20-tdi');
  const petrolTurboVehicle = VEHICLE_PRESETS.find((v) => v.id === 'audi-a4-20-tfsi');
  const hybridVehicle = VEHICLE_PRESETS.find((v) => v.id === 'toyota-camry-hybrid');
  const evVehicle = VEHICLE_PRESETS.find((v) => v.id === 'tesla-model-3-lr');
  const naPetrolVehicle = { id: 'custom-na', powertrain: 'gasoline-na', fuelType: 'Gasoline', isEv: false };

  // Diesel P2002: should suggest 3-4 diesel-compatible cascade codes (e.g. P0128, P0299, P0401, P2463)
  const dieselRelated = suggestRelatedObdCodes('P2002', dieselVehicle);
  assert.ok(dieselRelated.length >= 3 && dieselRelated.length <= 4);
  for (const item of dieselRelated) {
    assert.notEqual(item.code, 'P2002');
    assert.equal(isObdCompatibleWithVehicle(dieselVehicle, item), true);
  }
  assert.ok(dieselRelated.some((c) => ['P0128', 'P0299', 'P0401'].includes(c.code)));

  // Petrol Turbo P0171: 3-4 compatible codes, zero diesel/HV codes
  const petrolRelated = suggestRelatedObdCodes('p0171', petrolTurboVehicle);
  assert.ok(petrolRelated.length >= 3 && petrolRelated.length <= 4);
  for (const item of petrolRelated) {
    assert.notEqual(item.code, 'P0171');
    assert.equal(isObdCompatibleWithVehicle(petrolTurboVehicle, item), true);
    assert.ok(!['P2002', 'P2463', 'P20EE', 'P0A80'].includes(item.code));
  }
  assert.ok(petrolRelated.some((c) => ['P0300', 'P0301', 'P0420'].includes(c.code)));

  // Naturally aspirated petrol: excludes P0299 turbo & diesel codes
  const naRelated = suggestRelatedObdCodes('P0171', naPetrolVehicle);
  assert.ok(naRelated.length >= 3 && naRelated.length <= 4);
  for (const item of naRelated) {
    assert.equal(isObdCompatibleWithVehicle(naPetrolVehicle, item), true);
    assert.notEqual(item.code, 'P0299');
  }

  // Hybrid P0420: 3-4 hybrid-compatible codes, zero diesel-only codes
  const hybridRelated = suggestRelatedObdCodes('P0420', hybridVehicle);
  assert.ok(hybridRelated.length >= 3 && hybridRelated.length <= 4);
  for (const item of hybridRelated) {
    assert.equal(isObdCompatibleWithVehicle(hybridVehicle, item), true);
    assert.ok(!['P2002', 'P2463', 'P20EE'].includes(item.code));
  }

  // Pure EV: strictly EV-compatible only (zero ICE/diesel/petrol contamination)
  const evFromBattery = suggestRelatedObdCodes('P0A80', evVehicle);
  assert.ok(evFromBattery.length >= 2 && evFromBattery.length <= 4);
  for (const item of evFromBattery) {
    assert.notEqual(item.code, 'P0A80');
    assert.equal(isObdCompatibleWithVehicle(evVehicle, item), true);
  }
  // Canonical powertrainType-only EV object
  const evViaPowertrainType = suggestRelatedObdCodes('U0100', { powertrainType: 'EV' });
  assert.ok(evViaPowertrainType.length >= 2);
  assert.ok(evViaPowertrainType.every((c) => ['P0A80', 'P0128'].includes(c.code)));

  // Null vehicle fallback: returns 3-4 realistic codes without throwing
  const nullVehicleRelated = suggestRelatedObdCodes('P0171', null);
  assert.ok(nullVehicleRelated.length >= 3 && nullVehicleRelated.length <= 4);
  assertNoHungarianAccents(nullVehicleRelated);
});
