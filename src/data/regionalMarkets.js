/**
 * DriveLedger | Multi-Region Market Availability, Currency & Hreflang Routing Engine
 *
 * Canonical single source of truth mapping all 35 automotive brands and 179+ vehicle
 * configurations to the geographic markets where they are genuinely sold (US, UK, EU),
 * resolving primary market currency ($ USD, £ GBP, € EUR), distance units, official
 * regulatory authorities, and regional URL prefixes (/us, /uk, /eu).
 */

export const SUPPORTED_REGIONS = Object.freeze(['US', 'UK', 'EU']);

export const REGION_SEO_CONFIG = Object.freeze({
  US: Object.freeze({
    id: 'US',
    slug: 'us',
    prefix: '/us',
    hreflang: 'en-us',
    htmlLang: 'en-US',
    locale: 'en-US',
    label: 'United States',
    shortLabel: 'US ($ · mi)',
    currencySymbol: '$',
    currencyCode: 'USD',
    currencyRate: 1.0,
    distanceUnit: 'mi',
    distanceUnitLong: 'miles',
    distanceFactor: 1.0,
    efficiencyUnit: 'MPG (US)',
    evEfficiencyUnit: 'kWh/100mi',
    govAuthorityCode: 'NHTSA_EPA',
    govAuthorityLabel: 'NHTSA Safety Recalls & EPA FuelEconomy.gov',
  }),
  UK: Object.freeze({
    id: 'UK',
    slug: 'uk',
    prefix: '/uk',
    hreflang: 'en-gb',
    htmlLang: 'en-GB',
    locale: 'en-GB',
    label: 'United Kingdom',
    shortLabel: 'UK (£ · mi)',
    currencySymbol: '£',
    currencyCode: 'GBP',
    currencyRate: 0.79,
    distanceUnit: 'mi',
    distanceUnitLong: 'miles',
    distanceFactor: 1.0,
    efficiencyUnit: 'MPG (UK)',
    evEfficiencyUnit: 'kWh/100mi',
    govAuthorityCode: 'DVSA_MOT',
    govAuthorityLabel: 'UK DVSA MOT History & Defect Telemetry',
  }),
  EU: Object.freeze({
    id: 'EU',
    slug: 'eu',
    prefix: '/eu',
    hreflang: 'en',
    htmlLang: 'en',
    locale: 'en-IE',
    label: 'Europe',
    shortLabel: 'EU (€ · km)',
    currencySymbol: '€',
    currencyCode: 'EUR',
    currencyRate: 0.92,
    distanceUnit: 'km',
    distanceUnitLong: 'kilometers',
    distanceFactor: 1.609344,
    efficiencyUnit: 'L/100km',
    evEfficiencyUnit: 'kWh/100km',
    govAuthorityCode: 'EU_SAFETY_GATE',
    govAuthorityLabel: 'EU Safety Gate (RAPEX) Vehicle Recall Registry',
  }),
});

/**
 * Brands exclusively sold in continental Europe under this badge (Opel is Vauxhall in UK).
 */
const EU_ONLY_BRANDS = new Set(['opel']);

/**
 * Brands sold across Europe and the United Kingdom, absent from the modern US passenger market.
 */
const EU_UK_ONLY_BRANDS = new Set([
  'peugeot',
  'citroen',
  'renault',
  'dacia',
  'skoda',
  'seat',
  'cupra',
  'ds-automobiles',
  'suzuki',
  'smart',
]);

/**
 * British-heritage marques whose primary editorial/search benchmark currency is GBP (£).
 */
const UK_PRIMARY_BRANDS = new Set(['land-rover', 'jaguar', 'mini']);

/**
 * Marques whose primary flagship search market is North America ($ USD) when global models exist.
 */
const US_PRIMARY_BRANDS = new Set([
  'ford',
  'chevrolet',
  'jeep',
  'tesla',
  'toyota',
  'honda',
  'mazda',
  'subaru',
  'lexus',
  'nissan',
  'hyundai',
  'kia',
  'mitsubishi',
]);

/**
 * Explicit per-preset market overrides where a model configuration differs from brand defaults.
 */
