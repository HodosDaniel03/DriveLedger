import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  WORKSHOP_REPAIR_CATALOG,
  evaluateWorkshopQuote,
  matchVehiclesToBudget,
  SELLER_CLAIM_OPTIONS,
  LISTING_RED_FLAG_OPTIONS,
  parseListingClaimsFromText,
  analyzeListingDealScore,
  WMI_MANUFACTURER_MAP,
  VIN_YEAR_CODES,
  decodeVinOfflineAndMatch,
  fetchNhtsaVinAndRecalls,
  forecastServiceSinkingFund,
} from '../src/data/smartToolsEngine.js';
import { BRAND_DIRECTORY } from '../src/data/brandDirectory.js';
import { VEHICLE_PRESETS, getPresetById } from '../src/data/vehiclePresets.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function assertFiniteNonNegative(val, label) {
  assert.equal(typeof val, 'number', `${label} must be a number`);
  assert.ok(Number.isFinite(val), `${label} must be finite (got ${val})`);
  assert.ok(val >= 0, `${label} must be >= 0 (got ${val})`);
}

function assertFiniteNumber(val, label) {
  assert.equal(typeof val, 'number', `${label} must be a number`);
  assert.ok(Number.isFinite(val), `${label} must be finite (got ${val})`);
}

// ============================================================================
// 0. ENGLISH COPY & HYGIENE GUARD
// ============================================================================

test('0. Hygiene: zero Hungarian accented characters in smartToolsEngine.js and test file', () => {
  const hungarianRegex = /[\u00e1\u00e9\u00ed\u00f3\u00f6\u0151\u00fa\u00fc\u0171\u00c1\u00c9\u00cd\u00d3\u00d6\u0150\u00da\u00dc\u0170]/;
  const engineSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/data/smartToolsEngine.js'), 'utf8');
  const testSrc = fs.readFileSync(path.join(ROOT_DIR, 'tests/smartToolsEngine.test.js'), 'utf8');
  assert.equal(hungarianRegex.test(engineSrc), false, 'smartToolsEngine.js must contain zero Hungarian accents');
  assert.equal(hungarianRegex.test(testSrc), false, 'smartToolsEngine.test.js must contain zero Hungarian accents');
});

// ============================================================================
// 1. WORKSHOP REPAIR CATALOG & QUOTE EVALUATOR
// ============================================================================

test('1a. WORKSHOP_REPAIR_CATALOG contains all 12 required procedures with valid schemas', () => {
  const expectedIds = [
    'timing-belt-waterpump',
    'timing-chain-kit',
    'dmf-clutch-kit',
    'dpf-cleaning-regen',
    'dpf-replacement',
    'turbocharger-assembly',
    'dsg-atf-service',
    'brake-rotors-pads-axle',
    'suspension-control-arms-shocks',
    'gdi-walnut-blast',
    'injector-set-service',
    'ev-hv-coolant-valve',
  ];

  assert.equal(WORKSHOP_REPAIR_CATALOG.length, 12);
  assert.deepEqual(
    WORKSHOP_REPAIR_CATALOG.map((s) => s.id),
    expectedIds
  );

  for (const proc of WORKSHOP_REPAIR_CATALOG) {
    assert.ok(proc.label && proc.category && proc.description);
    assert.ok(Array.isArray(proc.applicablePowertrains) && proc.applicablePowertrains.length >= 1);
    assert.equal(proc.laborHoursRange.length, 2);
    assert.ok(proc.laborHoursRange[0] > 0 && proc.laborHoursRange[1] >= proc.laborHoursRange[0]);
    assert.equal(proc.oePartsUsdRange.length, 2);
    assert.ok(proc.oePartsUsdRange[0] > 0 && proc.oePartsUsdRange[1] >= proc.oePartsUsdRange[0]);
    assert.equal(proc.mechanicQuestions.length, 3);
  }
});

