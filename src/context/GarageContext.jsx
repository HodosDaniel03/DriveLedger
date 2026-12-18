import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  VEHICLE_PRESETS,
  hydrateVehiclePreset,
  resolvePowertrainType,
} from '../data/vehiclePresets.js';

export const GARAGE_STORAGE_KEY = 'shiftmetric_garage_v1';
export const GARAGE_CLOUD_SESSION_KEY = 'driveledger_cloud_session_v3';

/**
 * Maps individual milestone checklist item IDs to their corresponding
 * Powertrain Telemetry Dossier component ID, risk reserve credit ($ USD),
 * and reliability score bonus (+pts).
 */
export const MILESTONE_IMPACT_MAP = {
  '15k-oil': { creditUsd: 85, bonusPts: 2, componentId: null, major: false, label: 'Oil & Filter Service' },
  '15k-tires': { creditUsd: 40, bonusPts: 1, componentId: null, major: false, label: 'Tire Balance Check' },
  '15k-brakes': { creditUsd: 55, bonusPts: 1, componentId: 'suspension-brakes-chassis', major: false, label: 'Brake Inspection' },
  '15k-fluids': { creditUsd: 35, bonusPts: 1, componentId: null, major: false, label: 'Fluid Top-Off' },
  '30k-brake-fluid': { creditUsd: 140, bonusPts: 2, componentId: 'suspension-brakes-chassis', major: true, label: 'DOT 4/5.1 Hydraulic Flush' },
  '30k-air-filters': { creditUsd: 65, bonusPts: 1, componentId: null, major: false, label: 'Intake & Cabin Filtration' },
  '30k-battery': { creditUsd: 50, bonusPts: 1, componentId: null, major: false, label: '12V AGM Conductance Test' },
  '30k-suspension': { creditUsd: 160, bonusPts: 2, componentId: 'suspension-brakes-chassis', major: false, label: 'Chassis & Ball Joint Check' },
  '60k-plugs': { creditUsd: 190, bonusPts: 3, componentId: 'gdi-intake-pcv-ignition', major: true, label: 'Spark Plugs / Fuel Filter' },
  '60k-transmission': { creditUsd: 420, bonusPts: 6, componentId: 'drivetrain-dmf-dsg', major: true, label: 'DSG / ATF Fluid & Filter' },
  '60k-coolant': { creditUsd: 150, bonusPts: 2, componentId: 'hv-battery-thermal-loop', major: true, label: 'Coolant Acidity & Loop Check' },
  '60k-belts': { creditUsd: 130, bonusPts: 2, componentId: 'timing-assembly', major: false, label: 'Auxiliary Belt & Tensioner' },
  '90k-timing': { creditUsd: 620, bonusPts: 8, componentId: 'timing-assembly', major: true, label: 'Timing Belt & Water Pump' },
  '90k-differential': { creditUsd: 210, bonusPts: 3, componentId: 'drivetrain-dmf-dsg', major: true, label: 'Differential / Transfer Oil' },
  '90k-cooling-hoses': { creditUsd: 180, bonusPts: 2, componentId: 'hv-battery-thermal-loop', major: false, label: 'Thermostat & Cooling Hoses' },
  '90k-rotors': { creditUsd: 340, bonusPts: 4, componentId: 'suspension-brakes-chassis', major: true, label: 'Brake Rotors & Pads Renewal' },
  '120k-o2': { creditUsd: 160, bonusPts: 2, componentId: 'dpf-egr-scr-injectors', major: false, label: 'Upstream Lambda Sensor' },
  '120k-dpf': { creditUsd: 540, bonusPts: 7, componentId: 'dpf-egr-scr-injectors', major: true, label: 'DPF Ash & Regen Service' },
  '120k-pcv': { creditUsd: 260, bonusPts: 4, componentId: 'gdi-intake-pcv-ignition', major: true, label: 'PCV Diaphragm / Oil Separator' },
  '120k-shocks': { creditUsd: 310, bonusPts: 4, componentId: 'suspension-brakes-chassis', major: true, label: 'Dampers & Strut Mounts' },
  '150k-trans-flush': { creditUsd: 480, bonusPts: 6, componentId: 'drivetrain-dmf-dsg', major: true, label: 'Full Torque Converter Exchange' },
  '150k-carbon': { creditUsd: 390, bonusPts: 5, componentId: 'gdi-intake-pcv-ignition', major: true, label: 'GDI Intake Walnut Decoke' },
  '150k-fuel-pump': { creditUsd: 460, bonusPts: 6, componentId: 'hpfp-turbo-vnt', major: true, label: 'HPFP Follower & Seal Renewal' },
  '150k-chassis': { creditUsd: 280, bonusPts: 3, componentId: 'suspension-brakes-chassis', major: false, label: 'Subframe & Motor Mounts' },
};

/**
 * Maps major milestone items to the primary component ID they satisfy in the Risk Matrix
 */
