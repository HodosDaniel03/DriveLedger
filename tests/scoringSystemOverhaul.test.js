/**
 * DriveLedger — Scoring & Maintenance Reserve Overhaul Regression & Engineering Test Suite
 *
 * Covers:
 * 1. User screenshot regression (`vw-golf-20-tdi` @ 42,000 mi, mixed 45% urban, preventative, independent)
 * 2. Real-world engineering ranking across 6 benchmark powertrains at identical 45,000 miles
 * 3. Planetary e-CVT hybrid drivetrain scaling & EV periodic consumable cyclic wear handling
 * 4. Verified servicing (`isRecentlyServiced: true`) & mileage-proportional OEM schedule mode penalties
 * 5. Continuous 4-Pillar TCO `calculateOwnershipValueScore` & `getOwnershipValueVerdict` across all 179 presets
 * 6. Legacy `calculateMaintenanceReserve` backward compatibility when `scheduleMode` is omitted
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAINTENANCE_COMPONENTS,
  evaluateComponentHealth,
  filterComponentsForPowertrain,
  resolvePowertrainType,
  calculateMaintenanceReserve,
  calculateOemScoreDeduction,
  getReliabilityVerdict,
  calculateReliabilityScore,
  getOwnershipValueVerdict,
  calculateOwnershipValueScore,
  calculateTcoProjection,
} from '../src/data/maintenanceData.js';
import { VEHICLE_PRESETS, getPresetById } from '../src/data/vehiclePresets.js';
import { getKnownIssuesForEngine } from '../src/data/vehicles/index.js';

// ============================================================================
// TEST HELPERS (mirrors MaintenanceRiskMatrix & TcoCalculator pipelines)
// ============================================================================

function evaluateVehicleProfile(
  presetIdOrVehicle,
  {
    physicalOdometerMiles,
    urbanTripSharePct = 45,
    scheduleMode = 'preventative',
    workshopTier = 'independent',
    servicedIds = new Set(),
  } = {}
) {
  const vehicle =
    typeof presetIdOrVehicle === 'string'
      ? VEHICLE_PRESETS.find((p) => p.id === presetIdOrVehicle) || getPresetById(presetIdOrVehicle)
      : presetIdOrVehicle;
  assert.ok(vehicle, `Preset must exist: ${String(presetIdOrVehicle)}`);

  const odo =
    physicalOdometerMiles !== undefined
      ? physicalOdometerMiles
      : Number(vehicle.defaultOdometerMiles) || 45000;
  const pType = resolvePowertrainType(vehicle);
  const relevant = filterComponentsForPowertrain(MAINTENANCE_COMPONENTS, vehicle);
  const oilIntervalId = scheduleMode === 'oem' ? 'extended' : 'standard';

  const evaluatedComponents = relevant
    .map((comp) => {
      const health = evaluateComponentHealth({
        component: comp,
        physicalOdometerMiles: odo,
        urbanTripSharePct,
        oilIntervalId,
        serviceHistoryId: 'verified',
        transmissionId: vehicle.transmission || 'torque-converter',
        powertrainType: pType,
        vehicle,
      });
      if (!health) return null;
      return {
        ...comp,
        health,
        isRecentlyServiced: servicedIds.has(comp.id),
      };
    })
    .filter(Boolean);

  const knownIssues = getKnownIssuesForEngine(vehicle.id);
  const annualDistanceMiles = Math.max(500, Number(vehicle.annualDistanceMiles) || 12000);

  const reliabilityScore = calculateReliabilityScore({
    evaluatedComponents,
    vehicle,
    physicalOdometerMiles: odo,
    scheduleMode,
    knownIssues,
  });

  const reserveUsd = calculateMaintenanceReserve({
    evaluatedComponents,
    workshopTier,
    annualDistanceMiles,
    vehicle,
    scheduleMode,
  });

  const criticalCount = evaluatedComponents.filter((c) => c.health.status === 'CRITICAL').length;
  const warningCount = evaluatedComponents.filter((c) => c.health.status === 'WARNING').length;
  const optimalCount = evaluatedComponents.filter((c) => c.health.status === 'OPTIMAL').length;

  return {
    vehicle,
    odo,
    evaluatedComponents,
    knownIssues,
    reliabilityScore,
    verdict: getReliabilityVerdict(reliabilityScore),
    reserveUsd,
    criticalCount,
    warningCount,
    optimalCount,
  };
}

function evaluateVehicleTcoAndValue(
  presetIdOrVehicle,
  {
    purchasePriceUsd,
    odometerMiles,
    annualDistanceMiles,
    horizonYears = 5,
    financeType = 'loan',
    downPaymentPct = 20,
    aprPct,
    loanTermMonths = 60,
    residualCurve10Yr,
  } = {}
) {
  const vehicle =
    typeof presetIdOrVehicle === 'string'
      ? VEHICLE_PRESETS.find((p) => p.id === presetIdOrVehicle) || getPresetById(presetIdOrVehicle)
      : presetIdOrVehicle;
  assert.ok(vehicle, `Preset must exist: ${String(presetIdOrVehicle)}`);

  const price = purchasePriceUsd ?? vehicle.purchasePriceUsd;
  const odo = odometerMiles ?? vehicle.defaultOdometerMiles;
  const annualMi = annualDistanceMiles ?? vehicle.annualDistanceMiles;
  const apr = aprPct ?? (vehicle.isEv ? 5.2 : 6.4);

  const tco = calculateTcoProjection({
    purchasePriceUsd: price,
    odometerMiles: odo,
    annualDistanceMiles: annualMi,
    mpgUs: vehicle.mpgUs,
    isEv: vehicle.isEv,
    powertrainType: vehicle.powertrainType || vehicle.powertrain,
    vehicle,
    fuelPriceUsdGal: vehicle.defaultFuelPriceUsdGal,
    annualInsuranceUsd: vehicle.annualInsuranceUsd,
    baseAnnualMaintenanceUsd: vehicle.baseAnnualMaintenanceUsd,
    maintenanceWearFactor: vehicle.maintenanceWearFactor,
    financeType,
    downPaymentPct,
    aprPct: apr,
    loanTermMonths,
    horizonYears,
    residualCurve10Yr: residualCurve10Yr ?? vehicle.residualCurve10Yr,
  });

  const score = calculateOwnershipValueScore({
    tco,
    vehicle,
    purchasePriceUsd: price,
    odometerMiles: odo,
    annualDistanceMiles: annualMi,
    horizonYears,
  });

  const verdict = getOwnershipValueVerdict(score);

  return { vehicle, tco, score, verdict };
}

// ============================================================================
// 1. USER SCREENSHOT REGRESSION TEST (VW GOLF 2.0 TDI @ 42,000 MI)
// ============================================================================

test('1.1 Screenshot regression: vw-golf-20-tdi at 42,000 mi has zero false CRITICAL items and >= 1 WARNING', () => {
  const result = evaluateVehicleProfile('vw-golf-20-tdi', {
    physicalOdometerMiles: 42000,
    urbanTripSharePct: 45,
    scheduleMode: 'preventative',
    workshopTier: 'independent',
  });

  assert.equal(
    result.criticalCount,
    0,
    `VW Golf 2.0 TDI at 42k mi must have 0 false CRITICAL components, got ${result.criticalCount}`
  );
  assert.ok(
    result.warningCount >= 1,
    `VW Golf 2.0 TDI at 42k mi should flag approaching service windows (warningCount >= 1), got ${result.warningCount}`
  );
});

test('1.2 Screenshot regression: vw-golf-20-tdi at 42,000 mi scores 70..80 reliability and realistic $900..$1,850 reserve', () => {
  const result = evaluateVehicleProfile('vw-golf-20-tdi', {
    physicalOdometerMiles: 42000,
    urbanTripSharePct: 45,
    scheduleMode: 'preventative',
    workshopTier: 'independent',
  });

  assert.ok(
    result.reliabilityScore >= 70 && result.reliabilityScore <= 80,
    `Expected reliabilityScore in [70, 80] (was broken at 39/100), got ${result.reliabilityScore}`
  );
  assert.ok(
    result.reserveUsd >= 900 && result.reserveUsd <= 1850,
    `Expected 12-month preventative reserve in [$900, $1,850] USD (~£710-£1,460 GBP, was broken at $4,539), got $${result.reserveUsd}`
  );
});

// ============================================================================
// 2. REAL-WORLD ENGINEERING RANKING AT IDENTICAL 45,000 MILES
// ============================================================================

test('2.1 Real-world engineering durability ranking at identical 45,000 miles (preventative, 45% urban)', () => {
  const opts = {
    physicalOdometerMiles: 45000,
    urbanTripSharePct: 45,
    scheduleMode: 'preventative',
    workshopTier: 'independent',
  };

  const corolla = evaluateVehicleProfile('toyota-corolla-18-hybrid', opts);
  const model3 = evaluateVehicleProfile('tesla-model-3-lr', opts);
  const golfTdi = evaluateVehicleProfile('vw-golf-20-tdi', opts);
  const bmw320d = evaluateVehicleProfile('bmw-320d-b47', opts);
  const puretech = evaluateVehicleProfile('citroen-c3-12-puretech-norm', opts);
  const skyactivD = evaluateVehicleProfile('mazda-cx5-22-skyactiv-d', opts);

  // Tier 1: Ultra-reliable e-CVT hybrid & EV
  assert.ok(
    corolla.reliabilityScore >= 82,
    `toyota-corolla-18-hybrid expected >= 82, got ${corolla.reliabilityScore}`
  );
  assert.ok(
    model3.reliabilityScore >= 78,
    `tesla-model-3-lr expected >= 78, got ${model3.reliabilityScore}`
  );

  // Tier 2: Mainstream EU turbo diesels (65..78)
  assert.ok(
    golfTdi.reliabilityScore >= 65 && golfTdi.reliabilityScore <= 78,
    `vw-golf-20-tdi expected in [65, 78], got ${golfTdi.reliabilityScore}`
  );
  assert.ok(
    bmw320d.reliabilityScore >= 65 && bmw320d.reliabilityScore <= 78,
    `bmw-320d-b47 expected in [65, 78], got ${bmw320d.reliabilityScore}`
  );

  // Tier 3: Known high-risk wet-belt / oil-dilution engines (<= 52)
  assert.ok(
    puretech.reliabilityScore <= 52,
    `citroen-c3-12-puretech-norm expected <= 52, got ${puretech.reliabilityScore}`
  );
  assert.ok(
    skyactivD.reliabilityScore <= 52,
    `mazda-cx5-22-skyactiv-d expected <= 52, got ${skyactivD.reliabilityScore}`
  );

  // Strict tier ordering: Tier 1 > Tier 2 > Tier 3
  const minTier1 = Math.min(corolla.reliabilityScore, model3.reliabilityScore);
  const maxTier2 = Math.max(golfTdi.reliabilityScore, bmw320d.reliabilityScore);
  const minTier2 = Math.min(golfTdi.reliabilityScore, bmw320d.reliabilityScore);
  const maxTier3 = Math.max(puretech.reliabilityScore, skyactivD.reliabilityScore);

  assert.ok(
    minTier1 > maxTier2,
    `Tier 1 (${corolla.reliabilityScore}, ${model3.reliabilityScore}) must strictly outscore Tier 2 (${golfTdi.reliabilityScore}, ${bmw320d.reliabilityScore})`
  );
  assert.ok(
    minTier2 > maxTier3,
    `Tier 2 (${golfTdi.reliabilityScore}, ${bmw320d.reliabilityScore}) must strictly outscore Tier 3 (${puretech.reliabilityScore}, ${skyactivD.reliabilityScore})`
  );

  // Verdict tier alignment & exact getReliabilityVerdict boundary mapping
  assert.equal(corolla.verdict.tier, 'low');
  assert.equal(corolla.verdict.badgeLabel, 'Reliable');
  assert.equal(model3.verdict.tier, 'low');
  assert.equal(getReliabilityVerdict(72).tier, 'low');
  assert.equal(getReliabilityVerdict(71).tier, 'moderate');
  assert.equal(getReliabilityVerdict(48).tier, 'moderate');
  assert.equal(getReliabilityVerdict(47).tier, 'critical');
});

test('2.2 All 179 VEHICLE_PRESETS produce finite integer reliability scores within [18, 96] with zero NaNs', () => {
  for (const preset of VEHICLE_PRESETS) {
    const res = evaluateVehicleProfile(preset);
    assert.equal(Number.isInteger(res.reliabilityScore), true, `Non-integer reliabilityScore for ${preset.id}`);
    assert.ok(
      res.reliabilityScore >= 18 && res.reliabilityScore <= 96,
      `Out-of-range reliabilityScore for ${preset.id}: ${res.reliabilityScore}`
    );
    assert.equal(Number.isInteger(res.reserveUsd) && res.reserveUsd >= 0, true, `Invalid reserveUsd for ${preset.id}`);
  }
});

// ============================================================================
// 3. PLANETARY E-CVT HYBRID & EV PERIODIC CONSUMABLE HANDLING
// ============================================================================

test('3.1 Planetary e-CVT hybrid flags isPlanetaryEcvtHybrid and scales drivetrain costs far below dual-clutch equivalents', () => {
  const corolla = VEHICLE_PRESETS.find((p) => p.id === 'toyota-corolla-18-hybrid');
  const golfTsi = VEHICLE_PRESETS.find((p) => p.id === 'vw-golf-15-tsi');
  const drivetrainComp = MAINTENANCE_COMPONENTS.find((c) => c.id === 'drivetrain-dmf-dsg');

  assert.ok(corolla && golfTsi && drivetrainComp);

  const corollaDrivetrain = evaluateComponentHealth({
    component: drivetrainComp,
    physicalOdometerMiles: 45000,
    urbanTripSharePct: 45,
    oilIntervalId: 'standard',
    serviceHistoryId: 'verified',
    transmissionId: corolla.transmission,
    vehicle: corolla,
  });

  const dsgDrivetrain = evaluateComponentHealth({
    component: drivetrainComp,
    physicalOdometerMiles: 45000,
    urbanTripSharePct: 45,
    oilIntervalId: 'standard',
    serviceHistoryId: 'verified',
    transmissionId: golfTsi.transmission,
    vehicle: golfTsi,
  });

  assert.equal(
    corollaDrivetrain.isPlanetaryEcvtHybrid,
    true,
    'Toyota Corolla 1.8 Hybrid must set isPlanetaryEcvtHybrid === true'
  );
  assert.equal(
    dsgDrivetrain.isPlanetaryEcvtHybrid,
    false,
    'VW Golf 1.5 TSI DSG must set isPlanetaryEcvtHybrid === false'
  );

  // Scaled independent & dealership repair and preventative costs must be strictly lower on planetary e-CVT
  assert.ok(
    corollaDrivetrain.scaledCostsUsd.independent[1] < dsgDrivetrain.scaledCostsUsd.independent[1] * 0.5,
    `Planetary e-CVT drivetrain independent cost (${corollaDrivetrain.scaledCostsUsd.independent[1]}) must be < 50% of DSG (${dsgDrivetrain.scaledCostsUsd.independent[1]})`
  );
  assert.ok(
    corollaDrivetrain.scaledPreventativeCostsUsd.independent[1] <
      dsgDrivetrain.scaledPreventativeCostsUsd.independent[1] * 0.5,
    `Planetary e-CVT preventative cost (${corollaDrivetrain.scaledPreventativeCostsUsd.independent[1]}) must be < 50% of DSG (${dsgDrivetrain.scaledPreventativeCostsUsd.independent[1]})`
  );
  assert.ok(
    corollaDrivetrain.effectiveWearMiles < dsgDrivetrain.effectiveWearMiles,
    'Planetary e-CVT must accumulate fewer effective drivetrain wear miles than dual-clutch DSG in urban traffic'
  );
});

test('3.2 Tesla Model 3 LR evaluates 7 EV components with cyclic consumable wear and avoids 18/100 floor crush', () => {
  const model3Eval = evaluateVehicleProfile('tesla-model-3-lr', {
    physicalOdometerMiles: 45000,
    urbanTripSharePct: 45,
    scheduleMode: 'preventative',
  });

  assert.equal(
    model3Eval.evaluatedComponents.length,
    7,
    `Tesla Model 3 LR must evaluate all 7 EV components, got ${model3Eval.evaluatedComponents.length}`
  );

  const tires = model3Eval.evaluatedComponents.find((c) => c.id === 'ev-torque-tires');
  const brakes = model3Eval.evaluatedComponents.find((c) => c.id === 'ev-regen-brake-corrosion');
  assert.ok(tires && tires.isPeriodicConsumable === true);
  assert.ok(brakes && brakes.isPeriodicConsumable === true);

  // At 45,000 mi (~60k+ effective miles), tires & brakes have passed their 18k/25k service cycles,
  // so cyclicWearPct cycles cleanly below 82% rather than pinning the whole vehicle to 18/100.
  assert.ok(tires.health.cyclicWearPct <= 82, `Tires cyclicWearPct must be <= 82, got ${tires.health.cyclicWearPct}`);
  assert.ok(brakes.health.cyclicWearPct <= 82, `Brakes cyclicWearPct must be <= 82, got ${brakes.health.cyclicWearPct}`);
  assert.ok(
    model3Eval.reliabilityScore >= 78,
    `Tesla Model 3 LR at 45k mi must not be crushed toward 18/100 floor; expected >= 78, got ${model3Eval.reliabilityScore}`
  );
});

// ============================================================================
// 4. VERIFIED SERVICING (isRecentlyServiced: true) & OEM SCHEDULE MODE
// ============================================================================

test('4.1 Marking WARNING or CRITICAL components isRecentlyServiced strictly increases reliabilityScore and decreases reserve', () => {
  for (const scheduleMode of ['preventative', 'oem']) {
    // At 68,000 miles VW Golf 2.0 TDI has multiple WARNING / CRITICAL components
    const baseline = evaluateVehicleProfile('vw-golf-20-tdi', {
      physicalOdometerMiles: 68000,
      urbanTripSharePct: 55,
      scheduleMode,
      workshopTier: 'independent',
    });

    const actionableIds = new Set(
      baseline.evaluatedComponents
        .filter((c) => c.health.status === 'WARNING' || c.health.status === 'CRITICAL')
        .map((c) => c.id)
    );
    assert.ok(
      actionableIds.size >= 1,
      `Expected >= 1 WARNING/CRITICAL component at 68k mi (${scheduleMode}), got ${actionableIds.size}`
    );

    const serviced = evaluateVehicleProfile('vw-golf-20-tdi', {
      physicalOdometerMiles: 68000,
      urbanTripSharePct: 55,
      scheduleMode,
      workshopTier: 'independent',
      servicedIds: actionableIds,
    });

    assert.ok(
      serviced.reliabilityScore > baseline.reliabilityScore,
      `[${scheduleMode}] Verified servicing must strictly increase reliabilityScore (${serviced.reliabilityScore} vs ${baseline.reliabilityScore})`
    );
    assert.ok(
      serviced.reserveUsd < baseline.reserveUsd,
      `[${scheduleMode}] Verified servicing must strictly decrease maintenance reserve ($${serviced.reserveUsd} vs $${baseline.reserveUsd})`
    );
  }
});

test('4.2 calculateOemScoreDeduction scales monotonically with mileage (<= 8 pts at 10k mi, >= 20 pts at 100k mi)', () => {
  assert.equal(
    calculateOemScoreDeduction(50000, 'preventative'),
    0,
    'Preventative schedule must incur 0 OEM score deduction'
  );

  const mileages = [0, 10000, 25000, 45000, 65000, 85000, 100000, 130000];
  const deductions = mileages.map((m) => calculateOemScoreDeduction(m, 'oem'));

  for (let i = 1; i < deductions.length; i++) {
    assert.ok(
      deductions[i] >= deductions[i - 1],
      `OEM deduction must be monotonically non-decreasing: ${mileages[i]} mi (${deductions[i]}) >= ${mileages[i - 1]} mi (${deductions[i - 1]})`
    );
  }

  const ded10k = calculateOemScoreDeduction(10000, 'oem');
  const ded100k = calculateOemScoreDeduction(100000, 'oem');

  assert.ok(ded10k <= 8, `OEM deduction at 10,000 mi must be mild (<= 8 pts), got ${ded10k}`);
  assert.ok(ded100k >= 20, `OEM deduction at 100,000 mi must be >= 20 pts, got ${ded100k}`);
  assert.ok(ded100k > ded10k, '100k mi OEM deduction must strictly exceed 10k mi deduction');
});

test('4.3 Switching scheduleMode from preventative to oem strictly lowers reliabilityScore and increases reserve', () => {
  for (const presetId of ['vw-golf-20-tdi', 'bmw-320d-b47', 'tesla-model-3-lr']) {
    const prev = evaluateVehicleProfile(presetId, {
      physicalOdometerMiles: 50000,
      urbanTripSharePct: 45,
      scheduleMode: 'preventative',
      workshopTier: 'independent',
    });
    const oem = evaluateVehicleProfile(presetId, {
      physicalOdometerMiles: 50000,
      urbanTripSharePct: 45,
      scheduleMode: 'oem',
      workshopTier: 'independent',
    });

    assert.ok(
      oem.reliabilityScore < prev.reliabilityScore,
      `[${presetId}] OEM schedule score (${oem.reliabilityScore}) must be strictly lower than preventative (${prev.reliabilityScore})`
    );
    assert.ok(
      oem.reserveUsd > prev.reserveUsd,
      `[${presetId}] OEM schedule reserve ($${oem.reserveUsd}) must strictly exceed preventative ($${prev.reserveUsd})`
    );
  }
});

// ============================================================================
// 5. CONTINUOUS 4-PILLAR TCO OWNERSHIP VALUE SCORE & VERDICT TIERS
// ============================================================================

test('5.1 Across all 179 VEHICLE_PRESETS, calculateOwnershipValueScore produces >= 35 distinct integer scores with zero NaN/out-of-range', () => {
  assert.ok(
    VEHICLE_PRESETS.length >= 179,
    `Expected at least 179 VEHICLE_PRESETS, found ${VEHICLE_PRESETS.length}`
  );

  const distinctScores = new Set();

  for (const preset of VEHICLE_PRESETS) {
    const { score, verdict, tco } = evaluateVehicleTcoAndValue(preset);

    assert.equal(typeof score, 'number', `Score for ${preset.id} must be a number`);
    assert.equal(Number.isNaN(score), false, `Score for ${preset.id} must not be NaN`);
    assert.equal(Number.isInteger(score), true, `Score for ${preset.id} must be an integer, got ${score}`);
    assert.ok(
      score >= 25 && score <= 96,
      `Score for ${preset.id} must be within [25, 96], got ${score}`
    );
    assert.ok(
      Number.isFinite(tco.finalRetentionPct),
      `tco.finalRetentionPct for ${preset.id} must be finite`
    );
    assert.ok(
      ['Great Long-Term Value', 'Average Ownership Cost', 'High Depreciation / Repair Risk'].includes(
        verdict.text
      ),
      `Unexpected verdict label for ${preset.id}: ${verdict.text}`
    );

    distinctScores.add(score);
  }

  assert.ok(
    distinctScores.size >= 35,
    `Expected >= 35 distinct integer Ownership Value Scores across ${VEHICLE_PRESETS.length} presets (replacing old 5-step function), got ${distinctScores.size}`
  );
});

test('5.2 Ownership Value Score reads tco.finalRetentionPct: higher retention strictly yields higher score, all else equal', () => {
  const baseVehicle = getPresetById('vw-golf-15-tsi');
  const baseTco = calculateTcoProjection({
    purchasePriceUsd: baseVehicle.purchasePriceUsd,
    odometerMiles: baseVehicle.defaultOdometerMiles,
    annualDistanceMiles: baseVehicle.annualDistanceMiles,
    mpgUs: baseVehicle.mpgUs,
    vehicle: baseVehicle,
    horizonYears: 5,
  });

  // Isolate Pillar 2 (tco.finalRetentionPct) while holding monthly TCO, CPM, maintenance, and interest identical
  const lowRetentionScore = calculateOwnershipValueScore({
    tco: { ...baseTco, finalRetentionPct: 26 },
    vehicle: baseVehicle,
    purchasePriceUsd: baseVehicle.purchasePriceUsd,
    odometerMiles: baseVehicle.defaultOdometerMiles,
    annualDistanceMiles: baseVehicle.annualDistanceMiles,
    horizonYears: 5,
    reliabilityScore: 76,
  });

  const midRetentionScore = calculateOwnershipValueScore({
    tco: { ...baseTco, finalRetentionPct: 42 },
    vehicle: baseVehicle,
    purchasePriceUsd: baseVehicle.purchasePriceUsd,
    odometerMiles: baseVehicle.defaultOdometerMiles,
    annualDistanceMiles: baseVehicle.annualDistanceMiles,
    horizonYears: 5,
    reliabilityScore: 76,
  });

  const highRetentionScore = calculateOwnershipValueScore({
    tco: { ...baseTco, finalRetentionPct: 58 },
    vehicle: baseVehicle,
    purchasePriceUsd: baseVehicle.purchasePriceUsd,
    odometerMiles: baseVehicle.defaultOdometerMiles,
    annualDistanceMiles: baseVehicle.annualDistanceMiles,
    horizonYears: 5,
    reliabilityScore: 76,
  });

  assert.ok(
    highRetentionScore > midRetentionScore && midRetentionScore > lowRetentionScore,
    `Higher tco.finalRetentionPct must strictly yield higher score: ${highRetentionScore} > ${midRetentionScore} > ${lowRetentionScore}`
  );

  // Full end-to-end check with higher vs lower residualCurve10Yr
  const strongCurveEval = evaluateVehicleTcoAndValue(baseVehicle, {
    residualCurve10Yr: [0.90, 0.82, 0.75, 0.68, 0.62, 0.56, 0.50, 0.45, 0.40, 0.36],
  });
  const steepDropCurveEval = evaluateVehicleTcoAndValue(baseVehicle, {
    residualCurve10Yr: [0.70, 0.55, 0.43, 0.34, 0.27, 0.21, 0.17, 0.14, 0.11, 0.09],
  });
  assert.ok(
    strongCurveEval.score > steepDropCurveEval.score,
    `Strong residual curve (${strongCurveEval.score}) must outscore steep depreciation curve (${steepDropCurveEval.score})`
  );
});

test('5.3 Ownership Value Score monotonically penalizes overpriced asking price, high APR %, and underwater negative equity', () => {
  const vehicle = getPresetById('ford-focus-ecoblue');

  // 1) Asking price sensitivity (against the same vehicle segment benchmark)
  const fairPrice = evaluateVehicleTcoAndValue(vehicle, { purchasePriceUsd: 22000 });
  const overPriced = evaluateVehicleTcoAndValue(vehicle, { purchasePriceUsd: 31000 });
  const severelyOverPriced = evaluateVehicleTcoAndValue(vehicle, { purchasePriceUsd: 42000 });

  assert.ok(
    fairPrice.score > overPriced.score && overPriced.score > severelyOverPriced.score,
    `Higher purchase price must monotonically reduce value score: ${fairPrice.score} > ${overPriced.score} > ${severelyOverPriced.score}`
  );

  // 2) APR % sensitivity (0% vs 7% vs 18% APR with low down payment)
  const lowApr = evaluateVehicleTcoAndValue(vehicle, { aprPct: 0.9, downPaymentPct: 10 });
  const midApr = evaluateVehicleTcoAndValue(vehicle, { aprPct: 7.9, downPaymentPct: 10 });
  const predatoryApr = evaluateVehicleTcoAndValue(vehicle, { aprPct: 18.9, downPaymentPct: 10 });

  assert.ok(
    lowApr.score >= midApr.score && lowApr.score > predatoryApr.score && midApr.score > predatoryApr.score,
    `Higher APR % must reduce value score: ${lowApr.score} (0.9%) -> ${midApr.score} (7.9%) -> ${predatoryApr.score} (18.9%)`
  );

  // 3) Underwater negative equity penalty (isolated Pillar 4 check + 0% down 84-mo loan check)
  const baseTco = fairPrice.tco;
  const healthyEquityScore = calculateOwnershipValueScore({
    tco: {
      ...baseTco,
      hasUnderwaterEquity: false,
      underwaterYears: [],
      maxUnderwaterEquityUsd: 0,
    },
    vehicle,
    purchasePriceUsd: vehicle.purchasePriceUsd,
    reliabilityScore: 70,
  });

  const underwaterEquityScore = calculateOwnershipValueScore({
    tco: {
      ...baseTco,
      hasUnderwaterEquity: true,
      underwaterYears: [1, 2, 3, 4],
      maxUnderwaterEquityUsd: 8500,
    },
    vehicle,
    purchasePriceUsd: vehicle.purchasePriceUsd,
    reliabilityScore: 70,
  });

  assert.ok(
    healthyEquityScore > underwaterEquityScore,
    `Underwater negative equity must strictly lower score: healthy (${healthyEquityScore}) > underwater (${underwaterEquityScore})`
  );

  const healthy25Down60Mo = evaluateVehicleTcoAndValue(vehicle, {
    downPaymentPct: 25,
    loanTermMonths: 48,
    aprPct: 4.5,
  });
  const underwater0Down84Mo = evaluateVehicleTcoAndValue(vehicle, {
    downPaymentPct: 0,
    loanTermMonths: 84,
    aprPct: 12.9,
  });
  assert.equal(underwater0Down84Mo.tco.hasUnderwaterEquity, true);
  assert.ok(
    healthy25Down60Mo.score > underwater0Down84Mo.score,
    `Healthy equity loan (${healthy25Down60Mo.score}) must strictly outscore 0%-down 84-mo underwater loan (${underwater0Down84Mo.score})`
  );
});

test('5.4 Benchmark presets match expected Ownership Value verdict tiers', () => {
  const corolla = evaluateVehicleTcoAndValue('toyota-corolla-18-hybrid');
  const focus = evaluateVehicleTcoAndValue('ford-focus-ecoblue');
  const bmw330i = evaluateVehicleTcoAndValue('bmw-330i-g20');
  const mazdaDiesel = evaluateVehicleTcoAndValue('mazda-cx5-22-skyactiv-d');

  assert.ok(
    corolla.score >= 75,
    `toyota-corolla-18-hybrid expected >= 75, got ${corolla.score}`
  );
  assert.equal(corolla.verdict.text, 'Great Long-Term Value');

  assert.ok(
    focus.score >= 60 && focus.score <= 74,
    `ford-focus-ecoblue expected in [60, 74], got ${focus.score}`
  );
  assert.equal(focus.verdict.text, 'Average Ownership Cost');

  assert.ok(
    bmw330i.score >= 60 && bmw330i.score <= 74,
    `bmw-330i-g20 expected in [60, 74], got ${bmw330i.score}`
  );
  assert.equal(bmw330i.verdict.text, 'Average Ownership Cost');

  assert.ok(
    mazdaDiesel.score < 60,
    `mazda-cx5-22-skyactiv-d expected < 60, got ${mazdaDiesel.score}`
  );
  assert.equal(mazdaDiesel.verdict.text, 'High Depreciation / Repair Risk');
});

// ============================================================================
// 6. LEGACY UNIT-TEST BACKWARD COMPATIBILITY (NO scheduleMode)
// ============================================================================

test('6.1 Calling calculateMaintenanceReserve WITHOUT scheduleMode preserves exact legacy weights (0.75, 0.35, 0.22, 0.10, 1.25x cap)', () => {
  // Avg independent overhaul cost = $1,000; preventativeCostsUsd included to prove it is ignored when scheduleMode is omitted
  const makeSyntheticComp = ({ status, effectiveWearMiles = 10000, combinedMultiplier = 1.0, serviceIntervalMiles = 60000 }) => ({
    id: 'synthetic-test-comp',
    serviceIntervalMiles,
    costsUsd: {
      independent: [800, 1200], // avg = 1000
      dealership: [1600, 2400], // avg = 2000
    },
    preventativeCostsUsd: {
      independent: [200, 400], // avg = 300 (must NOT be used when scheduleMode is omitted)
      dealership: [400, 600],
    },
    health: {
      status,
      effectiveWearMiles,
      combinedMultiplier,
    },
  });

  // 1. CRITICAL -> 0.75 * 1000 = 750
  assert.equal(
    calculateMaintenanceReserve({
      evaluatedComponents: [makeSyntheticComp({ status: 'CRITICAL' })],
      workshopTier: 'independent',
      annualDistanceMiles: 12000,
    }),
    750,
    'Legacy CRITICAL weight must be exact 0.75x'
  );

  // 2. WARNING -> 0.35 * 1000 = 350
  assert.equal(
    calculateMaintenanceReserve({
      evaluatedComponents: [makeSyntheticComp({ status: 'WARNING' })],
      workshopTier: 'independent',
      annualDistanceMiles: 12000,
    }),
    350,
    'Legacy WARNING weight must be exact 0.35x'
  );

  // 3. OPTIMAL with projectedEffectiveWear >= interval * 0.72 (35,000 + 12,000 = 47,000 >= 43,200) -> 0.22 * 1000 = 220
  assert.equal(
    calculateMaintenanceReserve({
      evaluatedComponents: [
        makeSyntheticComp({
          status: 'OPTIMAL',
          effectiveWearMiles: 35000,
          combinedMultiplier: 1.0,
          serviceIntervalMiles: 60000,
        }),
      ],
      workshopTier: 'independent',
      annualDistanceMiles: 12000,
    }),
    220,
    'Legacy approaching-interval OPTIMAL weight must be exact 0.22x'
  );

  // 4. OPTIMAL well below 0.72 * interval (10,000 + 12,000 = 22,000 < 43,200) -> 0.10 * 1000 = 100
  assert.equal(
    calculateMaintenanceReserve({
      evaluatedComponents: [
        makeSyntheticComp({
          status: 'OPTIMAL',
          effectiveWearMiles: 10000,
          combinedMultiplier: 1.0,
          serviceIntervalMiles: 60000,
        }),
      ],
      workshopTier: 'independent',
      annualDistanceMiles: 12000,
    }),
    100,
    'Legacy low-wear OPTIMAL weight must be exact 0.10x'
  );

  // 5. 1.25x single-component cap: CRITICAL at 2.5x annualMileageScale (30,000 mi/yr)
  // Uncapped = 1000 * 0.75 * 2.5 = 1875 -> capped at 1000 * 1.25 = 1250
  assert.equal(
    calculateMaintenanceReserve({
      evaluatedComponents: [makeSyntheticComp({ status: 'CRITICAL' })],
      workshopTier: 'independent',
      annualDistanceMiles: 36000,
    }),
    1250,
    'Legacy single-component reserve cap must be exact 1.25x overhaulAvgCost'
  );
});