test('1b. evaluateWorkshopQuote classifies all 4 verdicts and scales by workshop tier and wear factor', () => {
  const vwGolf = getPresetById('vw-golf-20-tdi');
  const baseline = evaluateWorkshopQuote({
    vehicle: vwGolf,
    serviceId: 'timing-belt-waterpump',
    quotedTotalUsd: 1000,
    workshopTier: 'independent',
  });

  assert.equal(baseline.workshopTier, 'independent');
  assert.equal(baseline.fairTotalRangeUsd[0], baseline.fairLaborRangeUsd[0] + baseline.fairPartsRangeUsd[0]);
  assert.equal(baseline.fairTotalRangeUsd[1], baseline.fairLaborRangeUsd[1] + baseline.fairPartsRangeUsd[1]);
  assert.equal(baseline.mechanicQuestions.length, 3);

  const dealership = evaluateWorkshopQuote({
    vehicle: vwGolf,
    serviceId: 'timing-belt-waterpump',
    quotedTotalUsd: 1000,
    workshopTier: 'dealership',
  });
  const diy = evaluateWorkshopQuote({
    vehicle: vwGolf,
    serviceId: 'timing-belt-waterpump',
    quotedTotalUsd: 500,
    workshopTier: 'diy',
  });

  assert.ok(dealership.fairMidpointUsd > baseline.fairMidpointUsd);
  assert.equal(diy.fairLaborRangeUsd[0], 0);
  assert.equal(diy.fairLaborRangeUsd[1], 0);

  // Verdict boundaries
  const great = evaluateWorkshopQuote({
    vehicle: vwGolf,
    serviceId: 'timing-belt-waterpump',
    quotedTotalUsd: baseline.fairTotalRangeUsd[0] - 80,
    workshopTier: 'independent',
  });
  assert.equal(great.verdict, 'great-price');
  assert.equal(great.potentialSavingsUsd, 0);

  const fair = evaluateWorkshopQuote({
    vehicle: vwGolf,
    serviceId: 'timing-belt-waterpump',
    quotedTotalUsd: baseline.fairMidpointUsd,
    workshopTier: 'independent',
  });
  assert.equal(fair.verdict, 'fair');

  const slightlyHigh = evaluateWorkshopQuote({
    vehicle: vwGolf,
    serviceId: 'timing-belt-waterpump',
    quotedTotalUsd: Math.round(baseline.fairTotalRangeUsd[1] * 1.12),
    workshopTier: 'independent',
  });
  assert.equal(slightlyHigh.verdict, 'slightly-high');
  assert.ok(slightlyHigh.potentialSavingsUsd > 0);

  const overpriced = evaluateWorkshopQuote({
    vehicle: vwGolf,
    serviceId: 'timing-belt-waterpump',
    quotedTotalUsd: Math.round(baseline.fairTotalRangeUsd[1] * 1.65),
    workshopTier: 'independent',
  });
  assert.equal(overpriced.verdict, 'overpriced');
  assert.ok(overpriced.potentialSavingsUsd > slightlyHigh.potentialSavingsUsd);

  // Labor + Parts fallback when quotedTotalUsd is omitted
  const fromBreakdown = evaluateWorkshopQuote({
    vehicle: vwGolf,
    serviceId: 'dsg-atf-service',
    quotedLaborUsd: 240,
    quotedPartsUsd: 260,
  });
  assert.equal(fromBreakdown.quotedTotalUsd, 500);
});

test('1c. evaluateWorkshopQuote handles extreme inputs without NaN/Infinity/negative prices', () => {
  for (const extreme of [0, -500, 1000000, null, undefined]) {
    const res = evaluateWorkshopQuote({
      vehicle: { maintenanceWearFactor: extreme },
      serviceId: 'unknown-service-id',
      quotedTotalUsd: extreme,
      quotedLaborUsd: extreme,
      quotedPartsUsd: extreme,
      workshopTier: extreme === null ? null : 'independent',
    });
    assertFiniteNonNegative(res.quotedTotalUsd, 'quotedTotalUsd');
    assertFiniteNonNegative(res.fairMidpointUsd, 'fairMidpointUsd');
    assertFiniteNonNegative(res.potentialSavingsUsd, 'potentialSavingsUsd');
    assertFiniteNumber(res.deltaUsd, 'deltaUsd');
    assertFiniteNumber(res.deltaPct, 'deltaPct');
    assert.ok(['great-price', 'fair', 'slightly-high', 'overpriced'].includes(res.verdict));
  }
});