export const COMPONENT_MILESTONE_TRIGGERS = {
  'timing-assembly': ['90k-timing'],
  'drivetrain-dmf-dsg': ['60k-transmission', '150k-trans-flush'],
  'dpf-egr-scr-injectors': ['120k-dpf'],
  'hpfp-turbo-vnt': ['150k-fuel-pump'],
  'suspension-brakes-chassis': ['30k-brake-fluid', '90k-rotors', '120k-shocks'],
  'hv-battery-thermal-loop': ['60k-coolant', '90k-cooling-hoses'],
  'gdi-intake-pcv-ignition': ['120k-pcv', '150k-carbon'],
  // EV Component Triggers (supports checklist item IDs and milestone interval triggers)
  'ev-battery-soh': ['90k-ev-soh', '150k-ev-pack-integrity', 'ev-mile-60k', 'ev-mile-120k'],
  'ev-obc-iccu': ['90k-ev-obc-iccu', '150k-ev-power-electronics', 'ev-mile-60k', 'ev-mile-120k'],
  'ev-thermal-heatpump': ['60k-ev-coolant', '90k-ev-valve-actuator', '120k-ev-chiller-flush', 'ev-mile-30k', 'ev-mile-60k', 'ev-mile-90k', 'ev-mile-120k'],
  'ev-reduction-gear': ['60k-ev-reduction-oil', '150k-ev-drive-unit-seals', 'ev-mile-60k', 'ev-mile-120k'],
  'ev-curb-suspension': ['30k-ev-suspension', '120k-ev-subframe-mounts', '120k-ev-shocks', '150k-ev-chassis-refresh', 'ev-mile-30k', 'ev-mile-60k', 'ev-mile-90k', 'ev-mile-120k', 'ev-mile-150k'],
  'ev-torque-tires': ['15k-ev-tires', 'ev-mile-15k', 'ev-mile-30k', 'ev-mile-60k'],
  'ev-regen-brake-corrosion': ['15k-ev-brakes', '30k-ev-brake-fluid', '60k-ev-rotor-rust', '90k-ev-rotors', 'ev-mile-15k', 'ev-mile-30k', 'ev-mile-60k', 'ev-mile-90k', 'ev-mile-120k', 'ev-mile-150k'],
};

/**
 * Resolves a preset ID against the built-in VEHICLE_PRESETS catalog first,
 * then against user-created customVehicles.
 */
export function resolveVehiclePreset(presetId, customVehicles = []) {
  if (!presetId || typeof presetId !== 'string') return null;
  const trimmed = presetId.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  const builtIn =
    VEHICLE_PRESETS.find((p) => p.id === trimmed) ||
    VEHICLE_PRESETS.find((p) => p.id.toLowerCase() === lower);
  if (builtIn) return builtIn;

  if (Array.isArray(customVehicles) && customVehicles.length > 0) {
    const custom =
      customVehicles.find((p) => p && p.id === trimmed) ||
      customVehicles.find((p) => p && typeof p.id === 'string' && p.id.toLowerCase() === lower);
    if (custom) return custom;
  }

  return null;
}

/**
 * Parses ?garage= query parameter into structured saved vehicle entries.
 * Skips unrecognized or invalid preset IDs.
 */
export function parseGarageParam(rawParam) {
  if (!rawParam || typeof rawParam !== 'string') return [];
  const entries = rawParam.split(',');
  const parsed = [];
  const seenPresetIds = new Set();

  for (const entry of entries) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(':');
    const presetId = parts[0]?.trim().toLowerCase();
    if (!presetId || seenPresetIds.has(presetId)) continue;

    const preset = VEHICLE_PRESETS.find((p) => p.id.toLowerCase() === presetId);
    if (!preset) continue;

    seenPresetIds.add(presetId);

    let purchasePriceUsd = preset.purchasePriceUsd;
    if (parts.length > 1) {
      const parsedPrice = Number(parts[1]);
      if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
        purchasePriceUsd = Math.round(parsedPrice);
      }
    }

    let odometerMiles = preset.defaultOdometerMiles;
    if (parts.length > 2) {
      const parsedMiles = Number(parts[2]);
      if (Number.isFinite(parsedMiles) && parsedMiles >= 0) {
        odometerMiles = Math.round(parsedMiles);
      }
    }

    parsed.push({
      presetId: preset.id,
      name: preset.name,
      odometerMiles,
      purchasePriceUsd,
      scheduleMode: 'preventative',
      completedCount: 0,
      savedAt: new Date().toISOString(),
    });
  }

  return parsed;
}

/**
 * Merges newly parsed garage vehicles into existing savedVehicles with deduplication.
 */
export function mergeGarageVehicles(existingVehicles = [], incomingVehicles = []) {
  if (!Array.isArray(incomingVehicles) || incomingVehicles.length === 0) {
    return Array.isArray(existingVehicles) ? [...existingVehicles] : [];
  }
  const merged = Array.isArray(existingVehicles) ? [...existingVehicles] : [];
  for (const inc of incomingVehicles) {
    const existingIndex = merged.findIndex((v) => v.presetId === inc.presetId);
    if (existingIndex >= 0) {
      merged[existingIndex] = {
        ...merged[existingIndex],
        purchasePriceUsd: inc.purchasePriceUsd || merged[existingIndex].purchasePriceUsd,
        odometerMiles: inc.odometerMiles || merged[existingIndex].odometerMiles,
      };
    } else {
      merged.push(inc);
    }
  }
  return merged;
}

/**
 * Extracts garage parameter string from window.location or arbitrary URL safely.
 */
export function extractGarageParamFromUrl(customUrl) {
  try {
    if (customUrl) {
      const search = customUrl.includes('?') ? customUrl.split('?')[1]?.split('#')[0] : customUrl;
      const params = new URLSearchParams(search);
      return params.get('garage');
    }
    if (typeof window !== 'undefined' && window.location) {
      if (window.location.search) {
        const params = new URLSearchParams(window.location.search);
        const val = params.get('garage');
        if (val) return val;
      }
      if (window.location.hash && window.location.hash.includes('?')) {
        const hashQuery = window.location.hash.split('?')[1];
        const params = new URLSearchParams(hashQuery);
        const val = params.get('garage');
        if (val) return val;
      }
    }
  } catch {
    // Ignore in SSR / restricted environments
  }
  return null;
}

/**
 * Generates full shareable URL containing ?garage=...
 */
