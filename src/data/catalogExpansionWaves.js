/**
 * DriveLedger v3.0 | Phase 3 Catalog Scaling & Phased Batch-Wave Governance (179 -> 500+ Models)
 *
 * Implements the D3/7.3.3 phased catalog expansion architecture:
 * - Stages high-volume 2010-2024 US, UK, and EU used-vehicle engine variants with full engine-code
 *   fault watchpoints, regional market tags, and 10-year residual curves.
 * - Releases new programmatic URLs strictly in controlled 150-300 URL weekly sitemap waves
 *   (`MIN_WAVE_URLS = 150`, `MAX_WAVE_URLS = 300`) after passing the `score >= 70` Quality Gate,
 *   preventing Google Helpful-Content crawl-budget shock while scaling past 500+ engine dossiers.
 */

import { VEHICLE_PRESETS, hydrateVehiclePreset } from './vehiclePresets.js';
import { resolvePresetMarkets, buildRegionalPath } from './regionalMarkets.js';
import { QUALITY_GATE_MIN_SCORE, evaluateQuarterlyKillRule } from '../config/seoIndexingConfig.js';

export const MIN_WEEKLY_WAVE_URLS = 150;
export const MAX_WEEKLY_WAVE_URLS = 300;
export const TARGET_CATALOG_SCALE_MODELS = 500;