// ============================================================================
// 2. BUDGET-FIRST VEHICLE MATCHER
// ============================================================================

test('2a. matchVehiclesToBudget returns top 8 sorted candidates, strictMatchesCount, and customVehicles', () => {
  const customEv = {
    id: 'custom-budget-ev',
    name: 'Custom City Compact EV',
    shortName: 'Custom EV',
    brand: 'Custom',
    bodyType: 'hatchback',
    powertrain: 'ev',
    isEv: true,
    purchasePriceUsd: 17500,
    defaultOdometerMiles: 24000,
    annualDistanceMiles: 10000,
    mpgUs: 120,
    defaultFuelPriceUsdGal: 0.14,
    annualInsuranceUsd: 950,
    baseAnnualMaintenanceUsd: 350,
    maintenanceWearFactor: 0.78,
    rating: 4.8,
  };

  const result = matchVehiclesToBudget({
    monthlyBudgetUsd: 650,
    annualDistanceMiles: 12000,
    urbanSharePct: 50,
    bodyType: 'all',
    powertrainPref: 'all',
    financeType: 'loan',
    maxPurchasePriceUsd: 45000,
    customVehicles: [customEv],
  });

  assert.ok(result.candidates.length > 0 && result.candidates.length <= 8);
  assertFiniteNonNegative(result.strictMatchesCount, 'strictMatchesCount');
  assert.ok(result.parameters.monthlyBudgetUsd === 650);

  for (const c of result.candidates) {
    assert.ok(c.preset && c.preset.id);
    assertFiniteNonNegative(c.monthlyAllInUsd, 'monthlyAllInUsd');
    assertFiniteNonNegative(c.purchasePriceUsd, 'purchasePriceUsd');
    assertFiniteNonNegative(c.monthlyFuelUsd, 'monthlyFuelUsd');
    assertFiniteNonNegative(c.monthlyMaintenanceUsd, 'monthlyMaintenanceUsd');
    assertFiniteNonNegative(c.monthlyDepreciationUsd, 'monthlyDepreciationUsd');
    assert.ok(c.reliabilityScore >= 18 && c.reliabilityScore <= 95);
    assert.ok(c.suitabilityScore >= 0 && c.suitabilityScore <= 100);
    assert.equal(typeof c.withinBudget, 'boolean');
    assert.equal(c.withinBudget, c.monthlyAllInUsd <= 650);
    assertFiniteNumber(c.budgetDeltaUsd, 'budgetDeltaUsd');
    assert.equal(typeof c.dpfUrbanWarning, 'boolean');
    assert.ok(typeof c.fitReason === 'string' && c.fitReason.length > 10);
  }
});

test('2b. matchVehiclesToBudget triggers dpfUrbanWarning for diesel at >=65% urban and penalizes suitability by 22 points', () => {
  const highUrbanDiesel = matchVehiclesToBudget({
    monthlyBudgetUsd: 900,
    annualDistanceMiles: 12000,
    urbanSharePct: 75,
    powertrainPref: 'diesel',
    maxPurchasePriceUsd: 80000,
  });
  const lowUrbanDiesel = matchVehiclesToBudget({
    monthlyBudgetUsd: 900,
    annualDistanceMiles: 12000,
    urbanSharePct: 30,
    powertrainPref: 'diesel',
    maxPurchasePriceUsd: 80000,
  });

  assert.ok(highUrbanDiesel.candidates.length > 0);
  for (const c of highUrbanDiesel.candidates) {
    assert.equal(c.dpfUrbanWarning, true);
  }
  for (const c of lowUrbanDiesel.candidates) {
    assert.equal(c.dpfUrbanWarning, false);
  }

  // Compare same preset across 75% vs 64% urban share
  const at64 = matchVehiclesToBudget({
    monthlyBudgetUsd: 900,
    annualDistanceMiles: 12000,
    urbanSharePct: 64,
    powertrainPref: 'diesel',
    maxPurchasePriceUsd: 80000,
  });
  const at65 = matchVehiclesToBudget({
    monthlyBudgetUsd: 900,
    annualDistanceMiles: 12000,
    urbanSharePct: 65,
    powertrainPref: 'diesel',
    maxPurchasePriceUsd: 80000,
  });
  const sampleId = at64.candidates[0].preset.id;
  const c64 = at64.candidates.find((c) => c.preset.id === sampleId);
  const c65 = at65.candidates.find((c) => c.preset.id === sampleId);
  assert.ok(c64 && c65);
  assert.equal(c64.dpfUrbanWarning, false);
  assert.equal(c65.dpfUrbanWarning, true);
  assert.ok(c64.suitabilityScore - c65.suitabilityScore >= 20);
});