export function getShareableGarageUrl(savedVehicles = [], baseUrl) {
  let origin = 'https://mydriveledger.com';
  let pathname = '/';
  if (baseUrl) {
    try {
      const u = new URL(baseUrl, 'https://mydriveledger.com');
      origin = u.origin;
      pathname = u.pathname;
    } catch {}
  } else if (typeof window !== 'undefined' && window.location) {
    origin = window.location.origin || 'https://mydriveledger.com';
    pathname = window.location.pathname || '/';
  }

  if (!Array.isArray(savedVehicles) || savedVehicles.length === 0) {
    return `${origin}${pathname}`;
  }

  const tokens = savedVehicles
    .filter((v) => v && (v.presetId || v.id))
    .map((v) => {
      const id = (v.presetId || v.id).trim().toLowerCase();
      const price = Math.round(Number(v.purchasePriceUsd) || 0);
      const miles = Math.round(Number(v.odometerMiles) || 0);
      return `${id}:${price}:${miles}`;
    });

  if (tokens.length === 0) {
    return `${origin}${pathname}`;
  }

  return `${origin}${pathname}?garage=${tokens.join(',')}`;
}

const DEFAULT_GARAGE_STATE = {
  selectedPresetId: null,
  completedMilestonesByPreset: {},
  servicedComponentsByPreset: {},
  savedVehicles: [],
  activeOverridesByPreset: {},
  customVehicles: [],
  serviceLogsByPreset: {},
  ppiNotesByPreset: {},
  remindersByPreset: {},
};

const FUEL_TYPE_BY_POWERTRAIN = {
  EV: 'Electric',
  PHEV: 'Plug-In Hybrid',
  HEV: 'Hybrid',
  ICE_DIESEL: 'Diesel',
  ICE_PETROL: 'Gasoline',
};

const POWERTRAIN_SLUG_BY_TYPE = {
  EV: 'ev',
  PHEV: 'phev',
  HEV: 'hybrid',
  ICE_DIESEL: 'diesel',
  ICE_PETROL: 'gasoline-turbo',
};

function sanitizePositiveNumber(val, fallback, min = 0) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < min) return fallback;
  return num;
}

