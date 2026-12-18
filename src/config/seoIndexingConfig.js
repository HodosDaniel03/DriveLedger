/**
 * DriveLedger v3.0 | Regional pSEO Quality Gate, Batching & Kill-Rule Governance
 *
 * Replaces static blanket `noindex` locks with a 4-rule programmatic SEO engine:
 * 1. Market Validity Gate: Rejects routes where a brand/model is not genuinely sold (e.g. /us/vehicles/opel).
 * 2. Data-Density Quality Gate (`score >= 70`): Requires real engine-code fault dossiers, regional
 *    regulatory authority alignment (NHTSA/EPA, UK DVSA MOT, EU Safety Gate), and multi-tier pricing.
 * 3. Phased Batching (`batchWave`): Releases long-tail PPI & OBD dossiers in controlled waves (150-300 URLs).
 * 4. Quarterly Kill Rule: Consolidates 90-day zero-impression leaf routes via 301 or `noindex, follow`.
 */

import { VEHICLE_PRESETS } from '../data/vehiclePresets.js';
import { BRAND_DIRECTORY, getBrandBySlug } from '../data/brandDirectory.js';
import { GUIDES_DATA } from '../data/guidesData.js';
import { OBD_CODES } from '../data/obdCodes.js';
import { getKnownIssuesForEngine } from '../data/vehicles/index.js';
import { isObdCompatibleWithVehicle } from '../data/seoMatrixData.js';
import {
  SUPPORTED_REGIONS,
  stripRegionPrefix,
  buildRegionalPath,
  isGlobalNonRegionalPath,
  isPresetAvailableInRegion,
  isBrandAvailableInRegion,
} from '../data/regionalMarkets.js';

export const ADSENSE_CURATED_INDEXING = true;
export const QUALITY_GATE_MIN_SCORE = 70;
export const ACTIVE_PSEO_BATCH_WAVE = 1;
export const MIN_INDEXABLE_BRAND_MODELS = 3;

export const DUPLICATE_PRESET_IDS = new Set([
  'vw-golf-tdi-tsi',
  'ford-kuga-20-ecoblue-norm',
  'skoda-superb-20-tdi-dsg-norm',
  'bmw-520d-g31-touring-norm',
  'audi-a3-35-tfsi-norm',
  'citroen-c3-12-puretech-norm',
  'lexus-nx-350h-ecvt-norm',
  'volvo-xc60-t8-phev-norm',
  'vw-id4-pro-bev-norm',
]);

export const INDEXABLE_SMART_TOOL_PATHS = new Set([
  '/car-finder',
  '/quote-checker',
  '/budget-matcher',
  '/deal-analyzer',
  '/vin-lookup',
  '/service-log',
  '/studio',
]);

export const INDEXABLE_CORE_PATHS = new Set([
  '/',
  '/tco',
  '/risk-matrix',
  '/obd-estimator',
  '/compare',
  '/checklist',
  '/car-finder',
  '/quote-checker',
  '/budget-matcher',
  '/deal-analyzer',
  '/vin-lookup',
  '/service-log',
  '/studio',
  '/vehicles',
  '/guides',
  '/methodology',
  '/about',
  '/contact',
]);

export const INDEXABLE_LEGAL_PATHS = new Set([
  '/privacy',
  '/terms',
  '/cookies',
  '/disclaimer',
  '/affiliate-disclosure',
  '/do-not-sell',
]);

const VALID_PRESET_MAP = new Map(
  VEHICLE_PRESETS.map((p) => [p.id.toLowerCase(), p])
);

const VALID_OBD_MAP = new Map(
  OBD_CODES.map((c) => [c.code.toUpperCase(), c])
);

export function isDuplicatePresetId(presetId) {
  if (!presetId) return false;
  return DUPLICATE_PRESET_IDS.has(String(presetId).trim().toLowerCase());
}

export function getCanonicalIndexablePresets(regionId = null) {
  return VEHICLE_PRESETS.filter((p) => {
    if (isDuplicatePresetId(p.id)) return false;
    if (regionId && !isPresetAvailableInRegion(p, regionId)) return false;
    return true;
  });
}

export function countDistinctBrandModels(brandEntryOrSlug, regionId = null) {
  const brand =
    typeof brandEntryOrSlug === 'string'
      ? getBrandBySlug(brandEntryOrSlug)
      : brandEntryOrSlug;
  if (!brand || !Array.isArray(brand.models)) return 0;
  return brand.models.filter((m) => {
    if (isDuplicatePresetId(m.id)) return false;
    if (regionId && !isPresetAvailableInRegion(m, regionId)) return false;
    return true;
  }).length;
}