test('2c. matchVehiclesToBudget handles extreme inputs safely', () => {
  for (const extreme of [0, -500, 1000000, null, undefined]) {
    const res = matchVehiclesToBudget({
      monthlyBudgetUsd: extreme,
      annualDistanceMiles: extreme,
      urbanSharePct: extreme,
      maxPurchasePriceUsd: extreme === 0 || extreme === -500 ? extreme : 80000,
      customVehicles: extreme === null ? null : [],
    });
    assert.ok(Array.isArray(res.candidates));
    assertFiniteNonNegative(res.strictMatchesCount, 'strictMatchesCount');
    for (const c of res.candidates) {
      assertFiniteNonNegative(c.monthlyAllInUsd, 'monthlyAllInUsd');
      assertFiniteNonNegative(c.reliabilityScore, 'reliabilityScore');
      assertFiniteNonNegative(c.suitabilityScore, 'suitabilityScore');
    }
  }
});

// ============================================================================
// 3. LISTING DEAL SCORE & SELLER CLAIM / RED-FLAG ANALYZER
// ============================================================================

test('3a. parseListingClaimsFromText detects claims and red flags without false history conflict', () => {
  const cleanListing = parseListingClaimsFromText(
    'One owner garage kept, timing belt and water pump done at 85k, full service history, DSG fluid changed.'
  );
  assert.ok(cleanListing.claimedServices.includes('timing-belt-done'));
  assert.ok(cleanListing.claimedServices.includes('dsg-atf-serviced'));
  assert.ok(cleanListing.claimedServices.includes('full-service-history'));
  assert.ok(cleanListing.claimedServices.includes('single-owner-garage'));
  assert.equal(cleanListing.redFlags.length, 0);

  const riskyListing = parseListingClaimsFromText(
    'Quick sale sold as is, check engine light on, DPF delete, no service history, chain rattle on cold start.'
  );
  assert.ok(riskyListing.redFlags.includes('no-service-history'));
  assert.ok(riskyListing.redFlags.includes('dpf-egr-delete'));
  assert.ok(riskyListing.redFlags.includes('warning-light-on'));
  assert.ok(riskyListing.redFlags.includes('as-is-quick-sale'));
  assert.ok(riskyListing.redFlags.includes('cold-start-rattle'));
  assert.equal(riskyListing.claimedServices.includes('full-service-history'), false);

  const emptyParse = parseListingClaimsFromText(null);
  assert.deepEqual(emptyParse.claimedServices, []);
  assert.deepEqual(emptyParse.redFlags, []);
});