function slugifyIdPart(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

/**
 * Normalizes a custom vehicle specification into a full CustomVehiclePreset
 * compatible with VEHICLE_PRESETS entries.
 */
function normalizeCustomVehicleSpec(spec = {}) {
  const brand = String(spec.brand || spec.make || 'Custom').trim() || 'Custom';
  const modelName = String(spec.modelName || spec.model || 'Vehicle').trim() || 'Vehicle';
  const year = Math.round(
    Math.min(2035, Math.max(1950, sanitizePositiveNumber(spec.year, 2022, 1950)))
  );

  const resolvedType = resolvePowertrainType(spec);
  const isEv = Boolean(spec.isEv) || resolvedType === 'EV';
  const powertrainType = isEv ? 'EV' : resolvedType;
  const fuelType =
    typeof spec.fuelType === 'string' && spec.fuelType.trim()
      ? spec.fuelType.trim()
      : FUEL_TYPE_BY_POWERTRAIN[powertrainType] || 'Gasoline';
  const powertrain =
    typeof spec.powertrain === 'string' &&
    ['ev', 'phev', 'hybrid', 'diesel', 'gasoline-turbo', 'gasoline-na'].includes(
      spec.powertrain.trim().toLowerCase()
    )
      ? spec.powertrain.trim().toLowerCase()
      : POWERTRAIN_SLUG_BY_TYPE[powertrainType] || 'gasoline-turbo';

  const bodyTypeRaw = String(spec.bodyType || spec.bodyStyle || 'sedan').trim().toLowerCase();
  const bodyType = ['sedan', 'suv', 'hatchback', 'wagon', 'truck'].includes(bodyTypeRaw)
    ? bodyTypeRaw
    : 'sedan';

  const rawId = typeof spec.id === 'string' ? spec.id.trim() : '';
  const id = rawId.startsWith('custom-')
    ? rawId
    : `custom-${slugifyIdPart(`${brand}-${modelName}-${year}`) || 'vehicle'}-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;

  const powerHp = Math.round(sanitizePositiveNumber(spec.powerHp, isEv ? 240 : 150, 1));
  const purchasePriceUsd = Math.round(sanitizePositiveNumber(spec.purchasePriceUsd, 25000, 0));
  const defaultOdometerMiles = Math.round(
    sanitizePositiveNumber(spec.defaultOdometerMiles ?? spec.odometerMiles, 42000, 0)
  );
  const annualDistanceMiles = Math.round(
    sanitizePositiveNumber(spec.annualDistanceMiles, 12000, 0)
  );
  const defaultMpgFallback = isEv ? 29 : powertrainType === 'ICE_DIESEL' ? 46 : powertrainType === 'HEV' ? 48 : 34;
  const mpgUs = Number(sanitizePositiveNumber(spec.mpgUs, defaultMpgFallback, 1).toFixed(1));
  const defaultFuelPriceUsdGal = Number(
    sanitizePositiveNumber(
      spec.defaultFuelPriceUsdGal,
      isEv ? 0.16 : powertrainType === 'ICE_DIESEL' ? 4.1 : 3.85,
      0
    ).toFixed(2)
  );
  const annualInsuranceUsd = Math.round(sanitizePositiveNumber(spec.annualInsuranceUsd, 1300, 0));
  const engineCode =
    typeof spec.engineCode === 'string' && spec.engineCode.trim()
      ? spec.engineCode.trim()
      : isEv
        ? 'Single/Dual-Motor BEV'
        : `${fuelType} Powertrain`;

  const residualCurve10Yr =
    Array.isArray(spec.residualCurve10Yr) && spec.residualCurve10Yr.length >= 10
      ? spec.residualCurve10Yr.slice(0, 10).map((r) => {
          const num = Number(r);
          return Number.isFinite(num) ? Math.min(1, Math.max(0.05, Number(num.toFixed(2)))) : 0.25;
        })
      : undefined;

  const baseInput = {
    ...spec,
    id,
    brand,
    make: brand,
    modelName,
    model: modelName,
    year,
    years: String(year),
    bodyType,
    bodyStyle: bodyType,
    engineCode,
    powerHp,
    fuelType,
    powertrain,
    powertrainType,
    isEv,
    purchasePriceUsd,
    defaultOdometerMiles,
    annualDistanceMiles,
    mpgUs,
    defaultFuelPriceUsdGal,
    annualInsuranceUsd,
    ...(spec.baseAnnualMaintenanceUsd !== undefined &&
    Number.isFinite(Number(spec.baseAnnualMaintenanceUsd)) &&
    Number(spec.baseAnnualMaintenanceUsd) >= 0
      ? { baseAnnualMaintenanceUsd: Math.round(Number(spec.baseAnnualMaintenanceUsd)) }
      : {}),
    ...(spec.maintenanceWearFactor !== undefined &&
    Number.isFinite(Number(spec.maintenanceWearFactor)) &&
    Number(spec.maintenanceWearFactor) > 0
      ? { maintenanceWearFactor: Number(Number(spec.maintenanceWearFactor).toFixed(2)) }
      : {}),
    ...(residualCurve10Yr ? { residualCurve10Yr } : {}),
    ...(Array.isArray(spec.commonObdCodes) && spec.commonObdCodes.length > 0
      ? { commonObdCodes: spec.commonObdCodes.filter((c) => typeof c === 'string' && c.trim()) }
      : {}),
    name:
      typeof spec.name === 'string' && spec.name.trim()
        ? spec.name.trim()
        : `${year} ${brand} ${modelName} (${engineCode})`,
    shortName:
      typeof spec.shortName === 'string' && spec.shortName.trim()
        ? spec.shortName.trim()
        : `${brand} ${modelName}`,
  };

  const hydrated = hydrateVehiclePreset(baseInput);
  const finalCurve = Array.isArray(hydrated.residualCurve10Yr)
    ? hydrated.residualCurve10Yr
    : [0.82, 0.71, 0.61, 0.53, 0.46, 0.40, 0.35, 0.30, 0.26, 0.22];
  const rawRetention = Number(spec.finalRetentionPct);
  const finalRetentionPct = Number.isFinite(rawRetention)
    ? Math.min(100, Math.max(0, Math.round(rawRetention)))
    : Math.round((finalCurve[9] ?? 0.22) * 100);

  return {
    ...hydrated,
    id,
    isCustom: true,
    name: hydrated.name,
    shortName: hydrated.shortName,
    brand,
    modelName,
    year,
    engineCode,
    powerHp,
    fuelType: hydrated.fuelType,
    powertrain: hydrated.powertrain,
    powertrainType,
    bodyType,
    isEv,
    purchasePriceUsd,
    defaultOdometerMiles,
    annualDistanceMiles,
    mpgUs,
    defaultFuelPriceUsdGal,
    annualInsuranceUsd,
    baseAnnualMaintenanceUsd: hydrated.baseAnnualMaintenanceUsd,
    maintenanceWearFactor: hydrated.maintenanceWearFactor,
    finalRetentionPct,
    residualCurve10Yr: finalCurve,
    commonObdCodes: Array.isArray(hydrated.commonObdCodes) ? hydrated.commonObdCodes : [],
  };
}

function normalizeServiceLogEntry(entry = {}) {
  return {
    id:
      typeof entry.id === 'string' && entry.id.trim()
        ? entry.id.trim()
        : `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    date:
      typeof entry.date === 'string' && entry.date.trim()
        ? entry.date.trim()
        : new Date().toISOString().slice(0, 10),
    odometerMiles: Math.round(sanitizePositiveNumber(entry.odometerMiles, 0, 0)),
    category:
      typeof entry.category === 'string' && entry.category.trim()
        ? entry.category.trim()
        : 'maintenance',
    title:
      typeof entry.title === 'string' && entry.title.trim()
        ? entry.title.trim()
        : 'Service Entry',
    costUsd: Number(sanitizePositiveNumber(entry.costUsd, 0, 0).toFixed(2)),
    notes: typeof entry.notes === 'string' ? entry.notes : '',
  };
}

function sanitizeOverridesRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const [presetId, entry] of Object.entries(raw)) {
    if (!presetId || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const cleaned = {};
    if (entry.odometerMiles !== undefined && Number.isFinite(Number(entry.odometerMiles)) && Number(entry.odometerMiles) >= 0) {
      cleaned.odometerMiles = Math.round(Number(entry.odometerMiles));
    }
    if (entry.purchasePriceUsd !== undefined && Number.isFinite(Number(entry.purchasePriceUsd)) && Number(entry.purchasePriceUsd) >= 0) {
      cleaned.purchasePriceUsd = Math.round(Number(entry.purchasePriceUsd));
    }
    if (entry.annualDistanceMiles !== undefined && Number.isFinite(Number(entry.annualDistanceMiles)) && Number(entry.annualDistanceMiles) >= 0) {
      cleaned.annualDistanceMiles = Math.round(Number(entry.annualDistanceMiles));
    }
    if (typeof entry.drivingStyle === 'string' && entry.drivingStyle.trim()) {
      cleaned.drivingStyle = entry.drivingStyle.trim();
    }
    if (typeof entry.workshopTier === 'string' && entry.workshopTier.trim()) {
      cleaned.workshopTier = entry.workshopTier.trim();
    }
    if (typeof entry.scheduleMode === 'string' && entry.scheduleMode.trim()) {
      cleaned.scheduleMode = entry.scheduleMode.trim();
    }
    result[presetId] = cleaned;
  }
  return result;
}

function sanitizeServiceLogsRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const [presetId, list] of Object.entries(raw)) {
    if (!presetId || !Array.isArray(list)) continue;
    result[presetId] = list
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      .map((item) => normalizeServiceLogEntry(item));
  }
  return result;
}

function sanitizePpiNotesRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const [presetId, steps] of Object.entries(raw)) {
    if (!presetId || !steps || typeof steps !== 'object' || Array.isArray(steps)) continue;
    const cleanedSteps = {};
    for (const [stepId, note] of Object.entries(steps)) {
      if (!stepId) continue;
      cleanedSteps[stepId] = typeof note === 'string' ? note : String(note ?? '');
    }
    result[presetId] = cleanedSteps;
  }
  return result;
}

function normalizeGarageState(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULT_GARAGE_STATE };
  }

  const rawCustom = Array.isArray(parsed.customVehicles) ? parsed.customVehicles : [];
  const seenCustomIds = new Set();
  const customVehicles = [];
  for (const item of rawCustom) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const normalized = normalizeCustomVehicleSpec(item);
    if (!seenCustomIds.has(normalized.id)) {
      seenCustomIds.add(normalized.id);
      customVehicles.push(normalized);
    }
  }

  return {
    selectedPresetId:
      typeof parsed.selectedPresetId === 'string' && parsed.selectedPresetId.trim()
        ? parsed.selectedPresetId
        : null,
    completedMilestonesByPreset:
      parsed.completedMilestonesByPreset &&
      typeof parsed.completedMilestonesByPreset === 'object' &&
      !Array.isArray(parsed.completedMilestonesByPreset)
        ? parsed.completedMilestonesByPreset
        : {},
    servicedComponentsByPreset:
      parsed.servicedComponentsByPreset &&
      typeof parsed.servicedComponentsByPreset === 'object' &&
      !Array.isArray(parsed.servicedComponentsByPreset)
        ? parsed.servicedComponentsByPreset
        : {},
    savedVehicles: Array.isArray(parsed.savedVehicles)
      ? parsed.savedVehicles.filter((v) => v && typeof v === 'object' && v.presetId)
      : [],
    activeOverridesByPreset: sanitizeOverridesRecord(parsed.activeOverridesByPreset),
    customVehicles,
    serviceLogsByPreset: sanitizeServiceLogsRecord(parsed.serviceLogsByPreset),
    ppiNotesByPreset: sanitizePpiNotesRecord(parsed.ppiNotesByPreset),
    remindersByPreset:
      parsed.remindersByPreset &&
      typeof parsed.remindersByPreset === 'object' &&
      !Array.isArray(parsed.remindersByPreset)
        ? parsed.remindersByPreset
        : {},
  };
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.split('"').join('""')}"`;
  }
  return str;
}

function loadGarageState() {
  let state = { ...DEFAULT_GARAGE_STATE };
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = normalizeGarageState(parsed);
      }
    }
  } catch {
    // Ignore storage read errors in SSR / restricted test environments
  }

  // Check URL parameter on initial load
  const garageParam = extractGarageParamFromUrl();
  if (garageParam) {
    const incoming = parseGarageParam(garageParam);
    if (incoming.length > 0) {
      state.savedVehicles = mergeGarageVehicles(state.savedVehicles, incoming);
      if (!state.selectedPresetId) {
        state.selectedPresetId = incoming[0].presetId;
      }
    }
  }

  return state;
}

const GarageContext = createContext({
  isProviderActive: false,
  selectedPresetId: null,
  setSelectedPresetId: () => {},
  selectVehicle: () => {},
  completedMilestonesByPreset: {},
  servicedComponentsByPreset: {},
  savedVehicles: [],
  activeOverridesByPreset: {},
  customVehicles: [],
  serviceLogsByPreset: {},
  ppiNotesByPreset: {},
  toggleMilestoneItem: () => {},
  toggleServicedComponent: () => {},
  saveVehicleToGarage: () => {},
  removeVehicleFromGarage: () => {},
  getCompletedMilestones: () => ({}),
  getServicedComponents: () => ({}),
  getShareableGarageUrl: () => 'https://mydriveledger.com/',
  resolvePreset: (id) => resolveVehiclePreset(id, []),
  getVehicleOverrides: () => ({}),
  updateVehicleOverrides: () => {},
  addCustomVehicle: () => null,
  removeCustomVehicle: () => {},
  addServiceLogEntry: () => null,
  removeServiceLogEntry: () => {},
  getServiceLogs: () => [],
  setPpiStepNote: () => {},
  getPpiStepNotes: () => ({}),
  getVehicleReminders: () => ({}),
  updateVehicleReminders: () => {},
  cloudSession: null,
  setCloudSession: () => {},
  signOutCloudGarage: () => {},
  exportGarageBackupJson: () => JSON.stringify(DEFAULT_GARAGE_STATE, null, 2),
  importGarageBackupJson: () => ({ ok: false, error: 'GarageProvider is not active.' }),
  exportServiceLogsCsv: () => 'Date,Preset ID,Odometer (mi),Category,Title,Cost (USD),Notes',
});