export function isIndexableBrandHub(brandEntryOrSlug, regionId = null) {
  const brand =
    typeof brandEntryOrSlug === 'string'
      ? getBrandBySlug(brandEntryOrSlug)
      : brandEntryOrSlug;
  if (!brand) return false;
  if (regionId && !isBrandAvailableInRegion(brand, regionId)) return false;
  if (!ADSENSE_CURATED_INDEXING) return true;
  return countDistinctBrandModels(brand, regionId) >= MIN_INDEXABLE_BRAND_MODELS;
}

export function getIndexableBrands(regionId = null) {
  return BRAND_DIRECTORY.filter((b) => isIndexableBrandHub(b, regionId));
}

export function isIndexablePresetTco(presetId, regionId = null) {
  if (!presetId) return false;
  const key = String(presetId).trim().toLowerCase();
  const preset = VALID_PRESET_MAP.get(key);
  if (!preset) return false;
  if (isDuplicatePresetId(key)) return false;
  if (regionId && !isPresetAvailableInRegion(preset, regionId)) return false;
  return true;
}

/**
 * Computes deterministic 0-100 data-density quality score and rollout batch wave for a preset/route.
 */
export function computePresetQualityGate(
  presetOrId,
  { code = null, region = null, routeKind = 'tco' } = {}
) {
  const preset =
    typeof presetOrId === 'string'
      ? VALID_PRESET_MAP.get(presetOrId.trim().toLowerCase())
      : presetOrId;

  if (!preset || isDuplicatePresetId(preset.id)) {
    return {
      score: 0,
      passed: false,
      marketValid: false,
      batchWave: 99,
      pillars: [],
      primaryRegion: 'US',
    };
  }

  const marketValid = region ? isPresetAvailableInRegion(preset, region) : true;
  if (!marketValid) {
    return {
      score: 0,
      passed: false,
      marketValid: false,
      batchWave: 99,
      pillars: [],
      primaryRegion: preset.primaryRegion || 'EU',
    };
  }

  const pillars = [];
  let score = 0;

  // Pillar 1: Specific engine code & verified mechanical risk notes (+30)
  if (preset.engineCode && String(preset.knownRiskNotes || '').length >= 40) {
    score += 30;
    pillars.push('engine_code_telemetry');
  }

  // Pillar 2: Curated multi-component Known Issues Dossier (+25)
  const knownIssues = getKnownIssuesForEngine(preset.id) || [];
  if (knownIssues.length >= 2) {
    score += 25;
    pillars.push('curated_known_issues_dossier');
  } else if (preset.criticalDefectTag) {
    score += 15;
    pillars.push('critical_defect_watchpoint');
  }

  // Pillar 3: 10-Year Actuarial Residual Curve & Multi-Tier Workshop Pricing (+25)
  if (Array.isArray(preset.residualCurve10Yr) && preset.residualCurve10Yr.length >= 5) {
    score += 25;
    pillars.push('actuarial_residual_and_labor_tiers');
  }

  // Pillar 4: Route-specific diagnostic / regulatory depth (+20)
  if (routeKind === 'obd' && code) {
    const upperCode = String(code).toUpperCase();
    const obdEntry = VALID_OBD_MAP.get(upperCode);
    const compatible = obdEntry ? isObdCompatibleWithVehicle(preset, obdEntry) : false;
    if (!compatible) {
      return {
        score: 0,
        passed: false,
        marketValid: true,
        batchWave: 99,
        pillars: [],
        primaryRegion: preset.primaryRegion || 'EU',
      };
    }
    const isWeakPoint = Array.isArray(preset.commonObdCodes) && preset.commonObdCodes.includes(upperCode);
    if (isWeakPoint) {
      score += 20;
      pillars.push('verified_model_obd_weak_point');
    }
  } else {
    score += 20;
    pillars.push('regional_authority_alignment');
  }

  const clampedScore = Math.min(100, score);
  let batchWave = 1;
  if (routeKind === 'checklist') {
    batchWave = knownIssues.length >= 2 ? 2 : 3;
  } else if (routeKind === 'obd') {
    const isPrimaryFault =
      Array.isArray(preset.commonObdCodes) &&
      preset.commonObdCodes[0] === String(code || '').toUpperCase() &&
      knownIssues.length >= 2;
    batchWave = isPrimaryFault ? 3 : 4;
  } else if (routeKind === 'risk' || routeKind === 'compare') {
    batchWave = 4;
  }

  return {
    score: clampedScore,
    passed: clampedScore >= QUALITY_GATE_MIN_SCORE,
    marketValid: true,
    batchWave,
    pillars,
    primaryRegion: preset.primaryRegion || 'US',
  };
}