test('3b. analyzeListingDealScore evaluates strong-buy, fair-deal, caution, and walk-away scenarios', () => {
  const vehicle = getPresetById('vw-golf-20-tdi');
  assert.ok(SELLER_CLAIM_OPTIONS.length >= 6);
  assert.ok(LISTING_RED_FLAG_OPTIONS.length >= 6);

  const strongBuy = analyzeListingDealScore({
    vehicle,
    askingPriceUsd: Math.round(vehicle.purchasePriceUsd * 0.78),
    odometerMiles: vehicle.defaultOdometerMiles,
    claimedCompletedServices: ['timing-belt-done', 'dsg-atf-serviced'],
    redFlags: [],
  });
  assert.equal(strongBuy.scoreTier, 'strong-buy');
  assert.ok(strongBuy.dealScore >= 78);
  assert.ok(strongBuy.verifiedCreditUsd > 0);
  assert.equal(strongBuy.riskPenaltyUsd, 0);
  assert.ok(strongBuy.adjustedTargetOfferUsd <= Math.round(vehicle.purchasePriceUsd * 0.78));
  assert.ok(strongBuy.walkAwayCeilingUsd >= strongBuy.adjustedTargetOfferUsd);
  assert.ok(strongBuy.requiredProofDocs.length >= 2);

  const fairDeal = analyzeListingDealScore({
    vehicle,
    askingPriceUsd: vehicle.purchasePriceUsd,
    odometerMiles: vehicle.defaultOdometerMiles,
  });
  assert.equal(fairDeal.scoreTier, 'fair-deal');

  const walkAway = analyzeListingDealScore({
    vehicle,
    askingPriceUsd: Math.round(vehicle.purchasePriceUsd * 1.25),
    odometerMiles: vehicle.defaultOdometerMiles,
    listingText: 'Salvage rebuilt title, DPF delete, check engine light on, no service history.',
  });
  assert.equal(walkAway.scoreTier, 'walk-away');
  assert.ok(walkAway.riskPenaltyUsd > 0);
  assert.ok(walkAway.detectedRedFlags.length >= 4);
  assert.ok(walkAway.dealScore < 38);
});

test('3c. analyzeListingDealScore handles extreme inputs cleanly', () => {
  const vehicle = VEHICLE_PRESETS[0];
  for (const extreme of [0, -500, 1000000, null, undefined]) {
    const res = analyzeListingDealScore({
      vehicle,
      askingPriceUsd: extreme,
      odometerMiles: extreme,
      claimedCompletedServices: extreme === null ? null : ['timing-belt-done'],
      redFlags: extreme === undefined ? undefined : ['warning-light-on'],
      listingText: extreme === null ? null : '',
    });
    assertFiniteNonNegative(res.dealScore, 'dealScore');
    assert.ok(res.dealScore >= 0 && res.dealScore <= 100);
    assertFiniteNonNegative(res.fairMarketUsd, 'fairMarketUsd');
    assertFiniteNonNegative(res.adjustedTargetOfferUsd, 'adjustedTargetOfferUsd');
    assertFiniteNonNegative(res.walkAwayCeilingUsd, 'walkAwayCeilingUsd');
    assertFiniteNonNegative(res.verifiedCreditUsd, 'verifiedCreditUsd');
    assertFiniteNonNegative(res.riskPenaltyUsd, 'riskPenaltyUsd');
    assert.ok(['strong-buy', 'fair-deal', 'caution', 'walk-away'].includes(res.scoreTier));
  }
});

// ============================================================================
// 4. OFFLINE ISO-3779 VIN DECODER & NHTSA ENRICHMENT
// ============================================================================

test('4a. WMI_MANUFACTURER_MAP has 80+ WMIs spanning all 35 catalog brands and VIN_YEAR_CODES spans 1980..2029', () => {
  const wmiCount = Object.keys(WMI_MANUFACTURER_MAP).length;
  assert.ok(wmiCount >= 80, `Expected >= 80 WMIs, got ${wmiCount}`);

  const wmiBrandsNorm = new Set(
    Object.values(WMI_MANUFACTURER_MAP).map((v) =>
      v.brand.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    )
  );
  for (const b of BRAND_DIRECTORY) {
    const norm = b.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    assert.ok(wmiBrandsNorm.has(norm), `Missing WMI mapping for brand: ${b.name}`);
  }

  const allYears = new Set(Object.values(VIN_YEAR_CODES).flat());
  for (let yr = 1980; yr <= 2029; yr += 1) {
    assert.ok(allYears.has(yr), `Missing year ${yr} in VIN_YEAR_CODES`);
  }
});

