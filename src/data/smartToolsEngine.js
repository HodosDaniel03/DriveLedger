/**
 * DriveLedger | Smart Tools Calculation & Diagnostic Engines
 *
 * Pure JS engines (zero UI/React dependencies) powering:
 *  1. Workshop Repair Catalog & Fair Quote Evaluator
 *  2. Budget-First Vehicle Matcher (TCO + Reliability + Urban DPF Risk)
 *  3. Listing Deal Score & Seller Claim / Red-Flag Analyzer
 *  4. Offline ISO-3779 VIN Decoder + NHTSA vPIC/Recalls Online Enrichment
 *  5. 30,000-Mile Service Sinking Fund Forecaster
 */

import { LABOR_RATE_TIERS } from './obdCodes.js';
import {
  MAINTENANCE_COMPONENTS,
  calculateReliabilityScore,
  calculateTcoProjection,
  evaluateComponentHealth,
  filterComponentsForPowertrain,
  getMilestonesForPowertrain,
  resolvePowertrainType,
} from './maintenanceData.js';
import { evaluateMarketPriceDeal } from './fixOrSellEngine.js';
import { VEHICLE_PRESETS } from './vehiclePresets.js';

// ============================================================================
// NUMERIC SANITIZATION & CLAMPING HELPERS
// ============================================================================

function toFiniteNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clampFinite(value, min, max, fallback = min) {
  const num = toFiniteNumber(value, fallback);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function clampNonNegative(value, fallback = 0, max = 10_000_000) {
  return clampFinite(value, 0, max, fallback);
}

function normalizeTextToken(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

// ============================================================================
// 1. WORKSHOP REPAIR CATALOG & QUOTE EVALUATOR
// ============================================================================

export const WORKSHOP_REPAIR_CATALOG = Object.freeze([
  {
    id: 'timing-belt-waterpump',
    label: 'Timing Belt Kit & Water Pump Replacement',
    category: 'Valvetrain & Cooling',
    applicablePowertrains: ['ICE_PETROL', 'ICE_DIESEL', 'HEV', 'PHEV'],
    laborHoursRange: [4.5, 7.5],
    oePartsUsdRange: [260, 520],
    description:
      'Complete toothed timing belt (or wet belt), idler rollers, hydraulic tensioner, and OEM coolant water pump replacement with fresh coolant bleed.',
    mechanicQuestions: [
      'Does this quote include all idler pulleys, tensioner, and the water pump as a full OE kit rather than belt-only?',
      'Which brand of timing kit and coolant specification (OEM G12evo/G13 or equivalent) will be installed?',
      'Will you inspect the camshaft/crankshaft front oil seals for weeping while the timing cover is open?',
    ],
  },
  {
    id: 'timing-chain-kit',
    label: 'Timing Chain, Guides & Tensioner Kit',
    category: 'Valvetrain & Cooling',
    applicablePowertrains: ['ICE_PETROL', 'ICE_DIESEL', 'HEV', 'PHEV'],
    laborHoursRange: [6.5, 11.5],
    oePartsUsdRange: [420, 950],
    description:
      'Replacement of stretched primary/secondary timing chains, plastic guide rails, hydraulic tensioner, and upper cover gaskets.',
    mechanicQuestions: [
      'Have you verified camshaft phase adaptation angles via live OBD-II telemetry before quoting full chain replacement?',
      'Are updated OEM guide rails, sprockets, and oil-feed tensioner gaskets included in the parts total?',
      'Does the job include an engine oil and filter change immediately after reassembly to clear assembly debris?',
    ],
  },
  {
    id: 'dmf-clutch-kit',
    label: 'Dual-Mass Flywheel (DMF) & Clutch / Wet-Pack Kit',
    category: 'Drivetrain & Transmission',
    applicablePowertrains: ['ICE_PETROL', 'ICE_DIESEL', 'HEV', 'PHEV'],
    laborHoursRange: [5.5, 9.0],
    oePartsUsdRange: [580, 1150],
    description:
      'Transmission removal to replace worn dual-mass flywheel, pressure plate, clutch disc or dual-clutch pack, and concentric slave cylinder.',
    mechanicQuestions: [
      'Are you using a LuK or Sachs OE dual-mass flywheel rather than a solid-mass conversion kit?',
      'Does the labor include replacing the concentric slave cylinder (CSC) and rear main crankshaft seal while the gearbox is out?',
      'Will you measure axial flywheel play and perform clutch kiss-point adaptation after reinstallation?',
    ],
  },
  {
    id: 'dpf-cleaning-regen',
    label: 'Off-Car DPF Thermal/Pneumatic Cleaning & Forced Regen',
    category: 'Emissions & Aftertreatment',
    applicablePowertrains: ['ICE_DIESEL'],
    laborHoursRange: [2.0, 4.0],
    oePartsUsdRange: [120, 290],
    description:
      'Removal or on-car chemical/pneumatic flush of soot and oil-ash deposits, differential pressure sensor check, and ECU ash-mass reset.',
    mechanicQuestions: [
      'Have you checked differential pressure sensor (G450) hoses and thermostat operating temperature (>82C) before cleaning the DPF?',
      'Will you provide before-and-after backpressure (mbar) and oil-ash residue readings?',
      'Does the quote include resetting the ECU learned ash mass and performing a post-clean road regeneration?',
    ],
  },
  {
    id: 'dpf-replacement',
    label: 'Diesel Particulate Filter (DPF) Assembly Replacement',
    category: 'Emissions & Aftertreatment',
    applicablePowertrains: ['ICE_DIESEL'],
    laborHoursRange: [3.5, 6.5],
    oePartsUsdRange: [980, 2200],
    description:
      'Full replacement of a cracked or ash-locked silicon-carbide DPF canister along with exhaust temperature and differential pressure gaskets.',
    mechanicQuestions: [
      'Is the DPF substrate physically cracked (soot in tailpipe) or melted, or can an off-car thermal flush recover it for a fraction of the cost?',
      'Are new exhaust clamps, EGT sensor anti-seize, and differential pressure hoses included in the estimate?',
      'Have upstream boost leaks, EGR sticking, or leaking injectors been ruled out so the new DPF does not plug again?',
    ],
  },
  {
    id: 'turbocharger-assembly',
    label: 'Turbocharger Assembly & Oil Feed Line Replacement',
    category: 'Forced Induction',
    applicablePowertrains: ['ICE_PETROL', 'ICE_DIESEL', 'HEV', 'PHEV'],
    laborHoursRange: [4.5, 8.5],
    oePartsUsdRange: [750, 1750],
    description:
      'Replacement of failed VNT/wastegate turbocharger unit, braided oil feed/return lines, manifold gaskets, and intercooler flush.',
    mechanicQuestions: [
      'Does the quote include a mandatory new oil feed pipe, banjo bolts, and full oil/filter flush to protect the new turbo warranty?',
      'Is the replacement unit a brand-new BorgWarner/Garrett/IHI OE turbo or a factory-balanced remanufactured core?',
      'Will you inspect and pressure-test the charge pipes and intercooler for oil accumulation and boost leaks?',
    ],
  },
  {
    id: 'dsg-atf-service',
    label: 'DSG / Automatic Transmission Fluid & Filter Service',
    category: 'Drivetrain & Transmission',
    applicablePowertrains: ['ICE_PETROL', 'ICE_DIESEL', 'HEV', 'PHEV'],
    laborHoursRange: [1.5, 3.0],
    oePartsUsdRange: [180, 380],
    description:
      'Temperature-controlled drain and refill of wet dual-clutch or torque-converter ATF along with cartridge/pan filter and drain-plug seals.',
    mechanicQuestions: [
      'Are you replacing the internal/cartridge transmission filter and pan gasket, or only performing a partial drain?',
      'Will fluid level be set using live transmission oil temperature telemetry (35C-45C) per OEM procedure?',
      'Are you using genuine OEM or ZF/Pentosin/Motul spec-approved fluid matching the gearbox code?',
    ],
  },
  {
    id: 'brake-rotors-pads-axle',
    label: 'Brake Rotors, Pads & Caliper Slide Service (Per Axle)',
    category: 'Brakes & Chassis',
    applicablePowertrains: ['ICE_PETROL', 'ICE_DIESEL', 'HEV', 'PHEV', 'EV'],
    laborHoursRange: [1.5, 2.8],
    oePartsUsdRange: [190, 420],
    description:
      'Replacement of coated brake discs and low-dust ceramic/ECE-R90 pads on one axle, hub rust cleaning, and silicone caliper pin lubrication.',
    mechanicQuestions: [
      'Are the quoted rotors zinc/geomet-coated OE equivalents (ATE, Brembo, Textar, Zimmerman) to resist hub corrosion?',
      'Does the labor include wire-brushing wheel hub mating faces and lubricating caliper guide pins?',
      'Are new wear sensors and single-use caliper carrier stretch bolts included?',
    ],
  },
  {
    id: 'suspension-control-arms-shocks',
    label: 'Front Control Arms, Ball Joints & Shock Absorbers',
    category: 'Brakes & Chassis',
    applicablePowertrains: ['ICE_PETROL', 'ICE_DIESEL', 'HEV', 'PHEV', 'EV'],
    laborHoursRange: [3.0, 5.5],
    oePartsUsdRange: [340, 780],
    description:
      'Pair replacement of torn lower control arm hydro-bushings/ball joints and leaking dampers, including top strut mounts and bump stops.',
    mechanicQuestions: [
      'Will control arm rubber bushings be torqued strictly at curb-weight ride height rather than hanging on the lift?',
      'Does this estimate include a four-wheel alignment after suspension geometry components are disturbed?',
      'Are new strut top mounts, bearings, and dust boots included with the shock absorbers?',
    ],
  },
  {
    id: 'gdi-walnut-blast',
    label: 'GDI Intake Valve Walnut Shell Carbon Blast',
    category: 'Fuel & Induction',
    applicablePowertrains: ['ICE_PETROL', 'HEV', 'PHEV'],
    laborHoursRange: [3.0, 5.5],
    oePartsUsdRange: [90, 220],
    description:
      'Intake manifold removal and closed-loop walnut shell media blasting of baked oil-vapor carbon deposits on direct-injection intake valves.',
    mechanicQuestions: [
      'Are you using physical walnut shell media blasting with manifold removal rather than a spray-in chemical induction cleaner?',
      'Does the parts total include new OEM intake manifold gaskets and injector Teflon seals if disturbed?',
      'Can you share before-and-after borescope photos of each cylinder intake port?',
    ],
  },
  {
    id: 'injector-set-service',
    label: 'Fuel Injector Set Replacement & Coding',
    category: 'Fuel & Induction',
    applicablePowertrains: ['ICE_PETROL', 'ICE_DIESEL', 'HEV', 'PHEV'],
    laborHoursRange: [2.5, 5.0],
    oePartsUsdRange: [480, 1280],
    description:
      'Removal, seat re-cutting/cleaning, replacement of high-pressure piezo/solenoid injectors, copper fire-washers, and ECU IMA calibration coding.',
    mechanicQuestions: [
      'Have injector return-flow / balance rates been bench-tested to confirm all four injectors need replacement vs. a single unit?',
      'Will new copper crush washers, O-rings, and single-use high-pressure fuel lines be fitted?',
      'Does the quote include programming the new injector IMA calibration codes into the ECU?',
    ],
  },
  {
    id: 'ev-hv-coolant-valve',
    label: 'EV Thermal Coolant Valve / Octovalve & Dielectric Flush',
    category: 'EV Thermal & High-Voltage',
    applicablePowertrains: ['EV', 'PHEV'],
    laborHoursRange: [2.5, 4.8],
    oePartsUsdRange: [290, 680],
    description:
      'Replacement of multi-way heat-pump / battery chiller coolant diverter valve with vacuum purge refill and thermal loop actuator calibration.',
    mechanicQuestions: [
      'Will the cooling circuit be vacuum-filled and bled via OEM diagnostic routine to eliminate airlocks around the battery chiller?',
      'Are you using factory-specified low-conductivity dielectric coolant rather than standard silicate antifreeze?',
      'Have HV isolation resistance values and compressor oil contamination been checked alongside the valve?',
    ],
  },
]);

export function evaluateWorkshopQuote({
  vehicle = null,
  serviceId,
  quotedTotalUsd,
  quotedLaborUsd,
  quotedPartsUsd,
  workshopTier = 'independent',
} = {}) {
  const service =
    WORKSHOP_REPAIR_CATALOG.find((item) => item.id === serviceId) || WORKSHOP_REPAIR_CATALOG[0];
  const tier =
    LABOR_RATE_TIERS.find((t) => t.id === workshopTier) ||
    LABOR_RATE_TIERS.find((t) => t.id === 'independent') ||
    LABOR_RATE_TIERS[0];

  const rawWear = toFiniteNumber(vehicle?.maintenanceWearFactor, 1.0);
  const wearScale = rawWear > 0 ? clampFinite(rawWear, 0.5, 3.0, 1.0) : 1.0;

  const lMin = Math.round(service.laborHoursRange[0] * tier.rateUsdPerHr * wearScale);
  const lMax = Math.round(service.laborHoursRange[1] * tier.rateUsdPerHr * wearScale);
  const pMin = Math.round(service.oePartsUsdRange[0] * tier.partsMarkupFactor * wearScale);
  const pMax = Math.round(service.oePartsUsdRange[1] * tier.partsMarkupFactor * wearScale);

  const tMin = Math.max(0, lMin + pMin);
  const tMax = Math.max(tMin, lMax + pMax);
  const fairMidpointUsd = Math.max(1, Math.round((tMin + tMax) / 2));

  const hasExplicitTotal =
    quotedTotalUsd !== undefined &&
    quotedTotalUsd !== null &&
    quotedTotalUsd !== '' &&
    Number.isFinite(Number(quotedTotalUsd));

  const safeLaborQuoted = clampNonNegative(quotedLaborUsd, 0);
  const safePartsQuoted = clampNonNegative(quotedPartsUsd, 0);
  const safeQuote = hasExplicitTotal
    ? Math.round(clampNonNegative(quotedTotalUsd, 0))
    : Math.round(clampNonNegative(safeLaborQuoted + safePartsQuoted, 0));

  const deltaUsd = Math.round(safeQuote - fairMidpointUsd);
  const deltaPct = Math.round(((safeQuote - fairMidpointUsd) / fairMidpointUsd) * 100);
  const potentialSavingsUsd = Math.max(0, Math.round(safeQuote - fairMidpointUsd));

  let verdict = 'fair';
  let verdictLabel = 'Fair Market Quote';

  if (safeQuote <= tMin || deltaPct <= -15) {
    verdict = 'great-price';
    verdictLabel = 'Great Price (Below Fair Range)';
  } else if (safeQuote <= tMax || deltaPct <= 10) {
    verdict = 'fair';
    verdictLabel = 'Fair Market Quote';
  } else if (safeQuote <= Math.round(tMax * 1.25) || deltaPct <= 28) {
    verdict = 'slightly-high';
    verdictLabel = 'Slightly High — Negotiate Line Items';
  } else {
    verdict = 'overpriced';
    verdictLabel = 'Overpriced — Seek Second Specialist Quote';
  }

  return {
    service,
    workshopTier: tier.id,
    fairLaborRangeUsd: [lMin, lMax],
    fairPartsRangeUsd: [pMin, pMax],
    fairTotalRangeUsd: [tMin, tMax],
    fairMidpointUsd,
    quotedTotalUsd: safeQuote,
    deltaUsd,
    deltaPct,
    verdict,
    verdictLabel,
    potentialSavingsUsd,
    mechanicQuestions: [...service.mechanicQuestions],
  };
}

// ============================================================================
// 2. BUDGET-FIRST VEHICLE MATCHER
// ============================================================================

function matchesPowertrainPreference(pType, pref) {
  const normalized = normalizeTextToken(pref || 'all');
  if (!normalized || normalized === 'all') return true;
  if (normalized === 'ev' || normalized === 'electric' || normalized === 'bev') {
    return pType === 'EV';
  }
  if (normalized === 'hybrid') {
    return pType === 'HEV' || pType === 'PHEV';
  }
  if (normalized === 'hev') return pType === 'HEV';
  if (normalized === 'phev') return pType === 'PHEV';
  if (normalized === 'diesel' || normalized === 'ice_diesel') {
    return pType === 'ICE_DIESEL';
  }
  if (
    normalized === 'petrol' ||
    normalized === 'gasoline' ||
    normalized === 'ice_petrol' ||
    normalized === 'ice'
  ) {
    return pType === 'ICE_PETROL';
  }
  return true;
}

export function matchVehiclesToBudget({
  monthlyBudgetUsd = 550,
  annualDistanceMiles = 12000,
  urbanSharePct = 40,
  bodyType = 'all',
  powertrainPref = 'all',
  financeType = 'loan',
  maxPurchasePriceUsd = 80000,
  customVehicles = [],
} = {}) {
  const safeBudget = Math.round(clampFinite(monthlyBudgetUsd, 0, 50000, 550));
  const safeAnnualMiles = Math.round(clampFinite(annualDistanceMiles, 0, 100000, 12000));
  const safeUrbanPct = Math.round(clampFinite(urbanSharePct, 0, 100, 40));
  const safeMaxPrice = Math.round(clampFinite(maxPurchasePriceUsd, 0, 10_000_000, 80000));
  const normalizedBodyType = normalizeTextToken(bodyType || 'all') || 'all';
  const normalizedPowertrainPref = normalizeTextToken(powertrainPref || 'all') || 'all';
  const normalizedFinanceType = normalizeTextToken(financeType || 'loan') || 'loan';

  const safeCustom = Array.isArray(customVehicles)
    ? customVehicles.filter((v) => v && typeof v === 'object')
    : [];
  const combinedPool = [...VEHICLE_PRESETS, ...safeCustom];

  const filteredPool = combinedPool.filter((preset) => {
    const price = clampNonNegative(preset?.purchasePriceUsd, 0);
    if (price > safeMaxPrice) return false;
    if (normalizedBodyType !== 'all') {
      const presetBody = normalizeTextToken(preset?.bodyType);
      if (presetBody !== normalizedBodyType) return false;
    }
    const pType = resolvePowertrainType(preset);
    if (!matchesPowertrainPreference(pType, normalizedPowertrainPref)) {
      return false;
    }
    return true;
  });

  const evaluated = filteredPool.map((preset) => {
    const pType = resolvePowertrainType(preset);
    const isEv = pType === 'EV';
    const purchasePriceUsd = Math.round(clampFinite(preset.purchasePriceUsd, 500, 10_000_000, 25000));
    const defaultOdo = Math.round(clampFinite(preset.defaultOdometerMiles, 0, 500000, 40000));
    const mpgUs = clampFinite(preset.mpgUs, 5, 250, isEv ? 110 : 32);

    const tco = calculateTcoProjection({
      purchasePriceUsd,
      odometerMiles: defaultOdo,
      annualDistanceMiles: safeAnnualMiles,
      mpgUs,
      isEv,
      powertrainType: pType,
      vehicle: preset,
      fuelPriceUsdGal: preset.defaultFuelPriceUsdGal,
      annualInsuranceUsd: preset.annualInsuranceUsd,
      baseAnnualMaintenanceUsd: preset.baseAnnualMaintenanceUsd,
      maintenanceWearFactor: preset.maintenanceWearFactor,
      financeType: normalizedFinanceType,
      horizonYears: 5,
      residualCurve10Yr: preset.residualCurve10Yr,
    });

    const monthlyEconomicCostUsd = Math.max(0, Math.round(toFiniteNumber(tco.monthlyEconomicCostUsd, 0)));
    const monthlyAllInUsd = monthlyEconomicCostUsd;
    const monthlyFuelUsd = Math.max(0, Math.round(toFiniteNumber(tco.totalFuelUsd, 0) / 60));
    const monthlyMaintenanceUsd = Math.max(
      0,
      Math.round(toFiniteNumber(tco.totalMaintenanceUsd, 0) / 60)
    );
    const monthlyDepreciationUsd = Math.max(
      0,
      Math.round(toFiniteNumber(tco.totalDepreciationUsd, 0) / 60)
    );

    // Component health & reliability score (18..95)
    const relevantComponents = filterComponentsForPowertrain(MAINTENANCE_COMPONENTS, preset);
    const projectedOdo = defaultOdo + Math.round(safeAnnualMiles * 2);
    const evaluatedComponents = relevantComponents
      .map((comp) => {
        const health = evaluateComponentHealth({
          component: comp,
          physicalOdometerMiles: projectedOdo,
          urbanTripSharePct: safeUrbanPct,
          oilIntervalId: 'standard',
          serviceHistoryId: 'verified',
          transmissionId: preset.transmission || 'torque-converter',
          powertrainType: pType,
          vehicle: preset,
        });
        return health ? { ...comp, health } : null;
      })
      .filter(Boolean);

    const reliabilityScore = calculateReliabilityScore({
      evaluatedComponents,
      vehicle: preset,
      physicalOdometerMiles: projectedOdo,
      scheduleMode: 'preventative',
    });

    const dpfUrbanWarning = pType === 'ICE_DIESEL' && safeUrbanPct >= 65;
    const withinBudget = monthlyAllInUsd <= safeBudget;
    const budgetDeltaUsd = Math.round(monthlyAllInUsd - safeBudget);

    // Base suitability score before DPF urban penalty
    let baseSuitability = 58 + (reliabilityScore - 55) * 0.45;
    if (withinBudget) {
      const headroomPct =
        safeBudget > 0 ? Math.max(0, (safeBudget - monthlyAllInUsd) / safeBudget) : 0;
      baseSuitability += 22 + Math.min(8, Math.round(headroomPct * 20));
    } else {
      const overagePct =
        safeBudget > 0 ? (monthlyAllInUsd - safeBudget) / safeBudget : 1;
      baseSuitability -= Math.min(48, Math.round(overagePct * 60));
    }

    if ((pType === 'EV' || pType === 'HEV' || pType === 'PHEV') && safeUrbanPct >= 55) {
      baseSuitability += 7;
    } else if (pType === 'ICE_DIESEL' && safeAnnualMiles >= 15000 && safeUrbanPct <= 40) {
      baseSuitability += 6;
    }

    const clampedBase = clampFinite(baseSuitability, 0, 100, 50);
    const suitabilityScore = Math.round(
      clampFinite(dpfUrbanWarning ? clampedBase - 22 : clampedBase, 0, 100, 0)
    );

    let fitReason = '';
    if (dpfUrbanWarning) {
      fitReason =
        'DPF soot risk under >=65% urban driving penalizes diesel suitability despite low fuel spend.';
    } else if (withinBudget && (pType === 'EV' || pType === 'HEV' || pType === 'PHEV') && safeUrbanPct >= 55) {
      fitReason =
        'High-efficiency urban match within monthly budget with regenerative braking and low wear.';
    } else if (withinBudget) {
      fitReason =
        'Fits within monthly all-in budget with balanced depreciation, fuel, and maintenance reserve.';
    } else {
      fitReason =
        'Exceeds target monthly budget; included as closest price-performance benchmark.';
    }

    return {
      preset,
      monthlyEconomicCostUsd,
      monthlyAllInUsd,
      purchasePriceUsd,
      monthlyFuelUsd,
      monthlyMaintenanceUsd,
      monthlyDepreciationUsd,
      reliabilityScore,
      suitabilityScore,
      withinBudget,
      budgetDeltaUsd,
      dpfUrbanWarning,
      fitReason,
    };
  });

  const sorted = [...evaluated].sort((a, b) => {
    if (a.withinBudget !== b.withinBudget) return a.withinBudget ? -1 : 1;
    if (b.suitabilityScore !== a.suitabilityScore) return b.suitabilityScore - a.suitabilityScore;
    if (a.monthlyAllInUsd !== b.monthlyAllInUsd) return a.monthlyAllInUsd - b.monthlyAllInUsd;
    return b.reliabilityScore - a.reliabilityScore;
  });

  return {
    candidates: sorted.slice(0, 8),
    strictMatchesCount: evaluated.filter((c) => c.withinBudget).length,
    parameters: {
      monthlyBudgetUsd: safeBudget,
      annualDistanceMiles: safeAnnualMiles,
      urbanSharePct: safeUrbanPct,
      bodyType: normalizedBodyType,
      powertrainPref: normalizedPowertrainPref,
      financeType: normalizedFinanceType,
      maxPurchasePriceUsd: safeMaxPrice,
    },
  };
}

// ============================================================================
// 3. LISTING DEAL SCORE & SELLER CLAIM / RED-FLAG ANALYZER
// ============================================================================

export const SELLER_CLAIM_OPTIONS = Object.freeze([
  {
    id: 'timing-belt-done',
    label: 'Timing Belt / Chain & Water Pump Replaced',
    creditUsd: 650,
    proofDoc: 'Timestamped timing kit & water pump parts/labor invoice showing VIN and mileage',
    keywords: ['timing belt', 'timing chain', 'water pump', 'cam belt', 'cambelt', 'wet belt'],
  },
  {
    id: 'dsg-atf-serviced',
    label: 'DSG / Automatic Transmission Fluid Serviced',
    creditUsd: 420,
    proofDoc: 'Transmission fluid & filter service invoice confirming OEM spec fluid',
    keywords: ['dsg service', 'dsg fluid', 'transmission fluid', 'atf change', 'gearbox oil', 'mechatronic'],
  },
  {
    id: 'dpf-cleaned-replaced',
    label: 'DPF Cleaned or Replaced',
    creditUsd: 550,
    proofDoc: 'DPF thermal flush pressure report or replacement invoice with warranty',
    keywords: ['new dpf', 'dpf replaced', 'dpf cleaned', 'dpf flush'],
  },
  {
    id: 'clutch-dmf-replaced',
    label: 'Dual-Mass Flywheel & Clutch Kit Replaced',
    creditUsd: 750,
    proofDoc: 'Workshop invoice confirming LuK/Sachs DMF + clutch kit replacement',
    keywords: ['new clutch', 'clutch replaced', 'dual mass flywheel', 'dmf replaced'],
  },
  {
    id: 'brakes-tires-new',
    label: 'New Brake Rotors, Pads & Tires',
    creditUsd: 350,
    proofDoc: 'Tire purchase receipt and brake pad/rotor invoice with date code',
    keywords: ['new brakes', 'new rotors', 'new pads', 'new tires', 'new tyres', 'michelin'],
  },
  {
    id: 'full-service-history',
    label: 'Full Documented Service History',
    creditUsd: 400,
    proofDoc: 'Complete stamped service booklet and digital/paper maintenance receipts',
    keywords: ['full service history', 'dealer stamped', 'all receipts', 'service records', 'complete service history'],
  },
  {
    id: 'single-owner-garage',
    label: 'Single Owner / Garage Kept',
    creditUsd: 250,
    proofDoc: 'Original registration title confirming single-owner tenure',
    keywords: ['one owner', '1 owner', 'single owner', 'first owner', 'garage kept'],
  },
  {
    id: 'turbo-injectors-done',
    label: 'Turbocharger or Injector Set Replaced',
    creditUsd: 700,
    proofDoc: 'Specialist invoice showing OE turbo/injector part numbers and ECU coding',
    keywords: ['new turbo', 'turbo replaced', 'injectors replaced', 'rebuilt turbo'],
  },
]);

export const LISTING_RED_FLAG_OPTIONS = Object.freeze([
  {
    id: 'no-service-history',
    label: 'No Service History / Missing Maintenance Records',
    penaltyUsd: 1400,
    severity: 'high',
    proofDoc: 'Mandatory full pre-purchase inspection (PPI) and oil analysis due to missing records',
    keywords: ['no service history', 'no history', 'no records', 'lost logbook', 'no receipts'],
  },
  {
    id: 'dpf-egr-delete',
    label: 'DPF / EGR Delete or Emissions Tampering',
    penaltyUsd: 1800,
    severity: 'critical',
    proofDoc: 'Emissions readiness & OBD-II monitor scan confirming factory DPF/EGR intact',
    keywords: ['dpf delete', 'dpf removed', 'egr delete', 'egr blanked', 'straight pipe', 'decat'],
  },
  {
    id: 'warning-light-on',
    label: 'Check Engine / MIL / Limp-Mode Warning Active',
    penaltyUsd: 1200,
    severity: 'high',
    proofDoc: 'Full OBD-II multi-module fault code printout and freeze-frame telemetry',
    keywords: ['check engine', 'engine light', 'mil on', 'warning light', 'limp mode', 'eml on'],
  },
  {
    id: 'odometer-discrepancy',
    label: 'Odometer Discrepancy or Cluster Swap',
    penaltyUsd: 2500,
    severity: 'critical',
    proofDoc: 'Independent VIN mileage audit (Carfax/AutoCheck/CarVertical) and ECU odometer check',
    keywords: ['mileage discrepancy', 'cluster swapped', 'odometer not working', 'true mileage unknown', 'tmu'],
  },
  {
    id: 'salvage-rebuilt-title',
    label: 'Salvage / Rebuilt / Structural Write-Off Title',
    penaltyUsd: 3000,
    severity: 'critical',
    proofDoc: 'Salvage auction photos, frame alignment printout, and state rebuilt inspection certificate',
    keywords: ['salvage', 'rebuilt title', 'cat s', 'cat n', 'written off', 'flood damage'],
  },
  {
    id: 'as-is-quick-sale',
    label: 'As-Is / Urgent Cash-Only Quick Sale Pressure',
    penaltyUsd: 900,
    severity: 'moderate',
    proofDoc: 'Cold-start inspection and compression/leak-down check before funds transfer',
    keywords: ['sold as is', 'as-is', 'quick sale', 'needs gone today', 'no time wasters', 'cash only no test drive'],
  },
  {
    id: 'cold-start-rattle',
    label: 'Cold-Start Rattle, Smoke, or Hard Starting',
    penaltyUsd: 1600,
    severity: 'high',
    proofDoc: 'Overnight cold-start inspection with timing chain/injector balance telemetry',
    keywords: ['chain rattle', 'cold start noise', 'ticks on startup', 'smoke on startup', 'hard to start'],
  },
  {
    id: 'curbstoner-no-vin',
    label: 'Seller Withholds VIN or Title Not in Seller Name',
    penaltyUsd: 1500,
    severity: 'high',
    proofDoc: 'Government photo ID matching vehicle title owner and live VIN verification',
    keywords: ['no vin', 'vin upon meeting', 'selling for a friend', 'title not in my name'],
  },
]);

export function parseListingClaimsFromText(text) {
  const normalized = normalizeTextToken(text);
  if (!normalized) {
    return {
      claimedServices: [],
      redFlags: [],
      matchedClaimOptions: [],
      matchedRedFlagOptions: [],
    };
  }

  const matchedRedFlagOptions = LISTING_RED_FLAG_OPTIONS.filter((opt) =>
    opt.keywords.some((kw) => normalized.includes(kw))
  );

  const hasMissingHistoryFlag = matchedRedFlagOptions.some((f) => f.id === 'no-service-history');

  const matchedClaimOptions = SELLER_CLAIM_OPTIONS.filter((opt) => {
    if (opt.id === 'full-service-history' && hasMissingHistoryFlag) {
      return false;
    }
    return opt.keywords.some((kw) => normalized.includes(kw));
  });

  return {
    claimedServices: matchedClaimOptions.map((c) => c.id),
    redFlags: matchedRedFlagOptions.map((r) => r.id),
    matchedClaimOptions,
    matchedRedFlagOptions,
  };
}

export function analyzeListingDealScore({
  vehicle = null,
  askingPriceUsd,
  odometerMiles,
  claimedCompletedServices = [],
  redFlags = [],
  listingText = '',
} = {}) {
  const safeAskingPrice = Math.round(clampNonNegative(askingPriceUsd, 0));
  const fallbackOdo = clampNonNegative(vehicle?.defaultOdometerMiles, 45000);
  const safeOdo = Math.round(
    odometerMiles !== undefined && odometerMiles !== null && odometerMiles !== ''
      ? clampNonNegative(odometerMiles, fallbackOdo)
      : fallbackOdo
  );

  const marketEval = evaluateMarketPriceDeal(vehicle, safeAskingPrice, safeOdo);
  const fairMarketUsd = Math.max(500, Math.round(toFiniteNumber(marketEval.fairValueUsd, 20000)));

  const parsedFromText = parseListingClaimsFromText(listingText);
  const inputClaimIds = Array.isArray(claimedCompletedServices) ? claimedCompletedServices : [];
  const inputRedFlagIds = Array.isArray(redFlags) ? redFlags : [];

  const uniqueClaimIds = new Set([...inputClaimIds, ...parsedFromText.claimedServices]);
  const uniqueRedFlagIds = new Set([...inputRedFlagIds, ...parsedFromText.redFlags]);

  const detectedClaims = SELLER_CLAIM_OPTIONS.filter((opt) => uniqueClaimIds.has(opt.id)).map(
    ({ id, label, creditUsd, proofDoc }) => ({ id, label, creditUsd, proofDoc })
  );
  const detectedRedFlags = LISTING_RED_FLAG_OPTIONS.filter((opt) =>
    uniqueRedFlagIds.has(opt.id)
  ).map(({ id, label, penaltyUsd, severity, proofDoc }) => ({
    id,
    label,
    penaltyUsd,
    severity,
    proofDoc,
  }));

  const rawCredit = detectedClaims.reduce((sum, c) => sum + c.creditUsd, 0);
  const verifiedCreditUsd = Math.max(0, Math.min(Math.round(fairMarketUsd * 0.25), rawCredit));

  const rawPenalty = detectedRedFlags.reduce((sum, r) => sum + r.penaltyUsd, 0);
  const riskPenaltyUsd = Math.max(0, Math.min(Math.round(fairMarketUsd * 0.75), rawPenalty));

  // Unverified claims get 65% immediate valuation weight until physical invoices are checked
  const effectiveWorth = Math.max(
    500,
    Math.round(fairMarketUsd + verifiedCreditUsd * 0.65 - riskPenaltyUsd)
  );

  const rawTarget = Math.max(500, Math.round((effectiveWorth * 0.93) / 50) * 50);
  const adjustedTargetOfferUsd =
    safeAskingPrice > 0 ? Math.max(0, Math.min(safeAskingPrice, rawTarget)) : rawTarget;
  const walkAwayCeilingUsd = Math.max(
    adjustedTargetOfferUsd,
    Math.round((effectiveWorth * 1.04) / 50) * 50
  );

  // Deal score calculation (0..100)
  const priceDeltaPct =
    safeAskingPrice > 0 ? ((safeAskingPrice - effectiveWorth) / effectiveWorth) * 100 : 0;

  let rawScore = safeAskingPrice > 0 ? 68 - priceDeltaPct * 1.75 : 50;
  rawScore += Math.min(10, detectedClaims.length * 2.5);

  for (const rf of detectedRedFlags) {
    if (rf.severity === 'critical') rawScore -= 26;
    else if (rf.severity === 'high') rawScore -= 16;
    else rawScore -= 9;
  }

  const dealScore = Math.round(clampFinite(rawScore, 0, 100, 50));
  const criticalCount = detectedRedFlags.filter((r) => r.severity === 'critical').length;

  let scoreTier = 'fair-deal';
  if ((criticalCount >= 1 && dealScore < 55) || dealScore < 38) {
    scoreTier = 'walk-away';
  } else if (dealScore >= 78) {
    scoreTier = 'strong-buy';
  } else if (dealScore >= 58) {
    scoreTier = 'fair-deal';
  } else {
    scoreTier = 'caution';
  }

  const proofDocsSet = new Set();
  for (const c of detectedClaims) proofDocsSet.add(c.proofDoc);
  for (const r of detectedRedFlags) proofDocsSet.add(r.proofDoc);
  proofDocsSet.add('Pre-purchase OBD-II full-module fault scan & live VIN verification');
  const requiredProofDocs = Array.from(proofDocsSet);

  let summaryVerdict = '';
  if (scoreTier === 'strong-buy') {
    summaryVerdict = `Strong Buy (${dealScore}/100): Asking price sits favorably below adjusted fair market benchmark ($${fairMarketUsd.toLocaleString('en-US')}); target ~$${adjustedTargetOfferUsd.toLocaleString('en-US')} after verifying receipts.`;
  } else if (scoreTier === 'fair-deal') {
    summaryVerdict = `Fair Deal (${dealScore}/100): Reasonably priced near fair market value ($${fairMarketUsd.toLocaleString('en-US')}); open around $${adjustedTargetOfferUsd.toLocaleString('en-US')} and hold a $${walkAwayCeilingUsd.toLocaleString('en-US')} ceiling.`;
  } else if (scoreTier === 'caution') {
    summaryVerdict = `Caution (${dealScore}/100): Asking price and/or ${detectedRedFlags.length} risk factor(s) compress value; do not exceed $${walkAwayCeilingUsd.toLocaleString('en-US')} without a full specialist PPI.`;
  } else {
    summaryVerdict = `Walk Away (${dealScore}/100): Severe pricing overage or critical listing red flags outweigh fair market benchmark ($${fairMarketUsd.toLocaleString('en-US')}).`;
  }

  return {
    dealScore,
    scoreTier,
    fairMarketUsd,
    adjustedTargetOfferUsd,
    walkAwayCeilingUsd,
    verifiedCreditUsd,
    riskPenaltyUsd,
    detectedClaims,
    detectedRedFlags,
    requiredProofDocs,
    summaryVerdict,
  };
}

// ============================================================================
// 4. OFFLINE ISO-3779 VIN DECODER & NHTSA ONLINE ENRICHMENT
// ============================================================================

const VIN_TRANSLITERATION = Object.freeze({
  0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9,
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
});

const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

// 10th-character ISO-3779 model year mappings covering 1980..2029
export const VIN_YEAR_CODES = Object.freeze({
  A: [1980, 2010],
  B: [1981, 2011],
  C: [1982, 2012],
  D: [1983, 2013],
  E: [1984, 2014],
  F: [1985, 2015],
  G: [1986, 2016],
  H: [1987, 2017],
  J: [1988, 2018],
  K: [1989, 2019],
  L: [1990, 2020],
  M: [1991, 2021],
  N: [1992, 2022],
  P: [1993, 2023],
  R: [1994, 2024],
  S: [1995, 2025],
  T: [1996, 2026],
  V: [1997, 2027],
  W: [1998, 2028],
  X: [1999, 2029],
  Y: [2000],
  1: [2001],
  2: [2002],
  3: [2003],
  4: [2004],
  5: [2005],
  6: [2006],
  7: [2007],
  8: [2008],
  9: [2009],
});

// 130+ WMI manufacturer mappings spanning all 35 DriveLedger catalog brands
export const WMI_MANUFACTURER_MAP = Object.freeze({
  // Alfa Romeo
  ZAR: { brand: 'Alfa Romeo', manufacturer: 'Alfa Romeo S.p.A.', country: 'Italy' },
  ZAS: { brand: 'Alfa Romeo', manufacturer: 'Alfa Romeo S.p.A.', country: 'Italy' },
  // Audi
  WAU: { brand: 'Audi', manufacturer: 'Audi AG', country: 'Germany' },
  WA1: { brand: 'Audi', manufacturer: 'Audi AG (SUV/MPV)', country: 'Germany' },
  TRU: { brand: 'Audi', manufacturer: 'Audi Hungaria Motor Kft.', country: 'Hungary' },
  WUA: { brand: 'Audi', manufacturer: 'Audi Sport GmbH', country: 'Germany' },
  // BMW
  WBA: { brand: 'BMW', manufacturer: 'Bayerische Motoren Werke AG', country: 'Germany' },
  WBS: { brand: 'BMW', manufacturer: 'BMW M GmbH', country: 'Germany' },
  WBY: { brand: 'BMW', manufacturer: 'BMW i Electric', country: 'Germany' },
  WBX: { brand: 'BMW', manufacturer: 'BMW AG (X-Series)', country: 'Germany' },
  '5UX': { brand: 'BMW', manufacturer: 'BMW Manufacturing Co. (Spartanburg)', country: 'United States' },
  '3MW': { brand: 'BMW', manufacturer: 'BMW San Luis Potosi', country: 'Mexico' },
  // Chevrolet
  '1G1': { brand: 'Chevrolet', manufacturer: 'General Motors Chevrolet Passenger', country: 'United States' },
  '1GC': { brand: 'Chevrolet', manufacturer: 'General Motors Chevrolet Truck', country: 'United States' },
  '1GN': { brand: 'Chevrolet', manufacturer: 'General Motors Chevrolet SUV', country: 'United States' },
  '2G1': { brand: 'Chevrolet', manufacturer: 'General Motors Canada', country: 'Canada' },
  KL1: { brand: 'Chevrolet', manufacturer: 'GM Korea (Chevrolet)', country: 'South Korea' },
  // Citroen
  VF7: { brand: 'Citroen', manufacturer: 'Automobiles Citroen', country: 'France' },
  VR7: { brand: 'Citroen', manufacturer: 'Stellantis Citroen', country: 'France' },
  // Cupra
  LSV: { brand: 'Cupra', manufacturer: 'VW Anhui / Cupra Tavascan', country: 'China', altBrands: ['Volkswagen', 'SEAT'] },
  // Dacia
  UU1: { brand: 'Dacia', manufacturer: 'Automobile Dacia S.A.', country: 'Romania' },
  UU2: { brand: 'Dacia', manufacturer: 'Automobile Dacia S.A.', country: 'Romania' },
  // DS Automobiles
  VR1: { brand: 'DS Automobiles', manufacturer: 'Stellantis DS Automobiles', country: 'France' },
  // Fiat
  ZFA: { brand: 'Fiat', manufacturer: 'Fiat Chrysler Automobiles Italy', country: 'Italy' },
  ZFB: { brand: 'Fiat', manufacturer: 'Fiat Professional', country: 'Italy' },
  '3C3': { brand: 'Fiat', manufacturer: 'FCA Mexico (Fiat)', country: 'Mexico' },
  // Ford
  '1FA': { brand: 'Ford', manufacturer: 'Ford Motor Company Passenger', country: 'United States' },
  '1FB': { brand: 'Ford', manufacturer: 'Ford Motor Company Bus/Van', country: 'United States' },
  '1FC': { brand: 'Ford', manufacturer: 'Ford Motor Company Chassis', country: 'United States' },
  '1FD': { brand: 'Ford', manufacturer: 'Ford Motor Company Incomplete', country: 'United States' },
  '1FM': { brand: 'Ford', manufacturer: 'Ford Motor Company SUV/MPV', country: 'United States' },
  '1FT': { brand: 'Ford', manufacturer: 'Ford Motor Company Truck', country: 'United States' },
  '2FM': { brand: 'Ford', manufacturer: 'Ford Motor Company Canada SUV', country: 'Canada' },
  '3FA': { brand: 'Ford', manufacturer: 'Ford Motor Company Mexico', country: 'Mexico' },
  WF0: { brand: 'Ford', manufacturer: 'Ford-Werke GmbH', country: 'Germany' },
  NM0: { brand: 'Ford', manufacturer: 'Ford Otosan', country: 'Turkey' },
  // Honda
  JHM: { brand: 'Honda', manufacturer: 'Honda Motor Co. Passenger', country: 'Japan' },
  JHL: { brand: 'Honda', manufacturer: 'Honda Motor Co. SUV', country: 'Japan' },
  '1HG': { brand: 'Honda', manufacturer: 'Honda of America Mfg.', country: 'United States' },
  '2HG': { brand: 'Honda', manufacturer: 'Honda of Canada Mfg.', country: 'Canada' },
  '5FN': { brand: 'Honda', manufacturer: 'Honda Manufacturing of Alabama', country: 'United States' },
  SHH: { brand: 'Honda', manufacturer: 'Honda of the UK Mfg.', country: 'United Kingdom' },
  SHS: { brand: 'Honda', manufacturer: 'Honda UK SUV', country: 'United Kingdom' },
  // Hyundai
  KMH: { brand: 'Hyundai', manufacturer: 'Hyundai Motor Company Passenger', country: 'South Korea' },
  KM8: { brand: 'Hyundai', manufacturer: 'Hyundai Motor Company SUV', country: 'South Korea' },
  '5NM': { brand: 'Hyundai', manufacturer: 'Hyundai Motor Mfg. Alabama SUV', country: 'United States' },
  '5NP': { brand: 'Hyundai', manufacturer: 'Hyundai Motor Mfg. Alabama', country: 'United States' },
  TMA: { brand: 'Hyundai', manufacturer: 'Hyundai Motor Mfg. Czech', country: 'Czech Republic' },
  // Jaguar
  SAJ: { brand: 'Jaguar', manufacturer: 'Jaguar Land Rover (Jaguar)', country: 'United Kingdom' },
  SAD: { brand: 'Jaguar', manufacturer: 'Jaguar Land Rover SUV (Jaguar)', country: 'United Kingdom' },
  // Jeep
  '1C4': { brand: 'Jeep', manufacturer: 'Stellantis North America (Jeep)', country: 'United States' },
  '1J4': { brand: 'Jeep', manufacturer: 'Chrysler Jeep Legacy', country: 'United States' },
  ZAC: { brand: 'Jeep', manufacturer: 'Stellantis Melfi (Jeep)', country: 'Italy' },
  // Kia
  KNA: { brand: 'Kia', manufacturer: 'Kia Corporation Passenger', country: 'South Korea' },
  KND: { brand: 'Kia', manufacturer: 'Kia Corporation SUV/MPV', country: 'South Korea' },
  KNE: { brand: 'Kia', manufacturer: 'Kia Corporation', country: 'South Korea' },
  '5XY': { brand: 'Kia', manufacturer: 'Kia Georgia Mfg.', country: 'United States' },
  U5Y: { brand: 'Kia', manufacturer: 'Kia Motors Slovakia', country: 'Slovakia' },
  // Land Rover
  SAL: { brand: 'Land Rover', manufacturer: 'Jaguar Land Rover (Land Rover)', country: 'United Kingdom' },
  SAR: { brand: 'Land Rover', manufacturer: 'Rover / Land Rover UK', country: 'United Kingdom' },
  // Lexus
  JTH: { brand: 'Lexus', manufacturer: 'Toyota Motor Corp. (Lexus Passenger)', country: 'Japan' },
  JTJ: { brand: 'Lexus', manufacturer: 'Toyota Motor Corp. (Lexus SUV)', country: 'Japan' },
  '2T2': { brand: 'Lexus', manufacturer: 'Toyota Motor Mfg. Canada (Lexus)', country: 'Canada' },
  '58A': { brand: 'Lexus', manufacturer: 'Toyota Motor Mfg. Kentucky (Lexus)', country: 'United States' },
  // Mazda
  JM1: { brand: 'Mazda', manufacturer: 'Mazda Motor Corporation (NA)', country: 'Japan' },
  JMZ: { brand: 'Mazda', manufacturer: 'Mazda Motor Corporation (EU)', country: 'Japan' },
  '3MZ': { brand: 'Mazda', manufacturer: 'Mazda Motor Mfg. de Mexico', country: 'Mexico' },
  '7MM': { brand: 'Mazda', manufacturer: 'Mazda Toyota Manufacturing USA', country: 'United States' },
  // Mercedes-Benz
  WDB: { brand: 'Mercedes-Benz', manufacturer: 'Mercedes-Benz AG (Classic)', country: 'Germany' },
  WDD: { brand: 'Mercedes-Benz', manufacturer: 'Mercedes-Benz AG Passenger', country: 'Germany' },
  WDC: { brand: 'Mercedes-Benz', manufacturer: 'Mercedes-Benz AG SUV', country: 'Germany' },
  W1K: { brand: 'Mercedes-Benz', manufacturer: 'Mercedes-Benz AG (2020+ Passenger)', country: 'Germany' },
  W1N: { brand: 'Mercedes-Benz', manufacturer: 'Mercedes-Benz AG (2020+ SUV)', country: 'Germany' },
  '4JG': { brand: 'Mercedes-Benz', manufacturer: 'Mercedes-Benz U.S. International', country: 'United States' },
  '55S': { brand: 'Mercedes-Benz', manufacturer: 'Mercedes-Benz Tuscaloosa Sedan', country: 'United States' },
  // Mini
  WMW: { brand: 'Mini', manufacturer: 'BMW Mini UK', country: 'United Kingdom' },
  WMZ: { brand: 'Mini', manufacturer: 'BMW Mini Countryman', country: 'Netherlands/Germany' },
  // Mitsubishi
  JA3: { brand: 'Mitsubishi', manufacturer: 'Mitsubishi Motors Passenger', country: 'Japan' },
  JA4: { brand: 'Mitsubishi', manufacturer: 'Mitsubishi Motors SUV', country: 'Japan' },
  JMB: { brand: 'Mitsubishi', manufacturer: 'Mitsubishi Motors Europe Export', country: 'Japan' },
  '4A3': { brand: 'Mitsubishi', manufacturer: 'Mitsubishi Motors North America', country: 'United States' },
  // Nissan
  JN1: { brand: 'Nissan', manufacturer: 'Nissan Motor Co. Passenger', country: 'Japan' },
  JN8: { brand: 'Nissan', manufacturer: 'Nissan Motor Co. SUV', country: 'Japan' },
  '1N4': { brand: 'Nissan', manufacturer: 'Nissan North America', country: 'United States' },
  '1N6': { brand: 'Nissan', manufacturer: 'Nissan North America Truck', country: 'United States' },
  '5N1': { brand: 'Nissan', manufacturer: 'Nissan North America SUV', country: 'United States' },
  SJN: { brand: 'Nissan', manufacturer: 'Nissan Motor Manufacturing UK', country: 'United Kingdom' },
  VSK: { brand: 'Nissan', manufacturer: 'Nissan Motor Iberica', country: 'Spain' },
  // Opel
  W0L: { brand: 'Opel', manufacturer: 'Opel Automobile GmbH', country: 'Germany' },
  W0V: { brand: 'Opel', manufacturer: 'Opel / Vauxhall Stellantis', country: 'Germany' },
  VXK: { brand: 'Opel', manufacturer: 'Stellantis Opel Compact', country: 'France/Germany' },
  // Peugeot
  VF3: { brand: 'Peugeot', manufacturer: 'Automobiles Peugeot', country: 'France' },
  VR3: { brand: 'Peugeot', manufacturer: 'Stellantis Peugeot', country: 'France' },
  // Porsche
  WP0: { brand: 'Porsche', manufacturer: 'Dr. Ing. h.c. F. Porsche AG Sports', country: 'Germany' },
  WP1: { brand: 'Porsche', manufacturer: 'Dr. Ing. h.c. F. Porsche AG SUV', country: 'Germany' },
  // Renault
  VF1: { brand: 'Renault', manufacturer: 'Renault S.A.S.', country: 'France' },
  VF6: { brand: 'Renault', manufacturer: 'Renault Trucks / LCV', country: 'France' },
  VN1: { brand: 'Renault', manufacturer: 'Renault Sovab', country: 'France' },
  // SEAT (also shares Martorell plant WMI with Cupra)
  VSS: { brand: 'SEAT', manufacturer: 'SEAT / Cupra S.A.', country: 'Spain', altBrands: ['Cupra'] },
  // Skoda
  TMB: { brand: 'Skoda', manufacturer: 'Skoda Auto a.s.', country: 'Czech Republic' },
  TMP: { brand: 'Skoda', manufacturer: 'Skoda Auto a.s.', country: 'Czech Republic' },
  // Smart
  WME: { brand: 'Smart', manufacturer: 'Smart Automobile (Daimler)', country: 'Germany/France' },
  W1A: { brand: 'Smart', manufacturer: 'Smart EV (Mercedes-Benz AG)', country: 'France' },
  HES: { brand: 'Smart', manufacturer: 'Smart Automobile Co. (#1/#3)', country: 'China' },
  // Subaru
  JF1: { brand: 'Subaru', manufacturer: 'Subaru Corporation Passenger', country: 'Japan' },
  JF2: { brand: 'Subaru', manufacturer: 'Subaru Corporation SUV', country: 'Japan' },
  '4S3': { brand: 'Subaru', manufacturer: 'Subaru of Indiana Automotive Passenger', country: 'United States' },
  '4S4': { brand: 'Subaru', manufacturer: 'Subaru of Indiana Automotive SUV', country: 'United States' },
  // Suzuki
  JS1: { brand: 'Suzuki', manufacturer: 'Suzuki Motor Corporation', country: 'Japan' },
  JS2: { brand: 'Suzuki', manufacturer: 'Suzuki Motor Corporation Passenger', country: 'Japan' },
  TSM: { brand: 'Suzuki', manufacturer: 'Magyar Suzuki Corporation', country: 'Hungary' },
  // Tesla
  '5YJ': { brand: 'Tesla', manufacturer: 'Tesla, Inc. (Fremont)', country: 'United States' },
  '7SA': { brand: 'Tesla', manufacturer: 'Tesla, Inc. (Austin / SUV)', country: 'United States' },
  LRW: { brand: 'Tesla', manufacturer: 'Tesla Gigafactory Shanghai', country: 'China' },
  XP7: { brand: 'Tesla', manufacturer: 'Tesla Gigafactory Berlin-Brandenburg', country: 'Germany' },
  // Toyota
  JTD: { brand: 'Toyota', manufacturer: 'Toyota Motor Corporation Passenger', country: 'Japan' },
  JTE: { brand: 'Toyota', manufacturer: 'Toyota Motor Corporation SUV', country: 'Japan' },
  JTN: { brand: 'Toyota', manufacturer: 'Toyota Motor Corporation Compact', country: 'Japan' },
  '1NX': { brand: 'Toyota', manufacturer: 'Toyota Motor Mfg. California', country: 'United States' },
  '2T1': { brand: 'Toyota', manufacturer: 'Toyota Motor Mfg. Canada', country: 'Canada' },
  '4T1': { brand: 'Toyota', manufacturer: 'Toyota Motor Mfg. Kentucky', country: 'United States' },
  '5TD': { brand: 'Toyota', manufacturer: 'Toyota Motor Mfg. Indiana', country: 'United States' },
  SB1: { brand: 'Toyota', manufacturer: 'Toyota Motor Manufacturing UK', country: 'United Kingdom' },
  NMT: { brand: 'Toyota', manufacturer: 'Toyota Motor Mfg. Turkey', country: 'Turkey' },
  VNK: { brand: 'Toyota', manufacturer: 'Toyota Motor Mfg. France', country: 'France' },
  // Volkswagen
  WVW: { brand: 'Volkswagen', manufacturer: 'Volkswagen AG Passenger', country: 'Germany' },
  WVG: { brand: 'Volkswagen', manufacturer: 'Volkswagen AG SUV/MPV', country: 'Germany' },
  WV1: { brand: 'Volkswagen', manufacturer: 'Volkswagen Commercial Vehicles', country: 'Germany' },
  WV2: { brand: 'Volkswagen', manufacturer: 'Volkswagen Bus/Transporter', country: 'Germany' },
  '1VW': { brand: 'Volkswagen', manufacturer: 'Volkswagen Group of America', country: 'United States' },
  '3VW': { brand: 'Volkswagen', manufacturer: 'Volkswagen de Mexico', country: 'Mexico' },
  '9BW': { brand: 'Volkswagen', manufacturer: 'Volkswagen do Brasil', country: 'Brazil' },
  // Volvo
  YV1: { brand: 'Volvo', manufacturer: 'Volvo Car Corporation Passenger', country: 'Sweden' },
  YV4: { brand: 'Volvo', manufacturer: 'Volvo Car Corporation SUV', country: 'Sweden' },
  '7JR': { brand: 'Volvo', manufacturer: 'Volvo Car USA (Charleston)', country: 'United States' },
  LVY: { brand: 'Volvo', manufacturer: 'Volvo Cars Daqing/Chengdu', country: 'China' },
});

function resolvePlantRegion(firstChar) {
  if (!firstChar) return 'Unknown';
  const ch = firstChar.toUpperCase();
  if (ch >= 'A' && ch <= 'H') return 'Africa';
  if (ch >= 'J' && ch <= 'R') return 'Asia';
  if (ch >= 'S' && ch <= 'Z') return 'Europe';
  if (ch >= '1' && ch <= '5') return 'North America';
  if (ch === '6' || ch === '7') return 'Oceania';
  if (ch === '8' || ch === '9') return 'South America';
  return 'Unknown';
}

function computeIso3779CheckDigit(vin) {
  let sum = 0;
  for (let i = 0; i < 17; i += 1) {
    const ch = vin[i];
    const val = VIN_TRANSLITERATION[ch];
    if (val === undefined) return null;
    sum += val * VIN_WEIGHTS[i];
  }
  const remainder = sum % 11;
  return remainder === 10 ? 'X' : String(remainder);
}

function resolveVinModelYear(vin) {
  const yearChar = vin[9];
  const candidates = VIN_YEAR_CODES[yearChar] || null;
  if (!candidates || candidates.length === 0) {
    return { modelYear: null, possibleModelYears: [] };
  }
  if (candidates.length === 1) {
    return { modelYear: candidates[0], possibleModelYears: [...candidates] };
  }
  // ISO-3779 position 7 rule: alphabetic -> 2010..2029, numeric -> 1980..2000
  const pos7 = vin[6];
  const isPos7Alpha = pos7 >= 'A' && pos7 <= 'Z';
  const resolved = isPos7Alpha ? candidates[1] : candidates[0];
  return { modelYear: resolved, possibleModelYears: [...candidates] };
}

function matchPresetsByBrandAndYear(brands, modelYear, modelHint = '') {
  const normalizedTargetBrands = (brands || []).map(normalizeTextToken).filter(Boolean);
  if (normalizedTargetBrands.length === 0) return [];

  const hintToken = normalizeTextToken(modelHint);

  const brandMatches = VEHICLE_PRESETS.filter((preset) => {
    const pBrand = normalizeTextToken(preset.brand);
    return normalizedTargetBrands.includes(pBrand);
  });

  return [...brandMatches].sort((a, b) => {
    if (hintToken) {
      const aHint = normalizeTextToken(a.modelName || a.name).includes(hintToken) ? 1 : 0;
      const bHint = normalizeTextToken(b.modelName || b.name).includes(hintToken) ? 1 : 0;
      if (aHint !== bHint) return bHint - aHint;
    }
    if (Number.isFinite(modelYear)) {
      const aDiff = Math.abs((a.year || 2021) - modelYear);
      const bDiff = Math.abs((b.year || 2021) - modelYear);
      if (aDiff !== bDiff) return aDiff - bDiff;
    }
    return (a.name || '').localeCompare(b.name || '');
  });
}

export function decodeVinOfflineAndMatch(vinInput) {
  const cleanVin = String(vinInput ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '');

  const validationErrors = [];
  if (cleanVin.length !== 17) {
    validationErrors.push(`VIN must be 17 characters (received ${cleanVin.length}).`);
  }
  if (/[IOQ]/.test(cleanVin)) {
    validationErrors.push('VIN cannot contain letters I, O, or Q per ISO-3779.');
  }
  if (cleanVin.length > 0 && !/^[A-HJ-NPR-Z0-9]+$/.test(cleanVin)) {
    validationErrors.push('VIN must contain only standard alphanumeric characters (excluding I, O, Q).');
  }

  const isValidFormat = cleanVin.length === 17 && /^[A-HJ-NPR-Z0-9]{17}$/.test(cleanVin);
  if (!isValidFormat) {
    return {
      vin: cleanVin,
      isValid: false,
      isValidFormat: false,
      isCheckDigitValid: false,
      expectedCheckDigit: null,
      validationErrors,
      wmi: cleanVin.slice(0, 3) || null,
      vds: null,
      vis: null,
      plantRegion: 'Unknown',
      plantCode: null,
      modelYear: null,
      possibleModelYears: [],
      brand: null,
      manufacturer: null,
      country: null,
      matchedPresets: [],
      bestPreset: null,
    };
  }

  const expectedCheckDigit = computeIso3779CheckDigit(cleanVin);
  const isCheckDigitValid = cleanVin[8] === expectedCheckDigit;
  if (!isCheckDigitValid) {
    validationErrors.push(
      `ISO-3779 check digit mismatch at position 9 (found '${cleanVin[8]}', expected '${expectedCheckDigit}').`
    );
  }

  const wmi = cleanVin.slice(0, 3);
  const vds = cleanVin.slice(3, 9);
  const vis = cleanVin.slice(9, 17);
  const plantCode = cleanVin[10];
  const plantRegion = resolvePlantRegion(cleanVin[0]);
  const { modelYear, possibleModelYears } = resolveVinModelYear(cleanVin);

  const wmiEntry = WMI_MANUFACTURER_MAP[wmi] || null;
  const candidateBrands = wmiEntry
    ? [wmiEntry.brand, ...(wmiEntry.altBrands || [])]
    : [];
  const matchedPresets = matchPresetsByBrandAndYear(candidateBrands, modelYear);
  const bestPreset = matchedPresets[0] || null;

  return {
    vin: cleanVin,
    isValid: true,
    isValidFormat: true,
    isCheckDigitValid,
    expectedCheckDigit,
    validationErrors,
    wmi,
    vds,
    vis,
    plantRegion,
    plantCode,
    modelYear,
    possibleModelYears,
    brand: wmiEntry?.brand || null,
    manufacturer: wmiEntry?.manufacturer || null,
    country: wmiEntry?.country || null,
    matchedPresets,
    bestPreset,
  };
}

export async function fetchNhtsaVinAndRecalls(vinInput, options = {}) {
  const offline = decodeVinOfflineAndMatch(vinInput);
  const timeoutMs = clampFinite(options?.timeoutMs, 250, 15000, 4500);
  const fetchFn = typeof options?.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;

  if (!offline.isValidFormat || typeof fetchFn !== 'function') {
    return {
      ...offline,
      nhtsaData: null,
      recalls: [],
      onlineFetched: false,
      isOnlineFallback: true,
      error: !offline.isValidFormat ? 'Invalid VIN format' : 'Fetch API unavailable',
    };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller
    ? setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // ignore abort errors
        }
      }, timeoutMs)
    : null;

  try {
    const vpicUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/${encodeURIComponent(
      offline.vin
    )}?format=json`;
    const res = await fetchFn(vpicUrl, {
      method: 'GET',
      signal: controller ? controller.signal : undefined,
      headers: { Accept: 'application/json' },
    });

    if (!res || !res.ok) {
      throw new Error(`NHTSA vPIC HTTP ${res?.status || 'error'}`);
    }

    const payload = await res.json();
    const record = Array.isArray(payload?.Results) ? payload.Results[0] : null;
    if (!record) {
      throw new Error('Empty NHTSA vPIC result payload');
    }

    const make = String(record.Make || '').trim() || offline.brand;
    const model = String(record.Model || '').trim() || null;
    const parsedYear = Number(record.ModelYear);
    const resolvedYear =
      Number.isFinite(parsedYear) && parsedYear >= 1980 && parsedYear <= 2035
        ? parsedYear
        : offline.modelYear;

    const nhtsaData = {
      make,
      model,
      modelYear: resolvedYear,
      bodyClass: String(record.BodyClass || '').trim() || null,
      fuelTypePrimary: String(record.FuelTypePrimary || '').trim() || null,
      displacementL: String(record.DisplacementL || '').trim() || null,
      driveType: String(record.DriveType || '').trim() || null,
      plantCountry: String(record.PlantCountry || '').trim() || offline.country,
      trim: String(record.Trim || '').trim() || null,
    };

    // Optional recalls lookup when make/model/year are available
    let recalls = [];
    if (make && model && resolvedYear) {
      try {
        const recallUrl = `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(
          make
        )}&model=${encodeURIComponent(model)}&modelYear=${encodeURIComponent(resolvedYear)}`;
        const recallRes = await fetchFn(recallUrl, {
          method: 'GET',
          signal: controller ? controller.signal : undefined,
          headers: { Accept: 'application/json' },
        });
        if (recallRes && recallRes.ok) {
          const recallJson = await recallRes.json();
          if (Array.isArray(recallJson?.results)) {
            recalls = recallJson.results.slice(0, 15).map((r) => ({
              campaignNumber: r.NHTSACampaignNumber || r.campaignNumber || 'N/A',
              component: r.Component || r.component || 'General Safety',
              summary: r.Summary || r.summary || '',
              consequence: r.Consequence || r.consequence || '',
              remedy: r.Remedy || r.remedy || '',
            }));
          }
        }
      } catch {
        // Recalls endpoint failure degrades gracefully to empty list
        recalls = [];
      }
    }

    const refinedMatches = make
      ? matchPresetsByBrandAndYear([make, ...(offline.brand ? [offline.brand] : [])], resolvedYear, model || '')
      : offline.matchedPresets;

    return {
      ...offline,
      brand: make || offline.brand,
      modelYear: resolvedYear,
      country: nhtsaData.plantCountry || offline.country,
      matchedPresets: refinedMatches.length > 0 ? refinedMatches : offline.matchedPresets,
      bestPreset: (refinedMatches[0] || offline.bestPreset) ?? null,
      nhtsaData,
      recalls,
      onlineFetched: true,
      isOnlineFallback: false,
      error: null,
    };
  } catch (err) {
    return {
      ...offline,
      nhtsaData: null,
      recalls: [],
      onlineFetched: false,
      isOnlineFallback: true,
      error: err?.message || 'NHTSA lookup unavailable (offline fallback)',
    };
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}

// ============================================================================
// 5. SERVICE SINKING FUND FORECASTER (NEXT 30,000 MILES)
// ============================================================================

export function forecastServiceSinkingFund({
  vehicle = null,
  currentOdometerMiles,
  annualDistanceMiles = 12000,
  serviceLogs = [],
  completedMilestones = {},
} = {}) {
  const fallbackOdo = clampNonNegative(vehicle?.defaultOdometerMiles, 45000);
  const safeOdo = Math.round(
    currentOdometerMiles !== undefined && currentOdometerMiles !== null && currentOdometerMiles !== ''
      ? clampNonNegative(currentOdometerMiles, fallbackOdo)
      : fallbackOdo
  );
  const safeAnnualMiles = Math.round(clampFinite(annualDistanceMiles, 0, 100000, 12000));
  const wearFactor = clampFinite(vehicle?.maintenanceWearFactor, 0.5, 3.0, 1.0);

  const safeLogs = Array.isArray(serviceLogs) ? serviceLogs : [];
  const totalLoggedSpendUsd = Math.round(
    safeLogs.reduce((sum, entry) => sum + clampNonNegative(entry?.costUsd, 0), 0)
  );

  const completedMap =
    completedMilestones && typeof completedMilestones === 'object' ? completedMilestones : {};

  const windowEndMiles = safeOdo + 30000;
  const baseMilestones = getMilestonesForPowertrain(vehicle);
  const pType = resolvePowertrainType(vehicle || { powertrain: 'gasoline-turbo' });

  // Extend recurring 30,000-mile deep-maintenance checkpoints if odometer exceeds 150,000 mi
  const extendedMilestones = [...baseMilestones];
  if (windowEndMiles > 150000) {
    const startCycle = Math.max(180000, Math.ceil((safeOdo + 1) / 30000) * 30000);
    for (let m = startCycle; m <= windowEndMiles + 30000; m += 30000) {
      extendedMilestones.push({
        miles: m,
        title: `${m.toLocaleString('en-US')} mi High-Mileage Inspection & Fluid Renewal`,
        costRangeUsd: pType === 'EV' ? [450, 1100] : [650, 1450],
        category: 'Recurring High-Mileage Service',
        items: [
          {
            id: `${Math.round(m / 1000)}k-fluids`,
            name: 'Brake fluid, coolant & drivetrain fluid inspection/renewal',
            applicablePowertrains: [pType],
          },
          {
            id: `${Math.round(m / 1000)}k-chassis`,
            name: 'Suspension bushings, wheel bearings & brake hardware service',
            applicablePowertrains: [pType],
          },
        ],
      });
    }
  }

  const upcomingMilestones = [];
  for (const milestone of extendedMilestones) {
    if (milestone.miles < safeOdo || milestone.miles > windowEndMiles) continue;

    // Skip milestone if explicitly marked completed by mileage key
    if (completedMap[milestone.miles] === true || completedMap[String(milestone.miles)] === true) {
      continue;
    }

    const items = Array.isArray(milestone.items) ? milestone.items : [];
    const uncompletedItems = items.filter((item) => !completedMap[item.id]);
    if (items.length > 0 && uncompletedItems.length === 0) {
      continue;
    }

    const completionFraction = items.length > 0 ? uncompletedItems.length / items.length : 1;
    const minCost = Math.round(
      clampNonNegative(milestone.costRangeUsd?.[0], 150) * wearFactor * completionFraction
    );
    const maxCost = Math.max(
      minCost,
      Math.round(clampNonNegative(milestone.costRangeUsd?.[1], 450) * wearFactor * completionFraction)
    );
    const estimatedCostUsd = Math.round((minCost + maxCost) / 2);

    const mMilesRemaining = Math.max(0, Math.round(milestone.miles - safeOdo));
    const mMonthsRemaining =
      safeAnnualMiles > 0 ? Math.max(0, Math.round((mMilesRemaining / safeAnnualMiles) * 12)) : 0;

    upcomingMilestones.push({
      miles: milestone.miles,
      title: milestone.title,
      category: milestone.category,
      milesRemaining: mMilesRemaining,
      monthsRemaining: mMonthsRemaining,
      estimatedCostUsd,
      costRangeUsd: [minCost, maxCost],
      uncompletedItems: uncompletedItems.map((i) => ({ id: i.id, name: i.name })),
    });
  }

  const nextMilestone = upcomingMilestones[0] || null;
  const milesRemaining = nextMilestone ? nextMilestone.milesRemaining : 0;
  const monthsRemaining = nextMilestone ? nextMilestone.monthsRemaining : 0;

  const totalUpcomingCostUsd = Math.max(
    0,
    upcomingMilestones.reduce((sum, m) => sum + m.estimatedCostUsd, 0)
  );

  const horizonMonths =
    safeAnnualMiles > 0 ? Math.max(1, Math.round((30000 / safeAnnualMiles) * 12)) : 30;

  let recommendedMonthlySinkingFundUsd = 0;
  if (totalUpcomingCostUsd > 0) {
    const windowMonthlyAvg = Math.round(totalUpcomingCostUsd / horizonMonths);
    const nextMonthlyTarget = nextMilestone
      ? safeAnnualMiles > 0
        ? Math.round(
            nextMilestone.estimatedCostUsd /
              Math.max(1, nextMilestone.monthsRemaining > 0 ? nextMilestone.monthsRemaining : 1)
          )
        : Math.round(nextMilestone.estimatedCostUsd / horizonMonths)
      : 0;
    recommendedMonthlySinkingFundUsd = Math.max(0, Math.max(windowMonthlyAvg, nextMonthlyTarget));
  }

  return {
    currentOdometerMiles: safeOdo,
    annualDistanceMiles: safeAnnualMiles,
    forecastWindowMiles: 30000,
    horizonMonths,
    upcomingMilestones,
    nextMilestone,
    milesRemaining,
    monthsRemaining,
    totalUpcomingCostUsd,
    totalLoggedSpendUsd,
    recommendedMonthlySinkingFundUsd,
  };
}