const EXPLICIT_PRESET_MARKETS = Object.freeze({
  // US-exclusive or US-primary trucks & muscle cars
  'ford-f150-ecoboost': { markets: ['US'], primaryRegion: 'US' },
  'chevrolet-camaro-20-turbo': { markets: ['US', 'EU'], primaryRegion: 'US' },

  // Global 3-market petrol, hybrid, PHEV, and BEV models
  'vw-golf-gti-ea888': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'vw-arteon-20-tsi-r-line': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'vw-id4-pro-77kwh': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'vw-id4-pro-bev-norm': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'bmw-330i-g20': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'bmw-m340i-b58': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'audi-a4-20-tfsi': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'audi-a5-20-tfsi': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'mercedes-c-class-c300': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'porsche-macan-20t': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'porsche-macan-s-30t': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'porsche-cayenne-30-v6': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'toyota-corolla-18-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'toyota-camry-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'toyota-rav4-25-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'toyota-prius-gen3-18-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'tesla-model-3-lr': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'tesla-model-y-lr': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'tesla-model-s-long-range': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'hyundai-tucson-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'hyundai-kona-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'kia-sportage-16-t-gdi-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'kia-niro-16-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'mazda-3-20-skyactiv-g': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'mazda-cx5-skyactiv': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'honda-civic-15-vtec': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'honda-crv-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'nissan-leaf-40kwh': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'subaru-outback-25i': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'lexus-nx-300h': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'lexus-nx-350h-ecvt-norm': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'mitsubishi-outlander-phev-20': { markets: ['US', 'UK', 'EU'], primaryRegion: 'UK' },
  'alfa-stelvio-20-turbo-q4': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'volvo-xc40-b4-mild-hybrid': { markets: ['US', 'UK', 'EU'], primaryRegion: 'EU' },
  'volvo-xc60-t8-phev-norm': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
  'mini-cooper-f56-15-b38': { markets: ['UK', 'EU', 'US'], primaryRegion: 'UK' },
  'fiat-500-12-fire': { markets: ['EU', 'UK'], primaryRegion: 'EU' },
  'chevy-cruze-20-vcdi': { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' },
});

function normalizeBrandToken(brandName) {
  return String(brandName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function normalizeRegionId(regionId, fallback = 'US') {
  if (!regionId || typeof regionId !== 'string') return fallback;
  const upper = regionId.trim().toUpperCase();
  return SUPPORTED_REGIONS.includes(upper) ? upper : fallback;
}

export function getRegionSeoConfig(regionId = 'US') {
  const norm = normalizeRegionId(regionId, 'US');
  return REGION_SEO_CONFIG[norm] || REGION_SEO_CONFIG.US;
}

/**
 * Resolves the geographic markets (`['US' | 'UK' | 'EU']`) and `primaryRegion`
 * for any vehicle preset based on explicit catalog overrides, brand geography, and powertrain.
 */
export function resolvePresetMarkets(preset) {
  if (!preset || typeof preset !== 'object') {
    return { markets: ['US', 'UK', 'EU'], primaryRegion: 'US' };
  }

  if (Array.isArray(preset.markets) && preset.markets.length > 0 && preset.primaryRegion) {
    const validMarkets = preset.markets
      .map((m) => normalizeRegionId(m, null))
      .filter(Boolean);
    if (validMarkets.length > 0) {
      const primary = validMarkets.includes(preset.primaryRegion)
        ? preset.primaryRegion
        : validMarkets[0];
      return { markets: validMarkets, primaryRegion: primary };
    }
  }

  const presetId = String(preset.id || '').trim().toLowerCase();
  if (EXPLICIT_PRESET_MARKETS[presetId]) {
    const entry = EXPLICIT_PRESET_MARKETS[presetId];
    return {
      markets: [...entry.markets],
      primaryRegion: entry.primaryRegion,
    };
  }

  const brandSlug = normalizeBrandToken(preset.brand);

  // 1. Opel is strictly continental EU (sold under Vauxhall in UK, absent in US)
  if (EU_ONLY_BRANDS.has(brandSlug) || presetId.startsWith('opel-')) {
    return { markets: ['EU'], primaryRegion: 'EU' };
  }

  // 2. EU + UK marques absent from US market
  if (EU_UK_ONLY_BRANDS.has(brandSlug)) {
    return { markets: ['EU', 'UK'], primaryRegion: 'EU' };
  }

  // 3. British marques (Land Rover, Jaguar, Mini) — diesels are UK/EU
  if (UK_PRIMARY_BRANDS.has(brandSlug)) {
    const isDiesel =
      String(preset.powertrain || '').toLowerCase().includes('diesel') ||
      String(preset.fuelType || '').toLowerCase().includes('diesel');
    return isDiesel
      ? { markets: ['UK', 'EU'], primaryRegion: 'UK' }
      : { markets: ['UK', 'EU', 'US'], primaryRegion: 'UK' };
  }

  // 4. Passenger diesels and explicitly tagged EU/UK compact configurations
  const isDiesel =
    String(preset.powertrain || '').toLowerCase().includes('diesel') ||
    String(preset.fuelType || '').toLowerCase().includes('diesel');
  const seg = String(preset.segment || '');
  const isEuTagged = /\b(EU|UK|Europe|European|Autobahn|Supermini)\b/i.test(seg);

  if (isDiesel || isEuTagged) {
    return { markets: ['EU', 'UK'], primaryRegion: 'EU' };
  }

  // 5. Remaining EU/UK-specific downsized petrol/hybrid nameplates inside global brands
  const euUkOnlyPattern =
    /(focus-10|focus-mk4|fiesta|puma|mondeo|kuga|qashqai|juke|yaris|auris|avensis|c-hr-18|jazz|hrv-15|skyactiv-x|is300h|panda|punto|tipo|i20-|rio-12|golf-15|passat-b8-15|polo-|tiguan-15|t-roc|id3-|118i|218i|a1-10|a3-15|a3-35|a200-|cla200-)/i;
  if (euUkOnlyPattern.test(presetId)) {
    return { markets: ['EU', 'UK'], primaryRegion: 'EU' };
  }

  // 6. Global model default
  const primaryRegion = US_PRIMARY_BRANDS.has(brandSlug) ? 'US' : 'EU';
  return { markets: ['US', 'UK', 'EU'], primaryRegion };
}

/**
 * Aggregates market availability and primary region across all models of a brand.
 */
export function resolveBrandMarkets(brandNameOrSlug, models = []) {
  const brandSlug = normalizeBrandToken(brandNameOrSlug);

  if (EU_ONLY_BRANDS.has(brandSlug)) {
    return { markets: ['EU'], primaryRegion: 'EU' };
  }

  const marketSet = new Set();
  for (const model of models) {
    const resolved = resolvePresetMarkets(model);
    for (const m of resolved.markets) {
      marketSet.add(m);
    }
  }

  if (marketSet.size === 0) {
    if (EU_UK_ONLY_BRANDS.has(brandSlug)) {
      return { markets: ['EU', 'UK'], primaryRegion: 'EU' };
    }
    if (UK_PRIMARY_BRANDS.has(brandSlug)) {
      return { markets: ['UK', 'EU'], primaryRegion: 'UK' };
    }
    return {
      markets: ['US', 'UK', 'EU'],
      primaryRegion: US_PRIMARY_BRANDS.has(brandSlug) ? 'US' : 'EU',
    };
  }

  const orderedMarkets = SUPPORTED_REGIONS.filter((r) => marketSet.has(r));
  let primaryRegion = 'EU';
  if (UK_PRIMARY_BRANDS.has(brandSlug) && marketSet.has('UK')) {
    primaryRegion = 'UK';
  } else if (US_PRIMARY_BRANDS.has(brandSlug) && marketSet.has('US')) {
    primaryRegion = 'US';
  } else if (marketSet.has('EU')) {
    primaryRegion = 'EU';
  } else {
    primaryRegion = orderedMarkets[0];
  }

  return {
    markets: orderedMarkets,
    primaryRegion,
  };
}

export function isPresetAvailableInRegion(preset, regionId) {
  const reg = normalizeRegionId(regionId, null);
  if (!reg) return false;
  const { markets } = resolvePresetMarkets(preset);
  return markets.includes(reg);
}

export function isBrandAvailableInRegion(brand, regionId) {
  const reg = normalizeRegionId(regionId, null);
  if (!reg || !brand) return false;
  const markets = Array.isArray(brand.markets)
    ? brand.markets
    : resolveBrandMarkets(brand.slug || brand.name, brand.models || []).markets;
  return markets.includes(reg);
}

/**
 * Formats a baseline USD amount into the target regional currency ($ USD, £ GBP, € EUR).
 */
export function formatRegionalCurrency(usdAmount, regionId = 'US') {
  const cfg = getRegionSeoConfig(regionId);
  const num = Number(usdAmount);
  const converted = Number.isFinite(num) ? Math.round(Math.max(0, num) * cfg.currencyRate) : 0;
  return `${cfg.currencySymbol}${converted.toLocaleString('en-US')}`;
}

/**
 * Formats a baseline distance in miles into the target regional unit (mi for US/UK, km for EU).
 */
export function formatRegionalDistance(milesAmount, regionId = 'US', { longUnit = false } = {}) {
  const cfg = getRegionSeoConfig(regionId);
  const num = Number(milesAmount);
  const rawConverted = Number.isFinite(num) ? Math.max(0, num) * cfg.distanceFactor : 0;
  const rounded =
    cfg.id === 'EU' && rawConverted >= 1000
      ? Math.round(rawConverted / 500) * 500
      : Math.round(rawConverted);
  const unit = longUnit ? cfg.distanceUnitLong : cfg.distanceUnit;
  return `${rounded.toLocaleString('en-US')} ${unit}`;
}

/**
 * Routes that remain global single-canonical URLs without /us, /uk, /eu prefixing.
 */
const GLOBAL_SINGLE_CANONICAL_PREFIXES = [
  '/guides',
  '/blog',
  '/privacy',
  '/terms',
  '/cookies',
  '/disclaimer',
  '/affiliate-disclosure',
  '/do-not-sell',
  '/about',
  '/contact',
  '/methodology',
  '/reviews',
  '/og',
  '/api',
];

export function isGlobalNonRegionalPath(pathname) {
  const clean =
    String(pathname || '/')
      .split('?')[0]
      .split('#')[0]
      .trim()
      .replace(/\/+$/, '') || '/';
  const lower = clean.toLowerCase();
  return GLOBAL_SINGLE_CANONICAL_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}/`)
  );
}

const REGION_PATH_REGEX = /^\/(us|uk|eu)(?:\/(.*))?$/i;

/**
 * Strips an optional leading `/us`, `/uk`, or `/eu` segment from a pathname.
 * Example:
 *   `/eu/vehicles/opel` -> `{ region: 'EU', hasExplicitRegion: true, barePath: '/vehicles/opel' }`
 *   `/uk`               -> `{ region: 'UK', hasExplicitRegion: true, barePath: '/' }`
 *   `/vehicles/opel`    -> `{ region: null, hasExplicitRegion: false, barePath: '/vehicles/opel' }`
 */
export function stripRegionPrefix(pathname) {
  const raw = String(pathname || '/')
    .split('?')[0]
    .split('#')[0]
    .trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  const match = normalized.match(REGION_PATH_REGEX);
  if (!match) {
    const bare = normalized.replace(/\/+$/, '') || '/';
    return {
      region: null,
      hasExplicitRegion: false,
      barePath: bare,
    };
  }
  const region = match[1].toUpperCase();
  const rest = (match[2] || '').replace(/\/+$/, '');
  return {
    region,
    hasExplicitRegion: true,
    barePath: rest ? `/${rest}` : '/',
  };
}

/**
 * Builds a regional pathname (`/us/...`, `/uk/...`, `/eu/...`) for regionalized routes,
 * while keeping global editorial & legal paths unprefixed.
 */
export function buildRegionalPath(bareOrPrefixedPath, regionId = null) {
  const { barePath } = stripRegionPrefix(bareOrPrefixedPath);
  if (!regionId || isGlobalNonRegionalPath(barePath)) {
    return barePath;
  }
  const cfg = getRegionSeoConfig(regionId);
  if (barePath === '/') {
    return cfg.prefix;
  }
  return `${cfg.prefix}${barePath}`;
}

const EU_ISO_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
  'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'NO', 'CH', 'IS',
]);

/**
 * Maps an ISO-3166-1 alpha-2 country code (e.g. Cloudflare `CF-IPCountry`) to US, UK, or EU.
 */
export function resolveCountryToRegion(countryCode, fallback = 'US') {
  if (!countryCode || typeof countryCode !== 'string') return fallback;
  const upper = countryCode.trim().toUpperCase();
  if (upper === 'GB' || upper === 'UK' || upper === 'IM' || upper === 'JE' || upper === 'GG') {
    return 'UK';
  }
  if (EU_ISO_COUNTRIES.has(upper)) {
    return 'EU';
  }
  if (upper === 'US' || upper === 'CA' || upper === 'PR') {
    return 'US';
  }
  return fallback;
}