test('4b. decodeVinOfflineAndMatch validates 17-char format, rejects I/O/Q, checks mod-11 check digit, and matches presets', () => {
  // Known valid US Honda Accord VIN (check digit '3' at pos 9, year '3' = 2003)
  const honda = decodeVinOfflineAndMatch('1HGCM82633A004352');
  assert.equal(honda.isValid, true);
  assert.equal(honda.isValidFormat, true);
  assert.equal(honda.isCheckDigitValid, true);
  assert.equal(honda.brand, 'Honda');
  assert.equal(honda.modelYear, 2003);
  assert.equal(honda.plantRegion, 'North America');
  assert.ok(honda.matchedPresets.length >= 1);
  assert.equal(honda.bestPreset.brand, 'Honda');

  // Known valid Tesla Model 3 VIN: 5YJ3E1EA1LF000001 -> check digit check
  const vwEu = decodeVinOfflineAndMatch('WVWZZZAUZLW123456');
  assert.equal(vwEu.isValidFormat, true);
  assert.equal(vwEu.brand, 'Volkswagen');
  assert.equal(vwEu.plantRegion, 'Europe');
  assert.equal(vwEu.modelYear, 2020);
  assert.ok(vwEu.matchedPresets.some((p) => p.brand === 'Volkswagen'));

  // Reject I, O, Q
  for (const badChar of ['I', 'O', 'Q']) {
    const invalid = decodeVinOfflineAndMatch(`1HGCM8263${badChar}A004352`);
    assert.equal(invalid.isValid, false);
    assert.equal(invalid.isValidFormat, false);
    assert.equal(invalid.isCheckDigitValid, false);
    assert.ok(invalid.validationErrors.length >= 1);
  }

  // Tampered check digit fails ISO-3779 check
  const badCheck = decodeVinOfflineAndMatch('1HGCM82693A004352');
  assert.equal(badCheck.isValidFormat, true);
  assert.equal(badCheck.isCheckDigitValid, false);

  // Short / null inputs
  assert.equal(decodeVinOfflineAndMatch(null).isValid, false);
  assert.equal(decodeVinOfflineAndMatch('SHORTVIN').isValid, false);
});

test('4c. fetchNhtsaVinAndRecalls enriches online and gracefully falls back offline without throwing', async () => {
  const mockSuccessFetch = async (url) => {
    if (url.includes('vpic.nhtsa.dot.gov')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          Results: [
            {
              Make: 'HONDA',
              Model: 'Civic',
              ModelYear: '2021',
              BodyClass: 'Sedan/Saloon',
              FuelTypePrimary: 'Gasoline',
              DisplacementL: '1.5',
              PlantCountry: 'UNITED STATES (USA)',
            },
          ],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          {
            NHTSACampaignNumber: '23V123000',
            Component: 'STEERING',
            Summary: 'EPS gearbox worm wheel grease check.',
          },
        ],
      }),
    };
  };

  const onlineRes = await fetchNhtsaVinAndRecalls('1HGCM82633A004352', {
    fetchImpl: mockSuccessFetch,
    timeoutMs: 4500,
  });
  assert.equal(onlineRes.onlineFetched, true);
  assert.equal(onlineRes.isOnlineFallback, false);
  assert.equal(onlineRes.nhtsaData.model, 'Civic');
  assert.equal(onlineRes.recalls.length, 1);

  // Offline / network error fallback
  const offlineRes = await fetchNhtsaVinAndRecalls('1HGCM82633A004352', {
    fetchImpl: async () => {
      throw new Error('ENOTFOUND vpic.nhtsa.dot.gov');
    },
    timeoutMs: 4500,
  });
  assert.equal(offlineRes.onlineFetched, false);
  assert.equal(offlineRes.isOnlineFallback, true);
  assert.equal(offlineRes.brand, 'Honda');
  assert.deepEqual(offlineRes.recalls, []);
  assert.ok(offlineRes.bestPreset);

  // Timeout abort fallback
  const timeoutRes = await fetchNhtsaVinAndRecalls('1HGCM82633A004352', {
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      }),
    timeoutMs: 250,
  });
  assert.equal(timeoutRes.onlineFetched, false);
  assert.equal(timeoutRes.isOnlineFallback, true);
});