const RAW_EXPANSION_ENGINE_VARIANTS = [
  // ==================== WAVE 2: HIGH-VOLUME US / UK / EU USED WORKHORSES ====================
  {
    id: 'honda-civic-x-15-vtec-turbo',
    batchWave: 2,
    name: 'Honda Civic Mk10 1.5 VTEC Turbo L15B7 (182 HP)',
    shortName: 'Honda Civic 1.5T L15B7',
    brand: 'Honda',
    modelName: 'Civic',
    engineCode: 'L15B7 1.5L VTEC Turbo GDI',
    powerHp: 182,
    fuelType: 'Gasoline',
    year: 2019,
    bodyType: 'hatchback',
    powertrain: 'gasoline-turbo',
    purchasePriceUsd: 21400,
    defaultOdometerMiles: 56000,
    annualDistanceMiles: 12000,
    mpgUs: 36.0,
    annualInsuranceUsd: 1260,
    baseAnnualMaintenanceUsd: 640,
    maintenanceWearFactor: 1.02,
    criticalDefectTag: 'OIL DILUTION / AC CONDENSER LEAK',
    knownRiskNotes:
      'Short cold-weather urban trips cause crankcase fuel dilution on early L15B7 calibrations; AC condenser refrigerant leaks covered under extended bulletin.',
    commonObdCodes: ['P0172', 'P0299', 'P0420'],
  },
  {
    id: 'toyota-yaris-xp210-15-hybrid',
    batchWave: 2,
    name: 'Toyota Yaris Mk4 1.5 Hybrid Dynamic Force M15A-FXE',
    shortName: 'Toyota Yaris 1.5 Hybrid',
    brand: 'Toyota',
    modelName: 'Yaris',
    engineCode: 'M15A-FXE 1.5L e-CVT Hybrid',
    powerHp: 116,
    fuelType: 'Hybrid',
    year: 2021,
    bodyType: 'hatchback',
    powertrain: 'hybrid',
    markets: ['UK', 'EU'],
    primaryRegion: 'UK',
    purchasePriceUsd: 20800,
    defaultOdometerMiles: 38000,
    annualDistanceMiles: 10500,
    mpgUs: 58.5,
    annualInsuranceUsd: 980,
    baseAnnualMaintenanceUsd: 510,
    maintenanceWearFactor: 0.82,
    criticalDefectTag: '12V AUX BATTERY DRAIN / EGR COOLER',
    knownRiskNotes:
      'Small 12V auxiliary battery discharges if parked 2+ weeks; clean HV battery cooling intake filter under rear bench seat annually.',
    commonObdCodes: ['P0A80', 'P0401', 'P0171'],
  },
  {
    id: 'chevrolet-silverado-1500-53-l84',
    batchWave: 2,
    name: 'Chevrolet Silverado 1500 5.3L EcoTec3 V8 L84 (355 HP)',
    shortName: 'Silverado 1500 5.3 V8',
    brand: 'Chevrolet',
    modelName: 'Silverado 1500',
    engineCode: 'L84 5.3L V8 Dynamic Fuel Mgmt',
    powerHp: 355,
    fuelType: 'Gasoline',
    year: 2020,
    bodyType: 'truck',
    powertrain: 'gasoline-na',
    markets: ['US'],
    primaryRegion: 'US',
    purchasePriceUsd: 34900,
    defaultOdometerMiles: 64000,
    annualDistanceMiles: 14500,
    mpgUs: 19.0,
    annualInsuranceUsd: 1580,
    baseAnnualMaintenanceUsd: 960,
    maintenanceWearFactor: 1.24,
    criticalDefectTag: 'DFM HYDRAULIC LIFTER COLLAPSE / 8L90 SHUDDER',
    knownRiskNotes:
      'Dynamic Fuel Management (DFM) valve lifter collapse causes top-end tick and misfires (P0300); 8-speed torque converter shudder requires Mobil 1 Synthetic LV ATF HP flush.',
    commonObdCodes: ['P0300', 'P0700', 'P0420'],
  },
  {
    id: 'subaru-outback-bt-25i-fb25',
    batchWave: 2,
    name: 'Subaru Outback 2.5i Boxer FB25D Lineartronic AWD',
    shortName: 'Subaru Outback 2.5i AWD',
    brand: 'Subaru',
    modelName: 'Outback',
    engineCode: 'FB25D 2.5L Direct-Injection Boxer',
    powerHp: 182,
    fuelType: 'Gasoline',
    year: 2021,
    bodyType: 'wagon',
    powertrain: 'gasoline-na',
    markets: ['US', 'UK', 'EU'],
    primaryRegion: 'US',
    purchasePriceUsd: 27400,
    defaultOdometerMiles: 49000,
    annualDistanceMiles: 13500,
    mpgUs: 29.0,
    annualInsuranceUsd: 1290,
    baseAnnualMaintenanceUsd: 790,
    maintenanceWearFactor: 1.08,
    criticalDefectTag: 'THERMO CONTROL VALVE / TR580 CVT FLUID',
    knownRiskNotes:
      'Plastic Thermo Control Valve (TCV) housing fails open triggering P0128; change Lineartronic CVT fluid every 50k miles despite lifetime claims.',
    commonObdCodes: ['P0128', 'P0700', 'P0420'],
  },
  {
    id: 'nissan-qashqai-j11b-13-digt',
    batchWave: 2,
    name: 'Nissan Qashqai J11b 1.3 DIG-T HR13DDT (140 HP)',
    shortName: 'Nissan Qashqai 1.3 DIG-T',
    brand: 'Nissan',
    modelName: 'Qashqai',
    engineCode: 'HR13DDT / M282 1.3L Turbo',
    powerHp: 140,
    fuelType: 'Gasoline',
    year: 2020,
    bodyType: 'suv',
    powertrain: 'gasoline-turbo',
    markets: ['UK', 'EU'],
    primaryRegion: 'UK',
    purchasePriceUsd: 19200,
    defaultOdometerMiles: 46000,
    annualDistanceMiles: 11000,
    mpgUs: 41.0,
    annualInsuranceUsd: 1090,
    baseAnnualMaintenanceUsd: 720,
    maintenanceWearFactor: 1.11,
    criticalDefectTag: 'THERMOSTAT HOUSING CRACK / BORE COATING',
    knownRiskNotes:
      'Plastic thermostat housing seams weep coolant unnoticed causing rapid head warp; verify coolant level cold and check bore compression.',
    commonObdCodes: ['P0128', 'P0300', 'P0299'],
  },
  {
    id: 'opel-corsa-f-50kwh-electric',
    batchWave: 2,
    name: 'Opel / Vauxhall Corsa-e 50 kWh Electric (136 HP)',
    shortName: 'Opel Corsa-e 50 kWh',
    brand: 'Opel',
    modelName: 'Corsa-e',
    engineCode: 'e-CMP 50 kWh NMC + 100 kW Motor',
    powerHp: 136,
    fuelType: 'Electric',
    isEv: true,
    year: 2021,
    bodyType: 'hatchback',
    powertrain: 'ev',
    markets: ['EU', 'UK'],
    primaryRegion: 'EU',
    purchasePriceUsd: 18600,
    defaultOdometerMiles: 34000,
    annualDistanceMiles: 10500,
    mpgUs: 112.0,
    annualInsuranceUsd: 1120,
    baseAnnualMaintenanceUsd: 460,
    maintenanceWearFactor: 0.89,
    criticalDefectTag: '11KW MAHLE OBC FAILURE / AC COMPRESSOR',
    knownRiskNotes:
      'Early 3-phase 11 kW onboard chargers (OBC) fail on AC wallboxes; air-conditioning scroll compressor faults disable HV battery fast-charge thermal cooling.',
    commonObdCodes: ['U0100', 'P0A80', 'P0128'],
  },
  {
    id: 'dacia-duster-hm-15-bluedci',
    batchWave: 2,
    name: 'Dacia Duster II 1.5 Blue dCi K9K Gen8 (115 HP)',
    shortName: 'Dacia Duster 1.5 Blue dCi',
    brand: 'Dacia',
    modelName: 'Duster',
    engineCode: 'K9K 872 1.5L Blue dCi SCR',
    powerHp: 115,
    fuelType: 'Diesel',
    year: 2021,
    bodyType: 'suv',
    powertrain: 'diesel',
    markets: ['EU', 'UK'],
    primaryRegion: 'EU',
    purchasePriceUsd: 17900,
    defaultOdometerMiles: 52000,
    annualDistanceMiles: 13500,
    mpgUs: 48.0,
    annualInsuranceUsd: 980,
    baseAnnualMaintenanceUsd: 680,
    maintenanceWearFactor: 1.07,
    criticalDefectTag: 'ADBLUE PUMP MODULE / TIMING BELT 90K',
    knownRiskNotes:
      'Proven cast-iron K9K block, but Euro 6d-Temp AdBlue SCR tank heater/pump crystalizes and dry timing belt + water pump must be renewed on strict 5-yr schedule.',
    commonObdCodes: ['P20EE', 'P2002', 'P0401'],
  },
  {
    id: 'mazda-3-bp-20-skyactiv-g',
    batchWave: 2,
    name: 'Mazda3 BP 2.0L Skyactiv-G M-Hybrid PE-VPS (150 HP)',
    shortName: 'Mazda3 2.0 Skyactiv-G',
    brand: 'Mazda',
    modelName: 'Mazda3',
    engineCode: 'PE-VPS 2.0L Naturally Aspirated',
    powerHp: 150,
    fuelType: 'Gasoline',
    year: 2021,
    bodyType: 'hatchback',
    powertrain: 'gasoline-na',
    markets: ['US', 'UK', 'EU'],
    primaryRegion: 'US',
    purchasePriceUsd: 22600,
    defaultOdometerMiles: 41000,
    annualDistanceMiles: 12000,
    mpgUs: 37.5,
    annualInsuranceUsd: 1190,
    baseAnnualMaintenanceUsd: 560,
    maintenanceWearFactor: 0.86,
    criticalDefectTag: 'FOLDING MIRROR ACTUATOR / GDI VALVE CARBON',
    knownRiskNotes:
      'No turbocharger and no CVT—exceptionally durable 6-speed automatic and chain-driven NA block; watch only for minor intake valve carbon past 95k mi.',
    commonObdCodes: ['P0300', 'P0171', 'P0128'],
  },

  // ==================== WAVE 3: EXTENDED FLEET, SUV & EV VARIANTS ====================
  {
    id: 'ford-ranger-t6-20-ecoblue-biturbo',
    batchWave: 3,
    name: 'Ford Ranger Wildtrak 2.0 EcoBlue Bi-Turbo YN2X (213 HP)',
    shortName: 'Ford Ranger 2.0 Bi-Turbo',
    brand: 'Ford',
    modelName: 'Ranger',
    engineCode: 'YN2X 2.0L EcoBlue Bi-Turbo',
    powerHp: 213,
    fuelType: 'Diesel',
    year: 2021,
    bodyType: 'truck',
    powertrain: 'diesel',
    markets: ['UK', 'EU'],
    primaryRegion: 'UK',
    purchasePriceUsd: 29800,
    defaultOdometerMiles: 58000,
    annualDistanceMiles: 15000,
    mpgUs: 30.5,
    annualInsuranceUsd: 1480,
    baseAnnualMaintenanceUsd: 1140,
    maintenanceWearFactor: 1.36,
    criticalDefectTag: 'WET TIMING BELT 100K / 10R80 VALVE BODY',
    knownRiskNotes:
      'Belt-in-oil timing and oil-pump belt sheds rubber fibres into oil pickup strainer if oil changes exceed 9k miles; renew wet belt early at 80k-90k miles.',
    commonObdCodes: ['P0016', 'P2002', 'P0700'],
  },
  {
    id: 'volvo-xc40-recharge-p8-twin',
    batchWave: 3,
    name: 'Volvo XC40 Recharge Twin Motor 78 kWh AWD (408 HP)',
    shortName: 'Volvo XC40 Recharge Twin',
    brand: 'Volvo',
    modelName: 'XC40 Recharge',
    engineCode: 'CMA Dual-Motor 78 kWh NMC',
    powerHp: 408,
    fuelType: 'Electric',
    isEv: true,
    year: 2022,
    bodyType: 'suv',
    powertrain: 'ev',
    markets: ['US', 'UK', 'EU'],
    primaryRegion: 'EU',
    purchasePriceUsd: 33400,
    defaultOdometerMiles: 31000,
    annualDistanceMiles: 11500,
    mpgUs: 85.0,
    annualInsuranceUsd: 1520,
    baseAnnualMaintenanceUsd: 540,
    maintenanceWearFactor: 0.94,
    criticalDefectTag: 'FRONT DRIVE SHAFT VIBRATION / TCAM MODULE',
    knownRiskNotes:
      'High instant torque accelerates front half-shaft CV joint vibration under hard acceleration; verify TCAM telematics firmware update and tyre inner wear.',
    commonObdCodes: ['U0100', 'P0A80'],
  },
  {
    id: 'audi-q5-fy-40-tdi-quattro',
    batchWave: 3,
    name: 'Audi Q5 40 TDI Quattro S-Tronic EA288 evo (204 HP)',
    shortName: 'Audi Q5 40 TDI Quattro',
    brand: 'Audi',
    modelName: 'Q5',
    engineCode: 'DTBA EA288 evo 2.0L TDI MHEV',
    powerHp: 204,
    fuelType: 'Diesel',
    year: 2021,
    bodyType: 'suv',
    powertrain: 'diesel',
    markets: ['EU', 'UK'],
    primaryRegion: 'EU',
    purchasePriceUsd: 36900,
    defaultOdometerMiles: 54000,
    annualDistanceMiles: 15000,
    mpgUs: 39.5,
    annualInsuranceUsd: 1560,
    baseAnnualMaintenanceUsd: 1090,
    maintenanceWearFactor: 1.26,
    criticalDefectTag: 'DL382 S-TRONIC MECHATRONIC / ADBLUE MODULE',
    knownRiskNotes:
      '7-speed DL382 wet-clutch S-Tronic demands strict 38k-mile ATF & MTF service; AdBlue SCR tank level ultrasonic sensor faults trigger restart countdown.',
    commonObdCodes: ['P0700', 'P20EE', 'P2002'],
  },
  {
    id: 'jeep-grand-cherokee-wk2-36-pentastar',
    batchWave: 3,
    name: 'Jeep Grand Cherokee 3.6L Pentastar V6 ERC (295 HP)',
    shortName: 'Grand Cherokee 3.6 V6',
    brand: 'Jeep',
    modelName: 'Grand Cherokee',
    engineCode: 'ERC 3.6L Pentastar V6 VVL',
    powerHp: 295,
    fuelType: 'Gasoline',
    year: 2020,
    bodyType: 'suv',
    powertrain: 'gasoline-na',
    markets: ['US', 'EU'],
    primaryRegion: 'US',
    purchasePriceUsd: 26800,
    defaultOdometerMiles: 62000,
    annualDistanceMiles: 13500,
    mpgUs: 21.5,
    annualInsuranceUsd: 1460,
    baseAnnualMaintenanceUsd: 920,
    maintenanceWearFactor: 1.19,
    criticalDefectTag: 'OIL FILTER HOUSING COOLER LEAK / ROCKER TICK',
    knownRiskNotes:
      'Plastic valley oil filter/cooler housing warps and pools oil atop block (upgrade to cast aluminum housing); listen for roller rocker needle bearing tick at idle.',
    commonObdCodes: ['P0300', 'P0128', 'P0455'],
  },
];