/**
 * Evaluates full Quality Gate, regional market availability, canonical redirect target,
 * and robots meta directive for any DriveLedger URL path.
 */
export function evaluateRouteQualityGate(
  rawPathname,
  { maxWave = ACTIVE_PSEO_BATCH_WAVE } = {}
) {
  const clean =
    String(rawPathname || '/')
      .split('?')[0]
      .split('#')[0]
      .trim()
      .replace(/\/+$/, '') || '/';

  const { region, hasExplicitRegion, barePath } = stripRegionPrefix(clean);
  const lowerBare = barePath.toLowerCase();

  // 1. Global non-regional paths (Guides, Legal, About, Contact, Methodology) should NOT sit under /us, /uk, /eu
  if (hasExplicitRegion && isGlobalNonRegionalPath(lowerBare)) {
    return {
      indexable: false,
      robots: 'noindex, follow',
      marketValid: false,
      redirectTo: lowerBare,
      qualityScore: 0,
      batchWave: 1,
      region,
      barePath: lowerBare,
    };
  }

  // 2. Core Platform, Smart Buyer Tools & Legal Routes
  if (INDEXABLE_CORE_PATHS.has(lowerBare) || INDEXABLE_LEGAL_PATHS.has(lowerBare)) {
    return {
      indexable: true,
      robots: 'index, follow',
      marketValid: true,
      redirectTo: null,
      qualityScore: 100,
      batchWave: 1,
      region,
      barePath: lowerBare,
    };
  }

  // 3. Editorial Guides (/guides/:slug)
  const guideMatch = lowerBare.match(/^\/guides\/([a-z0-9-]+)$/);
  if (guideMatch) {
    const exists = GUIDES_DATA.some((g) => g.slug.toLowerCase() === guideMatch[1]);
    return {
      indexable: exists,
      robots: exists ? 'index, follow' : 'noindex, nofollow',
      marketValid: exists,
      redirectTo: null,
      qualityScore: exists ? 95 : 0,
      batchWave: 1,
      region: null,
      barePath: lowerBare,
    };
  }

  // 4. Dedicated Brand Hubs (/(us|uk|eu)?/vehicles/:brand)
  const brandMatch = lowerBare.match(/^\/vehicles\/([a-z0-9-]+)$/);
  if (brandMatch) {
    const brand = getBrandBySlug(brandMatch[1]);
    if (!brand) {
      return {
        indexable: false,
        robots: 'noindex, nofollow',
        marketValid: false,
        redirectTo: null,
        qualityScore: 0,
        batchWave: 99,
        region,
        barePath: lowerBare,
      };
    }
    if (region && !isBrandAvailableInRegion(brand, region)) {
      return {
        indexable: false,
        robots: 'noindex, nofollow',
        marketValid: false,
        redirectTo: buildRegionalPath(lowerBare, brand.primaryRegion),
        qualityScore: 0,
        batchWave: 99,
        region,
        barePath: lowerBare,
      };
    }
    const indexable = isIndexableBrandHub(brand, region);
    return {
      indexable,
      robots: indexable ? 'index, follow' : 'noindex, follow',
      marketValid: true,
      redirectTo: hasExplicitRegion ? null : buildRegionalPath(lowerBare, brand.primaryRegion),
      qualityScore: indexable ? 90 : 55,
      batchWave: 1,
      region: region || brand.primaryRegion,
      barePath: lowerBare,
    };
  }

  // 5. Primary Flagship Vehicle Dossier (/(us|uk|eu)?/tco/:presetId)
  const tcoMatch = lowerBare.match(/^\/tco\/([^/]+)$/);
  if (tcoMatch) {
    const preset = VALID_PRESET_MAP.get(tcoMatch[1]);
    if (!preset) {
      return {
        indexable: false,
        robots: 'noindex, nofollow',
        marketValid: false,
        redirectTo: null,
        qualityScore: 0,
        batchWave: 99,
        region,
        barePath: lowerBare,
      };
    }
    const gate = computePresetQualityGate(preset, { region, routeKind: 'tco' });
    if (!gate.marketValid) {
      return {
        indexable: false,
        robots: 'noindex, nofollow',
        marketValid: false,
        redirectTo: buildRegionalPath(lowerBare, preset.primaryRegion),
        qualityScore: 0,
        batchWave: 99,
        region,
        barePath: lowerBare,
      };
    }
    const indexable = gate.passed && gate.batchWave <= maxWave;
    return {
      indexable,
      robots: indexable ? 'index, follow' : 'noindex, follow',
      marketValid: true,
      redirectTo: hasExplicitRegion ? null : buildRegionalPath(lowerBare, preset.primaryRegion),
      qualityScore: gate.score,
      batchWave: gate.batchWave,
      region: region || preset.primaryRegion,
      barePath: lowerBare,
    };
  }

  // 6. Type-Specific PPI Checklist (/(us|uk|eu)?/checklist/:presetId)
  const ppiMatch = lowerBare.match(/^\/checklist\/([^/]+)$/);
  if (ppiMatch) {
    const preset = VALID_PRESET_MAP.get(ppiMatch[1]);
    if (!preset) {
      return {
        indexable: false,
        robots: 'noindex, nofollow',
        marketValid: false,
        redirectTo: null,
        qualityScore: 0,
        batchWave: 99,
        region,
        barePath: lowerBare,
      };
    }
    const gate = computePresetQualityGate(preset, { region, routeKind: 'checklist' });
    if (!gate.marketValid) {
      return {
        indexable: false,
        robots: 'noindex, nofollow',
        marketValid: false,
        redirectTo: buildRegionalPath(lowerBare, preset.primaryRegion),
        qualityScore: 0,
        batchWave: 99,
        region,
        barePath: lowerBare,
      };
    }
    const indexable = hasExplicitRegion && gate.passed && gate.batchWave <= maxWave;
    return {
      indexable,
      robots: indexable ? 'index, follow' : 'noindex, follow',
      marketValid: true,
      redirectTo: hasExplicitRegion ? null : buildRegionalPath(lowerBare, preset.primaryRegion),
      qualityScore: gate.score,
      batchWave: gate.batchWave,
      region: region || preset.primaryRegion,
      barePath: lowerBare,
    };
  }

  // 7. Vehicle × OBD-II Fault Dossiers (/(us|uk|eu)?/obd/:presetId/:code)
  const obdMatch = lowerBare.match(/^\/obd\/([^/]+)\/([^/]+)$/);
  if (obdMatch) {
    const preset = VALID_PRESET_MAP.get(obdMatch[1]);
    const code = obdMatch[2].toUpperCase();
    if (!preset || !VALID_OBD_MAP.has(code)) {
      return {
        indexable: false,
        robots: 'noindex, nofollow',
        marketValid: false,
        redirectTo: null,
        qualityScore: 0,
        batchWave: 99,
        region,
        barePath: lowerBare,
      };
    }
    const gate = computePresetQualityGate(preset, { code, region, routeKind: 'obd' });
    if (!gate.marketValid) {
      return {
        indexable: false,
        robots: 'noindex, nofollow',
        marketValid: false,
        redirectTo: buildRegionalPath(lowerBare, preset.primaryRegion),
        qualityScore: 0,
        batchWave: 99,
        region,
        barePath: lowerBare,
      };
    }
    const indexable = hasExplicitRegion && gate.passed && gate.batchWave <= maxWave;
    return {
      indexable,
      robots: indexable ? 'index, follow' : 'noindex, follow',
      marketValid: true,
      redirectTo: hasExplicitRegion ? null : buildRegionalPath(lowerBare, preset.primaryRegion),
      qualityScore: gate.score,
      batchWave: gate.batchWave,
      region: region || preset.primaryRegion,
      barePath: lowerBare,
    };
  }

  // 8. Secondary combinatorial permutations (/risk-matrix/:id, /compare/:a-vs-:b, /reviews)
  return {
    indexable: !ADSENSE_CURATED_INDEXING,
    robots: ADSENSE_CURATED_INDEXING ? 'noindex, follow' : 'index, follow',
    marketValid: true,
    redirectTo: null,
    qualityScore: 60,
    batchWave: 3,
    region: region || 'US',
    barePath: lowerBare,
  };
}

/**
 * Resolves `<meta name="robots">` directive (`'index, follow'`, `'noindex, follow'`, or `'noindex, nofollow'`)
 * for any canonical or regional route path.
 */
export function getRobotsDirectiveForPath(rawPathname, options = {}) {
  return evaluateRouteQualityGate(rawPathname, options).robots;
}

/**
 * Quarterly pSEO Kill-Rule evaluator: flags 90+ day zero-impression leaf routes
 * for 301 consolidation to their parent vehicle dossier or `noindex` demotion.
 */
export function evaluateQuarterlyKillRule({
  impressions90d = 0,
  ageDays = 0,
  parentPath = null,
} = {}) {
  if (Number(ageDays) < 90 || Number(impressions90d) > 0) {
    return { action: 'KEEP', targetPath: null };
  }
  if (parentPath) {
    return { action: 'CONSOLIDATE_301', targetPath: parentPath };
  }
  return { action: 'DEMOTE_NOINDEX', targetPath: null };
}

export { SUPPORTED_REGIONS };