export function GarageProvider({ children }) {
  const [garageState, setGarageState] = useState(loadGarageState);

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(garageState));
      }
    } catch {
      // Ignore storage write errors in SSR / restricted test environments
    }
  }, [garageState]);

  useEffect(() => {
    const garageParam = extractGarageParamFromUrl();
    if (garageParam) {
      const incoming = parseGarageParam(garageParam);
      if (incoming.length > 0) {
        setGarageState((prev) => {
          const merged = mergeGarageVehicles(prev.savedVehicles, incoming);
          return {
            ...prev,
            savedVehicles: merged,
            selectedPresetId: prev.selectedPresetId || incoming[0].presetId,
          };
        });
      }
    }
  }, []);

  const toggleMilestoneItem = useCallback((presetId, itemId) => {
    if (!presetId || !itemId) return;
    setGarageState((prev) => {
      const currentForPreset = prev.completedMilestonesByPreset[presetId] || {};
      const nextChecked = !currentForPreset[itemId];
      const nextForPreset = {
        ...currentForPreset,
        [itemId]: nextChecked,
      };
      const nextCompletedByPreset = {
        ...prev.completedMilestonesByPreset,
        [presetId]: nextForPreset,
      };
      const completedCount = Object.values(nextForPreset).filter(Boolean).length;
      const nextSavedVehicles = prev.savedVehicles.map((v) =>
        v.presetId === presetId ? { ...v, completedCount } : v
      );
      return {
        ...prev,
        completedMilestonesByPreset: nextCompletedByPreset,
        savedVehicles: nextSavedVehicles,
      };
    });
  }, []);

  const toggleServicedComponent = useCallback((presetId, componentId) => {
    if (!presetId || !componentId) return;
    setGarageState((prev) => {
      const currentForPreset = prev.servicedComponentsByPreset[presetId] || {};
      const nextServiced = !currentForPreset[componentId];
      const nextForPreset = {
        ...currentForPreset,
        [componentId]: nextServiced,
      };
      return {
        ...prev,
        servicedComponentsByPreset: {
          ...prev.servicedComponentsByPreset,
          [presetId]: nextForPreset,
        },
      };
    });
  }, []);

  const saveVehicleToGarage = useCallback((vehicleData) => {
    if (!vehicleData || !vehicleData.presetId) return;
    setGarageState((prev) => {
      const presetId = vehicleData.presetId;
      const milestones = prev.completedMilestonesByPreset[presetId] || {};
      const serviced = prev.servicedComponentsByPreset[presetId] || {};
      const completedCount =
        typeof vehicleData.completedCount === 'number'
          ? vehicleData.completedCount
          : Object.values(milestones).filter(Boolean).length +
            Object.values(serviced).filter(Boolean).length;

      const entry = {
        presetId,
        name: vehicleData.name || presetId,
        odometerMiles: Number(vehicleData.odometerMiles) || 58000,
        purchasePriceUsd: Number(vehicleData.purchasePriceUsd) || 28000,
        scheduleMode: vehicleData.scheduleMode || 'preventative',
        completedCount,
        savedAt: vehicleData.savedAt || new Date().toISOString(),
      };

      const existsIndex = prev.savedVehicles.findIndex((v) => v.presetId === presetId);
      let nextSavedVehicles;
      if (existsIndex >= 0) {
        nextSavedVehicles = [...prev.savedVehicles];
        nextSavedVehicles[existsIndex] = entry;
      } else {
        nextSavedVehicles = [entry, ...prev.savedVehicles];
      }

      return {
        ...prev,
        selectedPresetId: presetId,
        savedVehicles: nextSavedVehicles,
      };
    });
  }, []);

  const setSelectedPresetId = useCallback((presetId) => {
    if (!presetId) return;
    setGarageState((prev) => {
      if (prev.selectedPresetId === presetId) return prev;
      let nextOverrides = prev.activeOverridesByPreset;
      const savedIds = new Set(prev.savedVehicles.map((v) => v.presetId));
      const shouldClearPrev =
        Boolean(prev.selectedPresetId) &&
        !savedIds.has(prev.selectedPresetId) &&
        Boolean(prev.activeOverridesByPreset[prev.selectedPresetId]);
      const shouldClearNext =
        !savedIds.has(presetId) &&
        Boolean(prev.activeOverridesByPreset[presetId]);
      if (shouldClearPrev || shouldClearNext) {
        nextOverrides = { ...prev.activeOverridesByPreset };
        if (shouldClearPrev) delete nextOverrides[prev.selectedPresetId];
        if (shouldClearNext) delete nextOverrides[presetId];
      }
      return {
        ...prev,
        selectedPresetId: presetId,
        activeOverridesByPreset: nextOverrides,
      };
    });
  }, []);

  const selectVehicle = setSelectedPresetId;

  const removeVehicleFromGarage = useCallback((presetId) => {
    if (!presetId) return;
    setGarageState((prev) => ({
      ...prev,
      savedVehicles: prev.savedVehicles.filter((v) => v.presetId !== presetId),
    }));
  }, []);

  const getCompletedMilestones = useCallback(
    (presetId) => {
      if (!presetId) return {};
      return garageState.completedMilestonesByPreset[presetId] || {};
    },
    [garageState.completedMilestonesByPreset]
  );

  const getServicedComponents = useCallback(
    (presetId) => {
      if (!presetId) return {};
      return garageState.servicedComponentsByPreset[presetId] || {};
    },
    [garageState.servicedComponentsByPreset]
  );

  const getShareableUrl = useCallback(
    (customVehicles, baseUrl) => {
      const list = Array.isArray(customVehicles) ? customVehicles : garageState.savedVehicles;
      return getShareableGarageUrl(list, baseUrl);
    },
    [garageState.savedVehicles]
  );

  const resolvePreset = useCallback(
    (presetId) => resolveVehiclePreset(presetId, garageState.customVehicles),
    [garageState.customVehicles]
  );

  const getVehicleOverrides = useCallback(
    (presetId) => {
      if (!presetId) return {};
      return garageState.activeOverridesByPreset[presetId] || {};
    },
    [garageState.activeOverridesByPreset]
  );

  const updateVehicleOverrides = useCallback((presetId, partial) => {
    if (!presetId || !partial || typeof partial !== 'object') return;
    setGarageState((prev) => {
      const current = prev.activeOverridesByPreset[presetId] || {};
      const nextOverrides = { ...current };

      if (partial.odometerMiles !== undefined) {
        const val = Number(partial.odometerMiles);
        if (Number.isFinite(val) && val >= 0) {
          nextOverrides.odometerMiles = Math.round(val);
        }
      }
      if (partial.purchasePriceUsd !== undefined) {
        const val = Number(partial.purchasePriceUsd);
        if (Number.isFinite(val) && val >= 0) {
          nextOverrides.purchasePriceUsd = Math.round(val);
        }
      }
      if (partial.annualDistanceMiles !== undefined) {
        const val = Number(partial.annualDistanceMiles);
        if (Number.isFinite(val) && val >= 0) {
          nextOverrides.annualDistanceMiles = Math.round(val);
        }
      }
      if (typeof partial.drivingStyle === 'string' && partial.drivingStyle.trim()) {
        nextOverrides.drivingStyle = partial.drivingStyle.trim();
      }
      if (typeof partial.workshopTier === 'string' && partial.workshopTier.trim()) {
        nextOverrides.workshopTier = partial.workshopTier.trim();
      }
      if (typeof partial.scheduleMode === 'string' && partial.scheduleMode.trim()) {
        nextOverrides.scheduleMode = partial.scheduleMode.trim();
      }

      const nextSavedVehicles = prev.savedVehicles.map((v) => {
        if (v.presetId !== presetId) return v;
        return {
          ...v,
          ...(nextOverrides.odometerMiles !== undefined ? { odometerMiles: nextOverrides.odometerMiles } : {}),
          ...(nextOverrides.purchasePriceUsd !== undefined ? { purchasePriceUsd: nextOverrides.purchasePriceUsd } : {}),
          ...(nextOverrides.scheduleMode !== undefined ? { scheduleMode: nextOverrides.scheduleMode } : {}),
        };
      });

      return {
        ...prev,
        activeOverridesByPreset: {
          ...prev.activeOverridesByPreset,
          [presetId]: nextOverrides,
        },
        savedVehicles: nextSavedVehicles,
      };
    });
  }, []);

  const addCustomVehicle = useCallback((spec) => {
    if (!spec || typeof spec !== 'object') return null;
    const created = normalizeCustomVehicleSpec(spec);
    setGarageState((prev) => {
      const filtered = prev.customVehicles.filter((v) => v.id !== created.id);
      return {
        ...prev,
        selectedPresetId: created.id,
        customVehicles: [created, ...filtered],
      };
    });
    return created;
  }, []);

  const removeCustomVehicle = useCallback((id) => {
    if (!id) return;
    setGarageState((prev) => {
      const nextCustom = prev.customVehicles.filter((v) => v.id !== id);
      const nextSaved = prev.savedVehicles.filter((v) => v.presetId !== id);
      const nextSelected =
        prev.selectedPresetId === id
          ? nextSaved[0]?.presetId || nextCustom[0]?.id || null
          : prev.selectedPresetId;
      return {
        ...prev,
        selectedPresetId: nextSelected,
        customVehicles: nextCustom,
        savedVehicles: nextSaved,
      };
    });
  }, []);

  const addServiceLogEntry = useCallback((presetId, entry) => {
    if (!presetId || !entry || typeof entry !== 'object') return null;
    const normalizedEntry = normalizeServiceLogEntry(entry);
    setGarageState((prev) => {
      const existing = prev.serviceLogsByPreset[presetId] || [];
      return {
        ...prev,
        serviceLogsByPreset: {
          ...prev.serviceLogsByPreset,
          [presetId]: [normalizedEntry, ...existing],
        },
      };
    });
    return normalizedEntry;
  }, []);

  const removeServiceLogEntry = useCallback((presetId, entryId) => {
    if (!presetId || !entryId) return;
    setGarageState((prev) => {
      const existing = prev.serviceLogsByPreset[presetId] || [];
      return {
        ...prev,
        serviceLogsByPreset: {
          ...prev.serviceLogsByPreset,
          [presetId]: existing.filter((item) => item.id !== entryId),
        },
      };
    });
  }, []);

  const getServiceLogs = useCallback(
    (presetId) => {
      if (!presetId) return [];
      return garageState.serviceLogsByPreset[presetId] || [];
    },
    [garageState.serviceLogsByPreset]
  );

  const setPpiStepNote = useCallback((presetId, stepId, note) => {
    if (!presetId || !stepId) return;
    const safeNote = typeof note === 'string' ? note : String(note ?? '');
    setGarageState((prev) => {
      const currentForPreset = prev.ppiNotesByPreset[presetId] || {};
      return {
        ...prev,
        ppiNotesByPreset: {
          ...prev.ppiNotesByPreset,
          [presetId]: {
            ...currentForPreset,
            [stepId]: safeNote,
          },
        },
      };
    });
  }, []);

  const getPpiStepNotes = useCallback(
    (presetId) => {
      if (!presetId) return {};
      return garageState.ppiNotesByPreset[presetId] || {};
    },
    [garageState.ppiNotesByPreset]
  );

  const exportGarageBackupJson = useCallback(() => {
    const payload = {
      schemaVersion: 1,
      app: 'DriveLedger',
      exportedAt: new Date().toISOString(),
      selectedPresetId: garageState.selectedPresetId,
      completedMilestonesByPreset: garageState.completedMilestonesByPreset,
      servicedComponentsByPreset: garageState.servicedComponentsByPreset,
      savedVehicles: garageState.savedVehicles,
      activeOverridesByPreset: garageState.activeOverridesByPreset,
      customVehicles: garageState.customVehicles,
      serviceLogsByPreset: garageState.serviceLogsByPreset,
      ppiNotesByPreset: garageState.ppiNotesByPreset,
    };
    return JSON.stringify(payload, null, 2);
  }, [garageState]);

  const importGarageBackupJson = useCallback((rawJsonString) => {
    try {
      if (typeof rawJsonString !== 'string' || !rawJsonString.trim()) {
        return { ok: false, error: 'Backup JSON cannot be empty.' };
      }
      const parsed = JSON.parse(rawJsonString);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: 'Backup payload must be a JSON object.' };
      }
      const source =
        parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
          ? parsed.data
          : parsed;
      const recognizedKeys = [
        'selectedPresetId',
        'completedMilestonesByPreset',
        'servicedComponentsByPreset',
        'savedVehicles',
        'activeOverridesByPreset',
        'customVehicles',
        'serviceLogsByPreset',
        'ppiNotesByPreset',
      ];
      const hasAnyKey = recognizedKeys.some((k) =>
        Object.prototype.hasOwnProperty.call(source, k)
      );
      if (!hasAnyKey) {
        return { ok: false, error: 'JSON does not contain valid DriveLedger garage data.' };
      }
      const normalized = normalizeGarageState(source);
      setGarageState(normalized);
      return {
        ok: true,
        savedVehiclesCount: normalized.savedVehicles.length,
        customVehiclesCount: normalized.customVehicles.length,
      };
    } catch (err) {
      return { ok: false, error: err?.message || 'Invalid JSON backup.' };
    }
  }, []);

  const exportServiceLogsCsv = useCallback(
    (presetId) => {
      const header = 'Date,Preset ID,Odometer (mi),Category,Title,Cost (USD),Notes';
      const entries = [];
      if (presetId) {
        const list = garageState.serviceLogsByPreset[presetId] || [];
        for (const item of list) {
          entries.push({ presetId, ...item });
        }
      } else {
        for (const [pid, list] of Object.entries(garageState.serviceLogsByPreset || {})) {
          if (!Array.isArray(list)) continue;
          for (const item of list) {
            entries.push({ presetId: pid, ...item });
          }
        }
      }

      const rows = entries.map((item) =>
        [
          item.date,
          item.presetId,
          item.odometerMiles,
          item.category,
          item.title,
          item.costUsd,
          item.notes,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
      return [header, ...rows].join('\n');
    },
    [garageState.serviceLogsByPreset]
  );

  const [cloudSession, setCloudSessionState] = useState(() => {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        const raw = localStorage.getItem(GARAGE_CLOUD_SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.email && parsed?.sessionToken) return parsed;
        }
      }
    } catch {
      // Safe SSR/restricted storage fallback
    }
    return null;
  });

  const setCloudSession = useCallback((nextSession) => {
    setCloudSessionState(nextSession);
    try {
      if (typeof localStorage !== 'undefined') {
        if (nextSession) {
          localStorage.setItem(GARAGE_CLOUD_SESSION_KEY, JSON.stringify(nextSession));
        } else {
          localStorage.removeItem(GARAGE_CLOUD_SESSION_KEY);
        }
      }
    } catch {
      // Safe storage fallback
    }
  }, []);

  const signOutCloudGarage = useCallback(() => {
    setCloudSession(null);
  }, [setCloudSession]);

  const getVehicleReminders = useCallback(
    (presetId) => {
      if (!presetId) return {};
      return garageState.remindersByPreset?.[presetId] || {};
    },
    [garageState.remindersByPreset]
  );

  const updateVehicleReminders = useCallback((presetId, partial = {}) => {
    if (!presetId || !partial || typeof partial !== 'object') return;
    setGarageState((prev) => {
      const current = prev.remindersByPreset?.[presetId] || {};
      return {
        ...prev,
        remindersByPreset: {
          ...(prev.remindersByPreset || {}),
          [presetId]: {
            ...current,
            ...partial,
          },
        },
      };
    });
  }, []);

  const value = useMemo(
    () => ({
      isProviderActive: true,
      selectedPresetId: garageState.selectedPresetId,
      setSelectedPresetId,
      selectVehicle,
      completedMilestonesByPreset: garageState.completedMilestonesByPreset,
      servicedComponentsByPreset: garageState.servicedComponentsByPreset,
      savedVehicles: garageState.savedVehicles,
      activeOverridesByPreset: garageState.activeOverridesByPreset,
      customVehicles: garageState.customVehicles,
      serviceLogsByPreset: garageState.serviceLogsByPreset,
      ppiNotesByPreset: garageState.ppiNotesByPreset,
      remindersByPreset: garageState.remindersByPreset || {},
      toggleMilestoneItem,
      toggleServicedComponent,
      saveVehicleToGarage,
      removeVehicleFromGarage,
      getCompletedMilestones,
      getServicedComponents,
      getShareableGarageUrl: getShareableUrl,
      resolvePreset,
      getVehicleOverrides,
      updateVehicleOverrides,
      addCustomVehicle,
      removeCustomVehicle,
      addServiceLogEntry,
      removeServiceLogEntry,
      getServiceLogs,
      setPpiStepNote,
      getPpiStepNotes,
      getVehicleReminders,
      updateVehicleReminders,
      cloudSession,
      setCloudSession,
      signOutCloudGarage,
      exportGarageBackupJson,
      importGarageBackupJson,
      exportServiceLogsCsv,
    }),
    [
      garageState,
      setSelectedPresetId,
      selectVehicle,
      toggleMilestoneItem,
      toggleServicedComponent,
      saveVehicleToGarage,
      removeVehicleFromGarage,
      getCompletedMilestones,
      getServicedComponents,
      getShareableUrl,
      resolvePreset,
      getVehicleOverrides,
      updateVehicleOverrides,
      addCustomVehicle,
      removeCustomVehicle,
      addServiceLogEntry,
      removeServiceLogEntry,
      getServiceLogs,
      setPpiStepNote,
      getPpiStepNotes,
      getVehicleReminders,
      updateVehicleReminders,
      cloudSession,
      setCloudSession,
      signOutCloudGarage,
      exportGarageBackupJson,
      importGarageBackupJson,
      exportServiceLogsCsv,
    ]
  );

  return <GarageContext.Provider value={value}>{children}</GarageContext.Provider>;
}

export function useGarage() {
  return useContext(GarageContext);
}

export default GarageContext;