function hydrateExpansionPreset(raw) {
  const hydrated = hydrateVehiclePreset(raw);
  const resolved = resolvePresetMarkets(hydrated);
  const markets = Array.isArray(raw.markets) && raw.markets.length > 0 ? raw.markets : resolved.markets;
  const primaryRegion = raw.primaryRegion || resolved.primaryRegion;
  return {
    ...hydrated,
    batchWave: raw.batchWave || 2,
    markets,
    primaryRegion,
  };
}

export const CATALOG_EXPANSION_PRESETS = Object.freeze(
  RAW_EXPANSION_ENGINE_VARIANTS.map((item) => hydrateExpansionPreset(item))
);

/**
 * Returns the combined active + staged catalog up to `maxWave` (`1` = 179 core presets,
 * `2+` = includes staged Wave 2/3 expansion models), deduplicated by preset `id`.
 */
export function getExpandedCatalogForWave(maxWave = 2) {
  const seen = new Set(VEHICLE_PRESETS.map((p) => p.id));
  const combined = [...VEHICLE_PRESETS];
  for (const exp of CATALOG_EXPANSION_PRESETS) {
    if ((exp.batchWave || 2) <= maxWave && !seen.has(exp.id)) {
      seen.add(exp.id);
      combined.push(exp);
    }
  }
  return combined;
}