// ============================================================================
// 5. SERVICE SINKING FUND FORECASTER
// ============================================================================

test('5a. forecastServiceSinkingFund computes upcoming 30k milestones, excludes completed ones, and sums logs', () => {
  const vwGolf = getPresetById('vw-golf-20-tdi');
  const forecast = forecastServiceSinkingFund({
    vehicle: vwGolf,
    currentOdometerMiles: 45000,
    annualDistanceMiles: 12000,
    serviceLogs: [
      { id: 'log-1', costUsd: 185 },
      { id: 'log-2', costUsd: 420 },
    ],
    completedMilestones: {
      '15k-oil': true,
      '30k-brake-fluid': true,
    },
  });

  // Between 45,000 and 75,000 miles -> 60,000 mi milestone
  assert.equal(forecast.upcomingMilestones.length, 1);
  assert.equal(forecast.upcomingMilestones[0].miles, 60000);
  assert.equal(forecast.milesRemaining, 15000);
  assert.equal(forecast.monthsRemaining, 15);
  assert.equal(forecast.totalLoggedSpendUsd, 605);
  assert.ok(forecast.recommendedMonthlySinkingFundUsd > 0);

  // Marking 60,000 mi milestone completed eliminates it
  const completedForecast = forecastServiceSinkingFund({
    vehicle: vwGolf,
    currentOdometerMiles: 45000,
    annualDistanceMiles: 12000,
    completedMilestones: { 60000: true },
  });
  assert.equal(completedForecast.upcomingMilestones.length, 0);
  assert.equal(completedForecast.recommendedMonthlySinkingFundUsd, 0);

  // EV vehicle uses EV milestones
  const tesla = getPresetById('tesla-model-3-lr');
  assert.equal(tesla.isEv, true);
  const evForecast = forecastServiceSinkingFund({
    vehicle: tesla,
    currentOdometerMiles: 50000,
    annualDistanceMiles: 15000,
  });
  assert.equal(evForecast.upcomingMilestones.length, 1);
  assert.ok(evForecast.upcomingMilestones[0].uncompletedItems.some((i) => i.id.includes('ev')));

  // Partial milestone completion proration reduces estimated cost
  const full60k = forecastServiceSinkingFund({
    vehicle: vwGolf,
    currentOdometerMiles: 45000,
    annualDistanceMiles: 12000,
  });
  const half60k = forecastServiceSinkingFund({
    vehicle: vwGolf,
    currentOdometerMiles: 45000,
    annualDistanceMiles: 12000,
    completedMilestones: { '60k-plugs': true, '60k-transmission': true },
  });
  assert.ok(half60k.totalUpcomingCostUsd < full60k.totalUpcomingCostUsd);
});

test('5b. forecastServiceSinkingFund handles high mileage (>150k) and extreme inputs without NaN/negative', () => {
  const vehicle = VEHICLE_PRESETS[0];
  const highMileage = forecastServiceSinkingFund({
    vehicle,
    currentOdometerMiles: 165000,
    annualDistanceMiles: 15000,
  });
  assert.ok(highMileage.upcomingMilestones.length >= 1);
  assertFiniteNonNegative(highMileage.recommendedMonthlySinkingFundUsd, 'highMileage sinking fund');

  for (const extreme of [0, -500, 1000000, null, undefined]) {
    const res = forecastServiceSinkingFund({
      vehicle,
      currentOdometerMiles: extreme,
      annualDistanceMiles: extreme,
      serviceLogs: extreme === null ? null : [{ costUsd: extreme }],
      completedMilestones: extreme === null ? null : {},
    });
    assertFiniteNonNegative(res.milesRemaining, 'milesRemaining');
    assertFiniteNonNegative(res.monthsRemaining, 'monthsRemaining');
    assertFiniteNonNegative(res.totalLoggedSpendUsd, 'totalLoggedSpendUsd');
    assertFiniteNonNegative(res.recommendedMonthlySinkingFundUsd, 'recommendedMonthlySinkingFundUsd');
  }
});
