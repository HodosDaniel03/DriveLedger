/**
 * DriveLedger | Curated SEO & AdSense Indexing Governance
 *
 * Single source of truth controlling which routes receive `index, follow` and
 * appear in `public/sitemap.xml` vs. `noindex, follow` (remaining 100% functional
 * for interactive users without diluting site-wide content quality with combinatorial templates).
 */

import { VEHICLE_PRESETS } from '../data/vehiclePresets.js';
import { BRAND_DIRECTORY, getBrandBySlug } from '../data/brandDirectory.js';
import { GUIDES_DATA } from '../data/guidesData.js';

export const ADSENSE_CURATED_INDEXING = true;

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

export const INDEXABLE_CORE_PATHS = new Set([
  '/',
  '/tco',
  '/risk-matrix',
  '/obd-estimator',
  '/compare',
  '/checklist',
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

export function isDuplicatePresetId(presetId) {
  if (!presetId) return false;
  return DUPLICATE_PRESET_IDS.has(String(presetId).trim().toLowerCase());
}

export function getCanonicalIndexablePresets() {
  return VEHICLE_PRESETS.filter((p) => !isDuplicatePresetId(p.id));
}

export function countDistinctBrandModels(brandEntryOrSlug) {
  const brand =
    typeof brandEntryOrSlug === 'string'
      ? getBrandBySlug(brandEntryOrSlug)
      : brandEntryOrSlug;
  if (!brand || !Array.isArray(brand.models)) return 0;
  return brand.models.filter((m) => !isDuplicatePresetId(m.id)).length;
}

export function isIndexableBrandHub(brandEntryOrSlug) {
  if (!ADSENSE_CURATED_INDEXING) return true;
  return countDistinctBrandModels(brandEntryOrSlug) >= MIN_INDEXABLE_BRAND_MODELS;
}

export function getIndexableBrands() {
  return BRAND_DIRECTORY.filter((b) => isIndexableBrandHub(b));
}

export function isIndexablePresetTco(presetId) {
  if (!presetId) return false;
  const key = String(presetId).trim().toLowerCase();
  if (!VALID_PRESET_MAP.has(key)) return false;
  if (!ADSENSE_CURATED_INDEXING) return true;
  return !DUPLICATE_PRESET_IDS.has(key);
}

/**
 * Resolves `<meta name="robots">` directive (`'index, follow'` vs `'noindex, follow'`)
 * for any canonical route path.
 */
export function getRobotsDirectiveForPath(rawPathname) {
  const clean =
    String(rawPathname || '/')
      .split('?')[0]
      .split('#')[0]
      .trim()
      .replace(/\/+$/, '') || '/';
  const lower = clean.toLowerCase();

  if (INDEXABLE_CORE_PATHS.has(lower) || INDEXABLE_LEGAL_PATHS.has(lower)) {
    return 'index, follow';
  }

  // Editorial Guides (/guides/:slug)
  const guideMatch = lower.match(/^\/guides\/([a-z0-9-]+)$/);
  if (guideMatch) {
    const exists = GUIDES_DATA.some((g) => g.slug.toLowerCase() === guideMatch[1]);
    return exists ? 'index, follow' : 'noindex, nofollow';
  }

  // Dedicated Brand Hubs (/vehicles/:brand)
  const brandMatch = lower.match(/^\/vehicles\/([a-z0-9-]+)$/);
  if (brandMatch) {
    const brand = getBrandBySlug(brandMatch[1]);
    if (!brand) return 'noindex, nofollow';
    return isIndexableBrandHub(brand) ? 'index, follow' : 'noindex, follow';
  }

  // Primary Flagship Vehicle Dossier (/tco/:presetId)
  const tcoMatch = lower.match(/^\/tco\/([^/]+)$/);
  if (tcoMatch) {
    return isIndexablePresetTco(tcoMatch[1]) ? 'index, follow' : 'noindex, follow';
  }

  // All combinatorial / secondary permutations (/risk-matrix/:id, /checklist/:id,
  // /risk-matrix/:id/:bracket, /compare/:a-vs-:b, /obd/:id/:code, /reviews, etc.)
  if (!ADSENSE_CURATED_INDEXING) {
    return 'index, follow';
  }
  return 'noindex, follow';
}