/**
 * Plans quality-gated weekly sitemap release waves (`150-300 URLs/wave`) across `/us`, `/uk`, and `/eu`
 * and applies the 90-day 0-impression Kill Rule to any underperforming existing routes.
 */
export function planWeeklySitemapReleaseWaves({
  candidatePresets = CATALOG_EXPANSION_PRESETS,
  targetWaveSize = 220,
  searchConsoleTelemetry = [],
} = {}) {
  const clampedTarget = Math.max(
    MIN_WEEKLY_WAVE_URLS,
    Math.min(MAX_WEEKLY_WAVE_URLS, Number(targetWaveSize) || 220)
  );

  // 1. Score and qualify candidate URLs (TCO dossier + regional PPI checklist + top compatible OBD dossiers)
  const qualifiedUrls = [];
  for (const preset of candidatePresets) {
    const hasEngineCode = Boolean(preset.engineCode && preset.engineCode.trim().length >= 3);
    const hasRiskNotes = Boolean(preset.knownRiskNotes && preset.knownRiskNotes.trim().length >= 35);
    const hasObd = Array.isArray(preset.commonObdCodes) && preset.commonObdCodes.length >= 1;
    const score = (hasEngineCode ? 35 : 0) + (hasRiskNotes ? 40 : 0) + (hasObd ? 25 : 0);

    if (score < QUALITY_GATE_MIN_SCORE) continue;

    for (const region of preset.markets || ['US']) {
      qualifiedUrls.push({
        urlPath: buildRegionalPath(`/tco/${preset.id}`, region),
        presetId: preset.id,
        region,
        qualityScore: score,
      });
      qualifiedUrls.push({
        urlPath: buildRegionalPath(`/checklist/${preset.id}`, region),
        presetId: preset.id,
        region,
        qualityScore: score,
      });
      for (const code of (preset.commonObdCodes || []).slice(0, 2)) {
        qualifiedUrls.push({
          urlPath: buildRegionalPath(`/obd/${preset.id}/${String(code).toLowerCase()}`, region),
          presetId: preset.id,
          region,
          qualityScore: score,
        });
      }
    }
  }

  // 2. Partition into strict <= MAX_WEEKLY_WAVE_URLS waves
  const waves = [];
  for (let idx = 0; idx < qualifiedUrls.length; idx += clampedTarget) {
    const slice = qualifiedUrls.slice(idx, idx + clampedTarget);
    waves.push({
      waveNumber: waves.length + 2, // Wave 1 is already live
      urlCount: slice.length,
      withinSafeBudget: slice.length <= MAX_WEEKLY_WAVE_URLS,
      urls: slice,
    });
  }

  // 3. Evaluate 90-day 0-impression Kill Rule on existing Search Console telemetry rows
  const killRuleActions = (Array.isArray(searchConsoleTelemetry) ? searchConsoleTelemetry : []).map(
    (row) => ({
      urlPath: row.urlPath,
      ...evaluateQuarterlyKillRule({
        impressions90d: row.impressions90d,
        ageDays: row.ageDays,
        parentPath: row.parentPath || null,
      }),
    })
  );

  return {
    currentWave1Models: VEHICLE_PRESETS.length,
    stagedExpansionModels: candidatePresets.length,
    targetScaleModels: TARGET_CATALOG_SCALE_MODELS,
    waveBudgetRange: [MIN_WEEKLY_WAVE_URLS, MAX_WEEKLY_WAVE_URLS],
    totalQualifiedExpansionUrls: qualifiedUrls.length,
    waves,
    killRuleActions,
  };
}
