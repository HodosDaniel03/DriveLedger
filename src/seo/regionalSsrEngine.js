/**
 * DriveLedger v3.0 | Pure Web-Standard Regional Edge SSR & Dynamic Open Graph Engine
 *
 * Shared between the Cloudflare Worker (`src/worker/index.js`) and Node verification suites.
 * Contains zero Node-only built-ins (`node:fs`, `node:path`) so it runs natively at the Edge.
 */

import { VEHICLE_PRESETS } from '../data/vehiclePresets.js';
import {
  BRAND_DIRECTORY,
  getBrandBySlug,
  getBrandModelsForRegion,
  computeBrandTelemetrySummary,
} from '../data/brandDirectory.js';
import { OBD_CODES, calculateObdWorkshopEstimate } from '../data/obdCodes.js';
import {
  MAINTENANCE_COMPONENTS,
  calculateTcoProjection,
  evaluateComponentHealth,
  filterComponentsForPowertrain,
  calculateMaintenanceReserve,
  calculateReliabilityScore,
} from '../data/maintenanceData.js';
import { getKnownIssuesForEngine } from '../data/vehicles/index.js';
import { generatePpiChecklist } from '../data/breakEvenAndPpi.js';
import {
  parseCompareMatchupPath,
  parseRiskMileagePath,
  isObdCompatibleWithVehicle,
} from '../data/seoMatrixData.js';
import {
  SUPPORTED_REGIONS,
  REGION_SEO_CONFIG,
  getRegionSeoConfig,
  stripRegionPrefix,
  buildRegionalPath,
  formatRegionalCurrency,
  formatRegionalDistance,
  isPresetAvailableInRegion,
  isBrandAvailableInRegion,
  isGlobalNonRegionalPath,
} from '../data/regionalMarkets.js';
import { evaluateRouteQualityGate } from '../config/seoIndexingConfig.js';
import { MONETIZATION_CONFIG } from '../config/monetizationConfig.js';
import { buildPublicSellerDossierPayload } from '../data/garageCalendarAndDossierEngine.js';

export const SITE_ORIGIN = `https://${MONETIZATION_CONFIG.domain || 'mydriveledger.com'}`;
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.png`;
export const SSR_LAST_MODIFIED = '2026-12-17';

const PRESET_MAP = new Map(VEHICLE_PRESETS.map((p) => [p.id.toLowerCase(), p]));
const OBD_MAP = new Map(OBD_CODES.map((c) => [c.code.toUpperCase(), c]));

export function escapeHtml(unsafe) {
  if (unsafe == null) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeEdgePresetTelemetry(preset, odometerOverrideMiles = null) {
  const safePreset = preset || VEHICLE_PRESETS[0];
  const odoMiles =
    Number(odometerOverrideMiles) > 0
      ? Number(odometerOverrideMiles)
      : Math.max(0, Number(safePreset.defaultOdometerMiles) || 48000);

  const tco = calculateTcoProjection({
    purchasePriceUsd: safePreset.purchasePriceUsd,
    odometerMiles: odoMiles,
    annualDistanceMiles: safePreset.annualDistanceMiles,
    mpgUs: safePreset.mpgUs,
    isEv: safePreset.isEv,
    powertrainType: safePreset.powertrainType || safePreset.powertrain,
    vehicle: safePreset,
    fuelPriceUsdGal: safePreset.defaultFuelPriceUsdGal,
    annualInsuranceUsd: safePreset.annualInsuranceUsd,
    baseAnnualMaintenanceUsd: safePreset.baseAnnualMaintenanceUsd,
    maintenanceWearFactor: safePreset.maintenanceWearFactor,
    downPaymentPct: 20,
    aprPct: 6.2,
    loanTermMonths: 60,
    horizonYears: 5,
    residualCurve10Yr: safePreset.residualCurve10Yr,
  });

  const relevantComponents = filterComponentsForPowertrain(MAINTENANCE_COMPONENTS, safePreset);
  const evaluated = relevantComponents
    .map((comp) => {
      const health = evaluateComponentHealth({
        component: comp,
        physicalOdometerMiles: odoMiles,
        urbanTripSharePct: 45,
        oilIntervalId: 'standard',
        serviceHistoryId: 'verified',
        transmissionId: safePreset.transmission || 'dct-dsg',
        maintenanceWearFactor: safePreset.maintenanceWearFactor,
        vehicle: safePreset,
      });
      return health ? { ...comp, comp, health, ...health } : null;
    })
    .filter(Boolean);

  const knownIssues = getKnownIssuesForEngine(safePreset.id) || [];
  const reliabilityScore = calculateReliabilityScore({
    evaluatedComponents: evaluated,
    vehicle: safePreset,
    physicalOdometerMiles: odoMiles,
    scheduleMode: 'preventative',
    knownIssues,
  });

  const reserve12MoUsd = Math.round(
    Number(
      calculateMaintenanceReserve({
        evaluatedComponents: evaluated,
        workshopTier: 'independent',
        annualDistanceMiles: safePreset.annualDistanceMiles || 12000,
        maintenanceWearFactor: safePreset.maintenanceWearFactor,
        vehicle: safePreset,
        scheduleMode: 'preventative',
      })
    ) ||
      safePreset.baseAnnualMaintenanceUsd ||
      650
  );

  return {
    odometerMiles: odoMiles,
    total5YrTcoUsd: Math.round(tco.totalEconomicCostUsd),
    monthlyTcoUsd: Math.round(tco.monthlyEconomicCostUsd),
    depreciation5YrUsd: Math.round(tco.totalDepreciationUsd),
    maintenance5YrUsd: Math.round(tco.totalMaintenanceUsd),
    fuel5YrUsd: Math.round(tco.totalFuelUsd),
    reliabilityScore,
    reserve12MoUsd,
    knownIssues,
    evaluated,
  };
}

function buildHreflangList(barePath, allowedRegions, defaultRegion) {
  const validRegions = SUPPORTED_REGIONS.filter((r) => allowedRegions.includes(r));
  const links = validRegions.map((reg) => ({
    hreflang: REGION_SEO_CONFIG[reg].hreflang,
    href: `${SITE_ORIGIN}${buildRegionalPath(barePath, reg)}`,
  }));
  const xDefReg = validRegions.includes(defaultRegion) ? defaultRegion : validRegions[0] || 'US';
  links.push({
    hreflang: 'x-default',
    href:
      barePath === '/'
        ? `${SITE_ORIGIN}/`
        : `${SITE_ORIGIN}${buildRegionalPath(barePath, xDefReg)}`,
  });
  return links;
}

const BRAND_GAUGE_SVG = `<svg class="dl-pr-logo" viewBox="0 0 64 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke="#10B981" stroke-width="5.4" stroke-linecap="butt" fill="none"><path d="M 9 31 A 23 23 0 0 1 11.33 20.92" /><path d="M 12.24 19.22 A 23 23 0 0 1 19.41 11.75" /><path d="M 21.06 10.77 A 23 23 0 0 1 31.04 8.02" /><path d="M 32.96 8.02 A 23 23 0 0 1 42.94 10.77" /><path d="M 44.59 11.75 A 23 23 0 0 1 51.76 19.22" /><path d="M 52.67 20.92 A 23 23 0 0 1 55 31" /></g><path d="M 17.88 29.52 A 14.2 14.2 0 0 1 40.35 19.51" stroke="#10B981" stroke-width="2.8" stroke-linecap="round" fill="none" /><polygon points="34.18,26.55 46.57,17.89 36.66,29.30" fill="#10B981" /><circle cx="32" cy="31" r="4.2" stroke="#10B981" stroke-width="2.6" fill="none" /></svg>`;

/**
 * Builds zero-nested-div semantic `<main data-prerendered="true">` HTML shell for Edge SSR.
 */
export function buildRegionalEdgeShell({
  region = 'US',
  barePath = '/',
  title = '',
  description = '',
  eyebrow = '',
  belowFoldHtml = '',
}) {
  const regCfg = getRegionSeoConfig(region);
  const navLinks = [
    { href: buildRegionalPath('/', region), label: 'Overview' },
    { href: buildRegionalPath('/tco', region), label: 'Cost Calculator' },
    { href: buildRegionalPath('/risk-matrix', region), label: 'Maintenance' },
    { href: buildRegionalPath('/obd-estimator', region), label: 'OBD-II Lookup' },
    { href: '/guides', label: 'Guides' },
  ]
    .map((item) => `<li><a class="dl-pr-pill" href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a></li>`)
    .join('');

  const quickChips = [
    { href: buildRegionalPath('/tco', region), label: '5-Year TCO Calculator' },
    { href: buildRegionalPath('/car-finder', region), label: '5-Step Car Finder Quiz' },
    { href: buildRegionalPath('/checklist', region), label: 'PPI Haggle Checklist' },
    { href: buildRegionalPath('/quote-checker', region), label: 'Workshop Quote Checker' },
    { href: buildRegionalPath('/vin-lookup', region), label: 'Free VIN & Recall Check' },
    { href: buildRegionalPath('/compare', region), label: 'Vehicle Comparator' },
    { href: buildRegionalPath('/vehicles', region), label: 'All Regional Models' },
  ]
    .map((item) => `<li><a class="dl-pr-chip" href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a></li>`)
    .join('');

  const regionalFooterLinks = `<nav aria-label="Regional Editions &amp; Tools"><h2>DriveLedger ${escapeHtml(regCfg.label)} (${escapeHtml(regCfg.currencyCode)} · ${escapeHtml(regCfg.distanceUnit)}) Navigation</h2><ul><li><a href="/us">United States ($ · mi · NHTSA)</a></li><li><a href="/uk">United Kingdom (£ · mi · DVSA MOT)</a></li><li><a href="/eu">Europe (€ · km · EU Safety Gate)</a></li><li><a href="${escapeHtml(buildRegionalPath('/quote-checker', region))}">Workshop Quote Fairness Checker</a></li><li><a href="${escapeHtml(buildRegionalPath('/budget-matcher', region))}">Budget &amp; Commute Car Matcher</a></li><li><a href="${escapeHtml(buildRegionalPath('/deal-analyzer', region))}">Listing Deal Score Analyzer</a></li><li><a href="${escapeHtml(buildRegionalPath('/service-log', region))}">Digital Service Log</a></li><li><a href="${escapeHtml(buildRegionalPath('/studio', region))}">9:16 Shorts &amp; Reddit Content Studio</a></li><li><a href="/guides">Technical Buyer Guides</a></li><li><a href="/methodology">Engineering Methodology</a></li></ul></nav>`;

  return `<main data-prerendered="true" data-region="${escapeHtml(regCfg.id)}" class="dl-pr"><header class="dl-pr-header"><nav class="dl-pr-header-inner" aria-label="Main Navigation"><a class="dl-pr-brand" href="${escapeHtml(buildRegionalPath('/', region))}" aria-label="DriveLedger home">${BRAND_GAUGE_SVG}<span class="dl-pr-wordmark">Drive<span class="dl-pr-wordmark-accent">Ledger</span></span></a><ul class="dl-pr-nav-list">${navLinks}</ul><span class="dl-pr-header-pill">${escapeHtml(regCfg.shortLabel)}</span></nav></header><section class="dl-pr-viewport"><article class="dl-pr-hero"><p class="dl-pr-eyebrow">${escapeHtml(eyebrow || `${regCfg.label} · ${regCfg.govAuthorityLabel}`)}</p><h1>${escapeHtml(title)}</h1><p class="dl-pr-sub">${escapeHtml(description)}</p><nav class="dl-pr-quick-links" aria-label="Quick Calculator Links"><ul>${quickChips}</ul></nav></article></section><section class="dl-pr-below-fold" aria-label="Regional Telemetry &amp; Links">${belowFoldHtml}${regionalFooterLinks}</section></main>`;
}

/**
 * Injects Edge SSR metadata, hreflang links, robots tag, JSON-LD, and `<div id="root">` body into `index.html`.
 */
export function applyEdgeSsrToTemplate(templateHtml, doc) {
  let html = templateHtml;
  const escapedTitle = escapeHtml(doc.title);
  const escapedDesc = escapeHtml(doc.description);
  const escapedCanonical = escapeHtml(doc.canonicalUrl);
  const escapedImage = escapeHtml(doc.imageUrl || DEFAULT_OG_IMAGE);
  const escapedRobots = escapeHtml(doc.robots || 'index, follow');

  if (doc.htmlLang) {
    html = html.replace(/<html\s+lang=["'][^"']*["']/i, `<html lang="${escapeHtml(doc.htmlLang)}"`);
  }

  html = html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`);
  html = html.replace(
    /<meta\s+[^>]*name=["']description["'][^>]*>/i,
    `<meta name="description" content="${escapedDesc}" />`
  );

  const robotsTag = `<meta name="robots" content="${escapedRobots}" />`;
  if (/<meta\s+[^>]*name=["']robots["'][^>]*>/i.test(html)) {
    html = html.replace(/<meta\s+[^>]*name=["']robots["'][^>]*>/i, robotsTag);
  } else {
    html = html.replace(/<\/title>/i, `</title>\n  ${robotsTag}`);
  }

  const canonicalTag = `<link rel="canonical" href="${escapedCanonical}" />`;
  if (/<link\s+[^>]*rel=["']canonical["'][^>]*>/i.test(html)) {
    html = html.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i, canonicalTag);
  } else {
    html = html.replace(/<\/head>/i, `  ${canonicalTag}\n</head>`);
  }

  html = html.replace(/\s*<link\s+[^>]*rel=["']alternate["'][^>]*hreflang=["'][^"']+["'][^>]*>/gi, '');
  if (Array.isArray(doc.hreflangLinks) && doc.hreflangLinks.length > 0) {
    const hreflangBlock = doc.hreflangLinks
      .map(
        (alt) =>
          `<link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.href)}" />`
      )
      .join('\n  ');
    html = html.replace(canonicalTag, `${canonicalTag}\n  ${hreflangBlock}`);
  }

  const socialTags = [
    ['property', 'og:title', escapedTitle],
    ['property', 'og:description', escapedDesc],
    ['property', 'og:url', escapedCanonical],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'DriveLedger'],
    ['property', 'og:image', escapedImage],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', escapedTitle],
    ['name', 'twitter:description', escapedDesc],
    ['name', 'twitter:image', escapedImage],
  ];
  const extras = [];
  for (const [attr, name, val] of socialTags) {
    const rx = new RegExp(`<meta\\s+[^>]*${attr}=["']${name}["'][^>]*>`, 'i');
    const tagStr = `<meta ${attr}="${name}" content="${val}" />`;
    if (rx.test(html)) {
      html = html.replace(rx, tagStr);
    } else {
      extras.push(tagStr);
    }
  }
  if (extras.length > 0) {
    html = html.replace(canonicalTag, `${canonicalTag}\n  ${extras.join('\n  ')}`);
  }

  if (doc.jsonLd) {
    const jsonLdScript = `<script id="prerender-jsonld" type="application/ld+json">${JSON.stringify(
      doc.jsonLd
    ).replace(/</g, '\\u003c')}</script>`;
    if (/<script\s+[^>]*id=["']prerender-jsonld["'][^>]*>[\s\S]*?<\/script>/i.test(html)) {
      html = html.replace(
        /<script\s+[^>]*id=["']prerender-jsonld["'][^>]*>[\s\S]*?<\/script>/i,
        jsonLdScript
      );
    } else {
      html = html.replace(/<\/head>/i, `  ${jsonLdScript}\n</head>`);
    }
  }

  if (doc.bodyHtml) {
    html = html.replace(
      /<div\s+id=["']root["'][^>]*>[\s\S]*?<\/div>/i,
      `<div id="root">${doc.bodyHtml}</div>`
    );
  }

  return html;
}

/**
 * Resolves the Edge SSR response contract (`{ status, redirectTo, title, description, ... }`)
 * for any incoming regional or legacy vehicle URL.
 */
export function resolveEdgeSeoDocument(rawPathname, searchParams = null) {
  const { region: explicitRegion, hasExplicitRegion, barePath } = stripRegionPrefix(rawPathname);
  const lowerBare = barePath.toLowerCase();

  // 1. Prevent regional prefixes on global editorial/legal routes (/eu/guides/... -> 301 /guides/...)
  if (hasExplicitRegion && isGlobalNonRegionalPath(lowerBare)) {
    return {
      status: 301,
      redirectTo: lowerBare,
    };
  }

  // 2. Legacy unprefixed brand/vehicle deep links deterministically 301-redirect to their primary market URL
  if (!hasExplicitRegion) {
    const brandLegacy = lowerBare.match(/^\/vehicles\/([a-z0-9-]+)$/);
    if (brandLegacy) {
      const brand = getBrandBySlug(brandLegacy[1]);
      if (!brand) return { status: 404 };
      return {
        status: 301,
        redirectTo: buildRegionalPath(lowerBare, brand.primaryRegion || 'EU'),
      };
    }

    const vehicleLegacy = lowerBare.match(/^\/(tco|checklist|risk-matrix)\/([^/]+)$/);
    if (vehicleLegacy) {
      const preset = PRESET_MAP.get(vehicleLegacy[2]);
      if (!preset) return { status: 404 };
      return {
        status: 301,
        redirectTo: buildRegionalPath(lowerBare, preset.primaryRegion || 'US'),
      };
    }

    const riskBracketLegacy = parseRiskMileagePath(lowerBare);
    if (riskBracketLegacy) {
      const preset = PRESET_MAP.get(riskBracketLegacy.preset);
      if (!preset) return { status: 404 };
      return {
        status: 301,
        redirectTo: buildRegionalPath(lowerBare, preset.primaryRegion || 'US'),
      };
    }

    const obdLegacy = lowerBare.match(/^\/obd\/([^/]+)\/([^/]+)$/);
    if (obdLegacy) {
      const preset = PRESET_MAP.get(obdLegacy[1]);
      const obd = OBD_MAP.get(obdLegacy[2].toUpperCase());
      if (!preset || !obd || !isObdCompatibleWithVehicle(preset, obd)) return { status: 404 };
      return {
        status: 301,
        redirectTo: buildRegionalPath(`/obd/${preset.id}/${obd.code.toLowerCase()}`, preset.primaryRegion || 'US'),
      };
    }

    const compareLegacy = parseCompareMatchupPath(lowerBare);
    if (compareLegacy) {
      const presetA = PRESET_MAP.get(compareLegacy.presetA);
      const targetReg = presetA?.primaryRegion || 'US';
      return {
        status: 301,
        redirectTo: buildRegionalPath(lowerBare, targetReg),
      };
    }

    // Dynamic OG & SSR preview for shared Public Seller Service Dossiers (/dossier/:slug)
    const dossierMatch = rawPathname.match(/^\/dossier\/([a-zA-Z0-9_-]+)\/?$/);
    if (dossierMatch) {
      const dossier = buildPublicSellerDossierPayload({ slug: dossierMatch[1] });
      if (!dossier) return { status: 404 };
      const regCfg = getRegionSeoConfig(dossier.region);
      return {
        status: 200,
        region: dossier.region,
        htmlLang: regCfg.htmlLang,
        robots: 'noindex, follow',
        title: `${dossier.preset.name} (${dossier.verdict.weightedScore}/100 Engine Score) — Verified Seller Service Dossier | DriveLedger`,
        description: `Recorded odometer ${dossier.odometerFormatted}, ${dossier.serviceLogs.length} maintenance entry/entries, 12-mo wear reserve ${dossier.verdict.reserve12MoFormatted}, and independent buyer provenance verification.`,
        canonicalUrl: `${SITE_ORIGIN}/service-log`,
        imageUrl: `${SITE_ORIGIN}/og/vehicle/${regCfg.slug}/${dossier.preset.id}.svg`,
        hreflangLinks: [],
      };
    }

    // Dynamic OG preview override for root/shared garage links (?garage=id1,id2)
    const garageQuery = searchParams?.get?.('garage');
    if (garageQuery) {
      const reg = 'US';
      return {
        status: 200,
        region: reg,
        htmlLang: 'en-US',
        robots: 'noindex, follow',
        title: 'Shared Vehicle Garage & 5-Year TCO Comparison | DriveLedger',
        description: 'Compare real 5-year ownership costs, depreciation curves, and powertrain failure risks across saved garage vehicles.',
        canonicalUrl: `${SITE_ORIGIN}/`,
        imageUrl: `${SITE_ORIGIN}/og/garage.svg?garage=${encodeURIComponent(garageQuery)}`,
        hreflangLinks: buildHreflangList('/', SUPPORTED_REGIONS, 'US'),
      };
    }

    return null; // Let static asset handler serve non-redirected root assets
  }

  const region = explicitRegion || 'US';
  const regCfg = getRegionSeoConfig(region);
  const fmtMoney = (usd) => formatRegionalCurrency(usd, region);
  const fmtDist = (mi) => formatRegionalDistance(mi, region);
  const gate = evaluateRouteQualityGate(rawPathname);

  // 3. Regional Brand Hub (/us|uk|eu/vehicles/:brand)
  const brandMatch = lowerBare.match(/^\/vehicles\/([a-z0-9-]+)$/);
  if (brandMatch) {
    const brand = getBrandBySlug(brandMatch[1]);
    if (!brand) return { status: 404, region };
    if (!isBrandAvailableInRegion(brand, region)) {
      return {
        status: 301,
        redirectTo: buildRegionalPath(lowerBare, brand.primaryRegion || 'EU'),
      };
    }
    const brandTel = computeBrandTelemetrySummary(brand);
    const regionModels = getBrandModelsForRegion(brand, region);
    const topNames = regionModels
      .slice(0, 4)
      .map((m) => m.modelName || m.shortName || m.name)
      .filter((v, i, a) => v && a.indexOf(v) === i)
      .join(', ');

    const canonicalPath = buildRegionalPath(`/vehicles/${brand.slug}`, region);
    const title = `${brand.name} Maintenance Cost ${regCfg.id} (2026): Avg ${fmtMoney(brandTel.avgAnnualMaintenanceUsd)}/yr & 5-Yr TCO | DriveLedger`;
    const description = `2026 ${brand.name} maintenance costs in ${regCfg.label} average ${fmtMoney(brandTel.avgAnnualMaintenanceUsd)}/yr (${fmtMoney(brandTel.avg5YrMaintenanceUsd)} over 5 yrs) with ${fmtMoney(brandTel.avg5YrTcoUsd)} avg 5-yr TCO. Compare ${topNames}, ${regCfg.govAuthorityLabel} watchpoints & repair benchmarks.`;

    const modelRows = regionModels
      .map((m) => {
        const tel = computeEdgePresetTelemetry(m);
        const annualMaint = Math.round(tel.maintenance5YrUsd / 5);
        return `<tr><td><a href="${escapeHtml(buildRegionalPath(`/tco/${m.id}`, region))}">${escapeHtml(m.name)}</a></td><td>${fmtMoney(annualMaint)}/yr</td><td>${fmtMoney(tel.total5YrTcoUsd)} (${fmtMoney(tel.monthlyTcoUsd)}/mo)</td><td>${tel.reliabilityScore}/100</td><td><a href="${escapeHtml(buildRegionalPath(`/checklist/${m.id}`, region))}">PPI Checklist</a></td></tr>`;
      })
      .join('');

    const belowFoldHtml = `<section aria-label="${escapeHtml(brand.name)} ${escapeHtml(regCfg.label)} Telemetry"><h2>${escapeHtml(brand.name)} ${escapeHtml(regCfg.label)} Ownership &amp; Maintenance Table (${escapeHtml(regCfg.currencyCode)})</h2><p>Regional pricing calibrated in <strong>${escapeHtml(regCfg.currencyCode)} (${escapeHtml(regCfg.currencySymbol)})</strong> and <strong>${escapeHtml(regCfg.distanceUnitLong)}</strong>, cross-referenced with <strong>${escapeHtml(regCfg.govAuthorityLabel)}</strong>.</p><table><thead><tr><th>Model &amp; Engine</th><th>Annual Maint.</th><th>5-Year TCO</th><th>Reliability</th><th>Inspection</th></tr></thead><tbody>${modelRows}</tbody></table></section>`;

    return {
      status: 200,
      region,
      htmlLang: regCfg.htmlLang,
      robots: gate.robots,
      title,
      description,
      canonicalUrl: `${SITE_ORIGIN}${canonicalPath}`,
      imageUrl: `${SITE_ORIGIN}/og/brand/${regCfg.slug}/${brand.slug}.svg`,
      hreflangLinks: buildHreflangList(`/vehicles/${brand.slug}`, brand.markets, brand.primaryRegion),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: `${SITE_ORIGIN}${canonicalPath}`,
        inLanguage: regCfg.htmlLang,
        dateModified: SSR_LAST_MODIFIED,
        numberOfItems: regionModels.length,
      },
      bodyHtml: buildRegionalEdgeShell({
        region,
        barePath: lowerBare,
        title,
        description,
        belowFoldHtml,
      }),
    };
  }

  // 4. Regional Flagship Vehicle Dossier (/us|uk|eu/tco/:presetId) & Checklist & Risk Matrix
  const vehicleMatch = lowerBare.match(/^\/(tco|checklist|risk-matrix)\/([^/]+)$/);
  if (vehicleMatch) {
    const toolKind = vehicleMatch[1];
    const preset = PRESET_MAP.get(vehicleMatch[2]);
    if (!preset) return { status: 404, region };
    if (!isPresetAvailableInRegion(preset, region)) {
      return {
        status: 301,
        redirectTo: buildRegionalPath(lowerBare, preset.primaryRegion || 'EU'),
      };
    }

    const tel = computeEdgePresetTelemetry(preset);
    const canonicalPath = buildRegionalPath(`/${toolKind}/${preset.id}`, region);
    let title;
    let description;
    let detailHtml;

    if (toolKind === 'checklist') {
      const ppiResult = generatePpiChecklist(preset, tel.odometerMiles);
      const ppiSteps = Array.isArray(ppiResult) ? ppiResult : ppiResult?.items || [];
      const minHaggle = fmtMoney(550);
      const maxHaggle = fmtMoney(Math.max(1800, tel.reserve12MoUsd * 2));
      title = `${preset.name} Pre-Purchase Inspection (PPI) Checklist (${regCfg.id}) | DriveLedger`;
      description = `Used ${preset.name} (${preset.engineCode}) inspection checklist for ${regCfg.label}: ${ppiSteps.length} model-specific checks, ${minHaggle}–${maxHaggle} negotiation leverage, and ${regCfg.govAuthorityLabel} watchpoints.`;
      const itemsHtml = ppiSteps
        .map(
          (it) =>
            `<li><strong>[${escapeHtml(it.riskLabel || it.severity || 'CHECK')}] ${escapeHtml(it.title)}:</strong> ${escapeHtml(it.inspectionMethod || it.instruction || it.focus || '')}</li>`
        )
        .join('');
      detailHtml = `<section aria-label="Pre-Purchase Inspection Points"><h2>${escapeHtml(preset.name)} (${escapeHtml(preset.engineCode)}) On-Site Inspection Protocol</h2><p>Default benchmark mileage: <strong>${fmtDist(tel.odometerMiles)}</strong> · Estimated negotiation leverage: <strong>${minHaggle} – ${maxHaggle}</strong>.</p><ol>${itemsHtml}</ol><p><a href="${escapeHtml(buildRegionalPath(`/tco/${preset.id}`, region))}">View 5-Year True Cost to Own (${fmtMoney(tel.total5YrTcoUsd)})</a> · <a href="${escapeHtml(buildRegionalPath('/quote-checker', region))}">Verify Workshop Repair Quote</a></p></section>`;
    } else if (toolKind === 'risk-matrix') {
      title = `${preset.name} Maintenance Risk Matrix & Failure Horizons (${regCfg.id}) | DriveLedger`;
      description = `${preset.name} (${preset.engineCode}) powertrain reliability score (${tel.reliabilityScore}/100) at ${fmtDist(tel.odometerMiles)}, 12-month wear reserve (${fmtMoney(tel.reserve12MoUsd)}), and critical failure windows.`;
      const compRows = tel.evaluated
        .slice(0, 8)
        .map((c) => {
          const ind = c.health?.scaledCostsUsd?.independent || [250, 550];
          return `<tr><td>${escapeHtml(c.comp?.name || 'Assembly')}</td><td>${Math.round(c.wearPctOfCritical || 0)}%</td><td>${escapeHtml(c.status || 'OPTIMAL')}</td><td>${fmtMoney(ind[0])} – ${fmtMoney(ind[1])}</td></tr>`;
        })
        .join('');
      detailHtml = `<section aria-label="Powertrain Risk Table"><h2>${escapeHtml(preset.name)} Component Wear Horizons at ${fmtDist(tel.odometerMiles)}</h2><table><thead><tr><th>Assembly</th><th>Wear %</th><th>Status</th><th>Independent Specialist Range</th></tr></thead><tbody>${compRows}</tbody></table></section>`;
    } else {
      title = `${preset.name} 5-Year True Cost to Own (${fmtMoney(tel.total5YrTcoUsd)}) & Reliability | DriveLedger ${regCfg.id}`;
      description = `${preset.name} (${preset.engineCode}) 5-year True Cost to Own in ${regCfg.label} is ${fmtMoney(tel.total5YrTcoUsd)} (${fmtMoney(tel.monthlyTcoUsd)}/mo), including ${fmtMoney(tel.depreciation5YrUsd)} depreciation, ${fmtMoney(tel.maintenance5YrUsd)} maintenance, and ${tel.reliabilityScore}/100 reliability.`;
      const issueRows = tel.knownIssues
        .slice(0, 5)
        .map(
          (iss) =>
            `<tr><td><strong>${escapeHtml(iss.name)}</strong></td><td>${escapeHtml(iss.criticalMileage?.display || '60k-120k')}</td><td>${escapeHtml(iss.prevention || iss.symptoms || '')}</td></tr>`
        )
        .join('');
      const issuesBlock = issueRows
        ? `<h3>Known ${escapeHtml(preset.engineCode)} Failure Horizons</h3><table><thead><tr><th>Known Fault</th><th>Window</th><th>Prevention &amp; Symptoms</th></tr></thead><tbody>${issueRows}</tbody></table>`
        : '';
      const obdLinks = (preset.commonObdCodes || [])
        .filter((code) => isObdCompatibleWithVehicle(preset, code))
        .map(
          (code) =>
            `<li><a href="${escapeHtml(buildRegionalPath(`/obd/${preset.id}/${code.toLowerCase()}`, region))}">${escapeHtml(preset.shortName || preset.name)} ${escapeHtml(code)} Repair Cost</a></li>`
        )
        .join('');
      detailHtml = `<section aria-label="5-Year Ownership Cost Summary"><h2>${escapeHtml(preset.name)} 5-Year Financial &amp; Mechanical Dossier (${escapeHtml(regCfg.currencyCode)})</h2><dl><dt>5-Year Total Cost to Own</dt><dd>${fmtMoney(tel.total5YrTcoUsd)} (${fmtMoney(tel.monthlyTcoUsd)}/mo)</dd><dt>5-Year Depreciation</dt><dd>${fmtMoney(tel.depreciation5YrUsd)}</dd><dt>5-Year Maintenance &amp; Repairs</dt><dd>${fmtMoney(tel.maintenance5YrUsd)}</dd><dt>5-Year Energy / Fuel</dt><dd>${fmtMoney(tel.fuel5YrUsd)}</dd><dt>Weighted Reliability Score</dt><dd>${tel.reliabilityScore}/100</dd><dt>Regulatory Reference</dt><dd>${escapeHtml(regCfg.govAuthorityLabel)}</dd></dl>${issuesBlock}<h3>Next Due-Diligence Steps</h3><ul><li><a href="${escapeHtml(buildRegionalPath(`/checklist/${preset.id}`, region))}">Open On-Site Pre-Purchase Inspection (PPI) Checklist</a></li><li><a href="${escapeHtml(buildRegionalPath(`/risk-matrix/${preset.id}`, region))}">Inspect Full Mileage Risk Matrix</a></li><li><a href="${escapeHtml(buildRegionalPath('/quote-checker', region))}">Verify a Mechanic Repair Quote</a></li>${obdLinks}</ul></section>`;
    }

    return {
      status: 200,
      region,
      htmlLang: regCfg.htmlLang,
      robots: gate.robots,
      title,
      description,
      canonicalUrl: `${SITE_ORIGIN}${canonicalPath}`,
      imageUrl: `${SITE_ORIGIN}/og/vehicle/${regCfg.slug}/${preset.id}.svg`,
      hreflangLinks: buildHreflangList(`/${toolKind}/${preset.id}`, preset.markets, preset.primaryRegion),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: title,
        description,
        url: `${SITE_ORIGIN}${canonicalPath}`,
        inLanguage: regCfg.htmlLang,
        dateModified: SSR_LAST_MODIFIED,
        isBasedOn: regCfg.govAuthorityLabel,
      },
      bodyHtml: buildRegionalEdgeShell({
        region,
        barePath: lowerBare,
        title,
        description,
        belowFoldHtml: detailHtml,
      }),
    };
  }

  // 5. Regional Vehicle × OBD-II Dossier (/us|uk|eu/obd/:presetId/:code)
  const obdMatch = lowerBare.match(/^\/obd\/([^/]+)\/([^/]+)$/);
  if (obdMatch) {
    const preset = PRESET_MAP.get(obdMatch[1]);
    const obd = OBD_MAP.get(obdMatch[2].toUpperCase());
    if (!preset || !obd || !isObdCompatibleWithVehicle(preset, obd)) {
      return { status: 404, region };
    }
    if (!isPresetAvailableInRegion(preset, region)) {
      return {
        status: 301,
        redirectTo: buildRegionalPath(`/obd/${preset.id}/${obd.code.toLowerCase()}`, preset.primaryRegion || 'EU'),
      };
    }

    const wearScale = Number(preset.maintenanceWearFactor) > 0 ? Number(preset.maintenanceWearFactor) : 1.0;
    const diyEst = calculateObdWorkshopEstimate(obd, 'diy', wearScale);
    const indEst = calculateObdWorkshopEstimate(obd, 'independent', wearScale);
    const dealerEst = calculateObdWorkshopEstimate(obd, 'dealership', wearScale);

    const canonicalPath = buildRegionalPath(`/obd/${preset.id}/${obd.code.toLowerCase()}`, region);
    const title = `${preset.name} ${obd.code} Repair Cost (${fmtMoney(indEst.minTotalUsd)}–${fmtMoney(dealerEst.maxTotalUsd)}) | DriveLedger ${regCfg.id}`;
    const description = `Diagnose ${obd.code} (${obd.title}) on ${preset.name} (${preset.engineCode}) in ${regCfg.label}. Independent workshop: ${fmtMoney(indEst.minTotalUsd)}–${fmtMoney(indEst.maxTotalUsd)} · Dealership: ${fmtMoney(dealerEst.minTotalUsd)}–${fmtMoney(dealerEst.maxTotalUsd)} · DIY: ${fmtMoney(diyEst.minTotalUsd)}–${fmtMoney(diyEst.maxTotalUsd)}.`;

    const causesHtml = (obd.probableCauses || [])
      .map((c) => `<li><strong>${escapeHtml(c.cause)} (${c.probability}%):</strong> ${escapeHtml(c.verification || '')}</li>`)
      .join('');

    const belowFoldHtml = `<section aria-label="${escapeHtml(obd.code)} Workshop Pricing"><h2>${escapeHtml(preset.name)} ${escapeHtml(obd.code)} (${escapeHtml(obd.title)}) 3-Tier Pricing (${escapeHtml(regCfg.currencyCode)})</h2><table><thead><tr><th>Service Tier</th><th>Estimated Total (${escapeHtml(regCfg.currencyCode)})</th></tr></thead><tbody><tr><td>DIY Parts Only</td><td>${fmtMoney(diyEst.minTotalUsd)} – ${fmtMoney(diyEst.maxTotalUsd)}</td></tr><tr><td>Independent Specialist</td><td>${fmtMoney(indEst.minTotalUsd)} – ${fmtMoney(indEst.maxTotalUsd)}</td></tr><tr><td>Franchised Dealership</td><td>${fmtMoney(dealerEst.minTotalUsd)} – ${fmtMoney(dealerEst.maxTotalUsd)}</td></tr></tbody></table><h3>Ranked Root Causes &amp; Physical Verification</h3><ul>${causesHtml}</ul><p><a href="${escapeHtml(buildRegionalPath('/quote-checker', region))}">Verify Your Mechanic Quote</a> · <a href="${escapeHtml(buildRegionalPath(`/tco/${preset.id}`, region))}">Fix or Sell? View 5-Year TCO</a></p></section>`;

    return {
      status: 200,
      region,
      htmlLang: regCfg.htmlLang,
      robots: gate.robots,
      title,
      description,
      canonicalUrl: `${SITE_ORIGIN}${canonicalPath}`,
      imageUrl: `${SITE_ORIGIN}/og/vehicle/${regCfg.slug}/${preset.id}.svg`,
      hreflangLinks: buildHreflangList(`/obd/${preset.id}/${obd.code.toLowerCase()}`, preset.markets, preset.primaryRegion),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'TechArticle',
        headline: title,
        description,
        url: `${SITE_ORIGIN}${canonicalPath}`,
        inLanguage: regCfg.htmlLang,
        dateModified: SSR_LAST_MODIFIED,
      },
      bodyHtml: buildRegionalEdgeShell({
        region,
        barePath: lowerBare,
        title,
        description,
        belowFoldHtml,
      }),
    };
  }

  // 6. Regional Compare Matchup (/us|uk|eu/compare/:idA-vs-:idB)
  const compareMatch = parseCompareMatchupPath(lowerBare);
  if (compareMatch) {
    const presetA = PRESET_MAP.get(compareMatch.presetA);
    const presetB = PRESET_MAP.get(compareMatch.presetB);
    if (!presetA || !presetB) return { status: 404, region };
    const telA = computeEdgePresetTelemetry(presetA);
    const telB = computeEdgePresetTelemetry(presetB);
    const delta = Math.abs(telA.total5YrTcoUsd - telB.total5YrTcoUsd);
    const winner = telA.total5YrTcoUsd <= telB.total5YrTcoUsd ? presetA : presetB;
    const sharedMarkets = SUPPORTED_REGIONS.filter(
      (r) => isPresetAvailableInRegion(presetA, r) && isPresetAvailableInRegion(presetB, r)
    );
    const allowedMarkets = sharedMarkets.length > 0 ? sharedMarkets : presetA.markets;

    const canonicalPath = buildRegionalPath(`/compare/${compareMatch.slug}`, region);
    const title = `${presetA.shortName || presetA.name} vs ${presetB.shortName || presetB.name}: 5-Yr TCO Saves ${fmtMoney(delta)} | DriveLedger ${regCfg.id}`;
    const description = `Compare ${presetA.name} (${fmtMoney(telA.total5YrTcoUsd)}) vs ${presetB.name} (${fmtMoney(telB.total5YrTcoUsd)}) over 5 years in ${regCfg.label}. ${winner.shortName || winner.name} saves ${fmtMoney(delta)} with a ${telA.total5YrTcoUsd <= telB.total5YrTcoUsd ? telA.reliabilityScore : telB.reliabilityScore}/100 reliability score.`;

    const belowFoldHtml = `<section aria-label="Head-to-Head Comparison"><h2>${escapeHtml(presetA.name)} vs ${escapeHtml(presetB.name)} (${escapeHtml(regCfg.currencyCode)})</h2><table><thead><tr><th>Metric</th><th>${escapeHtml(presetA.name)}</th><th>${escapeHtml(presetB.name)}</th></tr></thead><tbody><tr><td>5-Year TCO</td><td>${fmtMoney(telA.total5YrTcoUsd)}</td><td>${fmtMoney(telB.total5YrTcoUsd)}</td></tr><tr><td>Monthly True Cost</td><td>${fmtMoney(telA.monthlyTcoUsd)}/mo</td><td>${fmtMoney(telB.monthlyTcoUsd)}/mo</td></tr><tr><td>Reliability Score</td><td>${telA.reliabilityScore}/100</td><td>${telB.reliabilityScore}/100</td></tr></tbody></table></section>`;

    return {
      status: 200,
      region,
      htmlLang: regCfg.htmlLang,
      robots: gate.robots,
      title,
      description,
      canonicalUrl: `${SITE_ORIGIN}${canonicalPath}`,
      imageUrl: `${SITE_ORIGIN}/og/compare/${regCfg.slug}/${compareMatch.slug}.svg`,
      hreflangLinks: buildHreflangList(`/compare/${compareMatch.slug}`, allowedMarkets, presetA.primaryRegion),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: title,
        description,
        url: `${SITE_ORIGIN}${canonicalPath}`,
        inLanguage: regCfg.htmlLang,
        dateModified: SSR_LAST_MODIFIED,
      },
      bodyHtml: buildRegionalEdgeShell({
        region,
        barePath: lowerBare,
        title,
        description,
        belowFoldHtml,
      }),
    };
  }

  // 7. Regional Core Workspace & Smart Buyer Tool Hubs (/us, /uk, /eu, /eu/vehicles, /uk/quote-checker, etc.)
  const REGIONAL_HUB_TITLES = {
    '/': {
      title: `DriveLedger ${regCfg.label} | True Car Ownership Cost (${regCfg.currencySymbol}), Reliability & OBD-II`,
      desc: `Calculate real 5-year car ownership costs in ${regCfg.currencyCode} (${regCfg.currencySymbol}), ${regCfg.distanceUnitLong} wear risks, ${regCfg.govAuthorityLabel} watchpoints, and fair workshop repair prices.`,
    },
    '/tco': {
      title: `5-Year True Cost to Own (TCO) Calculator (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Model 5-year depreciation, fuel/energy, insurance, financing, and maintenance reserves in ${regCfg.currencyCode} across ${regCfg.label} vehicles.`,
    },
    '/risk-matrix': {
      title: `Powertrain Maintenance Risk Matrix (${regCfg.distanceUnit}) | DriveLedger ${regCfg.id}`,
      desc: `Evaluate timing chain/wet-belt, DPF, DSG, and EV battery failure horizons in ${regCfg.distanceUnitLong} with regional workshop pricing.`,
    },
    '/obd-estimator': {
      title: `OBD-II Fault Code Repair Cost Estimator (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Compare DIY, Independent Specialist, and Franchised Dealership repair costs in ${regCfg.currencyCode} with live sensor PID test steps.`,
    },
    '/compare': {
      title: `Side-by-Side Vehicle Cost & Reliability Comparator (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Compare any two ${regCfg.label} cars head-to-head across 5-year TCO crossover curves and known mechanical defects.`,
    },
    '/checklist': {
      title: `Used Car Pre-Purchase Inspection (PPI) Checklist (${regCfg.id}) | DriveLedger`,
      desc: `Interactive mobile inspection checklist with live negotiation discount counter (${regCfg.currencySymbol}) and ${regCfg.govAuthorityLabel} checks.`,
    },
    '/car-finder': {
      title: `5-Step Visual Car Finder & Reliability Matcher (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Match your ${regCfg.currencyCode} budget, annual ${regCfg.distanceUnitLong}, and urban driving share against weighted engine-code reliability scores across ${regCfg.label} models.`,
    },
    '/quote-checker': {
      title: `Workshop Quote Fairness Checker (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Check whether a mechanic repair estimate is fair against ${regCfg.label} independent specialist and OEM labor benchmarks.`,
    },
    '/budget-matcher': {
      title: `Monthly Budget & Commute Car Matcher (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Match your monthly ${regCfg.currencyCode} budget, annual ${regCfg.distanceUnitLong}, and city trip share to the lowest-risk models sold in ${regCfg.label}.`,
    },
    '/deal-analyzer': {
      title: `Used Car Listing Deal Score Analyzer (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Score any ${regCfg.label} used car listing price against mileage-adjusted market value and upcoming service exposure.`,
    },
    '/vin-lookup': {
      title: `Free VIN & Safety Recall Lookup (${regCfg.id}) | DriveLedger`,
      desc: `Decode 17-character VINs and check open safety recalls alongside ${regCfg.govAuthorityLabel} guidance.`,
    },
    '/service-log': {
      title: `Digital Service Log & Maintenance Sinking Fund (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Track completed services, export portable CSV/JSON records, and forecast your 12-month ${regCfg.currencyCode} maintenance reserve.`,
    },
    '/studio': {
      title: `9:16 Shorts, TikTok & Reddit Automotive Telemetry Studio (${regCfg.currencyCode}) | DriveLedger ${regCfg.id}`,
      desc: `Generate 1080x1920 vertical PNG slides, 45-second video scripts, and zero-spam Reddit Markdown data tables in ${regCfg.currencyCode} across ${regCfg.label} models.`,
    },
    '/vehicles': {
      title: `${regCfg.label} Car Maintenance Cost & Reliability Directory (${regCfg.currencyCode}) | DriveLedger`,
      desc: `Browse all ${regCfg.label} automotive brands and models with 5-Year TCO in ${regCfg.currencyCode}, known engine defects, and PPI checklists.`,
    },
  };

  if (REGIONAL_HUB_TITLES[lowerBare]) {
    const meta = REGIONAL_HUB_TITLES[lowerBare];
    const canonicalPath = buildRegionalPath(lowerBare, region);
    const regionBrands = BRAND_DIRECTORY.filter((b) => isBrandAvailableInRegion(b, region));
    const brandLinks = regionBrands
      .map(
        (b) =>
          `<li><a href="${escapeHtml(buildRegionalPath(`/vehicles/${b.slug}`, region))}">${escapeHtml(b.name)} (${getBrandModelsForRegion(b, region).length} Models)</a></li>`
      )
      .join('');
    const regionPresets = VEHICLE_PRESETS.filter((p) => isPresetAvailableInRegion(p, region));
    const modelLinks = regionPresets
      .map(
        (p) =>
          `<li><a href="${escapeHtml(buildRegionalPath(`/tco/${p.id}`, region))}">${escapeHtml(p.name)} (${fmtMoney(computeEdgePresetTelemetry(p).total5YrTcoUsd)} 5-Yr TCO)</a></li>`
      )
      .join('');

    return {
      status: 200,
      region,
      htmlLang: regCfg.htmlLang,
      robots: gate.robots,
      title: meta.title,
      description: meta.desc,
      canonicalUrl: `${SITE_ORIGIN}${canonicalPath}`,
      imageUrl: DEFAULT_OG_IMAGE,
      hreflangLinks: buildHreflangList(lowerBare, SUPPORTED_REGIONS, 'US'),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: meta.title,
        description: meta.desc,
        url: `${SITE_ORIGIN}${canonicalPath}`,
        inLanguage: regCfg.htmlLang,
        dateModified: SSR_LAST_MODIFIED,
      },
      bodyHtml: buildRegionalEdgeShell({
        region,
        barePath: lowerBare,
        title: meta.title,
        description: meta.desc,
        belowFoldHtml: `<nav aria-label="${escapeHtml(regCfg.label)} Manufacturers"><h2>${escapeHtml(regCfg.label)} Automotive Brands (${regionBrands.length})</h2><ul>${brandLinks}</ul></nav><nav aria-label="Featured Regional Models"><h2>Popular ${escapeHtml(regCfg.label)} Vehicle Dossiers</h2><ul>${modelLinks}</ul></nav>`,
      }),
    };
  }

  return { status: 404, region };
}

/**
 * Generates a dynamic 1200x630 Open Graph SVG preview card for social & messaging shares
 * (`/og/vehicle/:region/:id.svg`, `/og/compare/:region/:slug.svg`, `/og/brand/:region/:slug.svg`, `/og/garage.svg`).
 */
export function renderDynamicOgSvg(pathname, searchParams = null) {
  const clean = String(pathname || '').replace(/\/+$/, '');

  const scoreTone = (score) => {
    if (score >= 75) return { bg: '#064E3B', stroke: '#10B981', text: '#6EE7B7', label: 'LOW RISK' };
    if (score >= 55) return { bg: '#78350F', stroke: '#F59E0B', text: '#FDE68A', label: 'MODERATE' };
    return { bg: '#7F1D1D', stroke: '#EF4444', text: '#FCA5A5', label: 'HIGH RISK' };
  };

  // 1. Compare Matchup Card (/og/compare/:region/:slug.svg)
  const cmpMatch = clean.match(/^\/og\/compare\/(us|uk|eu)\/([^/.]+)(?:\.svg)?$/i);
  if (cmpMatch) {
    const region = cmpMatch[1].toUpperCase();
    const regCfg = getRegionSeoConfig(region);
    const parsed = parseCompareMatchupPath(`/compare/${cmpMatch[2]}`);
    const presetA = parsed ? PRESET_MAP.get(parsed.presetA) : VEHICLE_PRESETS[0];
    const presetB = parsed ? PRESET_MAP.get(parsed.presetB) : VEHICLE_PRESETS[1];
    const telA = computeEdgePresetTelemetry(presetA);
    const telB = computeEdgePresetTelemetry(presetB);
    const delta = Math.abs(telA.total5YrTcoUsd - telB.total5YrTcoUsd);
    const winner = telA.total5YrTcoUsd <= telB.total5YrTcoUsd ? presetA : presetB;
    const fmt = (v) => formatRegionalCurrency(v, region);

    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#09090B"/>
  <rect x="36" y="36" width="1128" height="558" rx="28" fill="#121215" stroke="#27272A" stroke-width="2"/>
  <text x="80" y="98" fill="#10B981" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="700">DRIVELEDGER · ${escapeHtml(regCfg.label.toUpperCase())} 5-YEAR TCO MATCHUP</text>
  <text x="80" y="158" fill="#FAFAFA" font-family="Inter, system-ui, sans-serif" font-size="42" font-weight="800">${escapeHtml(presetA.shortName || presetA.name)} vs ${escapeHtml(presetB.shortName || presetB.name)}</text>
  <rect x="80" y="200" width="490" height="230" rx="20" fill="#18181B" stroke="#27272A" stroke-width="2"/>
  <text x="112" y="250" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="600">${escapeHtml(presetA.shortName || presetA.name)}</text>
  <text x="112" y="320" fill="#FAFAFA" font-family="JetBrains Mono, monospace" font-size="54" font-weight="800">${escapeHtml(fmt(telA.total5YrTcoUsd))}</text>
  <text x="112" y="368" fill="#10B981" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="600">${escapeHtml(fmt(telA.monthlyTcoUsd))}/mo · Score ${telA.reliabilityScore}/100</text>
  <rect x="630" y="200" width="490" height="230" rx="20" fill="#18181B" stroke="#27272A" stroke-width="2"/>
  <text x="662" y="250" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="600">${escapeHtml(presetB.shortName || presetB.name)}</text>
  <text x="662" y="320" fill="#FAFAFA" font-family="JetBrains Mono, monospace" font-size="54" font-weight="800">${escapeHtml(fmt(telB.total5YrTcoUsd))}</text>
  <text x="662" y="368" fill="#10B981" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="600">${escapeHtml(fmt(telB.monthlyTcoUsd))}/mo · Score ${telB.reliabilityScore}/100</text>
  <rect x="80" y="468" width="1040" height="84" rx="16" fill="#064E3B" stroke="#10B981" stroke-width="1.5"/>
  <text x="112" y="520" fill="#ECFDF5" font-family="Inter, system-ui, sans-serif" font-size="28" font-weight="700">5-Year Verdict: ${escapeHtml(winner.shortName || winner.name)} saves ${escapeHtml(fmt(delta))} · mydriveledger.com</text>
</svg>`;
  }

  // 2. Shared Garage Preview Card (/og/garage.svg?garage=id1,id2&region=EU)
  if (/^\/og\/garage(?:\.svg)?$/i.test(clean)) {
    const region = (searchParams?.get?.('region') || 'US').toUpperCase();
    const regCfg = getRegionSeoConfig(region);
    const rawGarage = searchParams?.get?.('garage') || '';
    const ids = rawGarage
      .split(',')
      .map((s) => s.trim().split(':')[0].toLowerCase())
      .filter((id) => PRESET_MAP.has(id))
      .slice(0, 3);
    const presets = ids.length > 0 ? ids.map((id) => PRESET_MAP.get(id)) : [VEHICLE_PRESETS[0], VEHICLE_PRESETS[1]];
    const fmt = (v) => formatRegionalCurrency(v, region);

    const rowsSvg = presets
      .map((p, idx) => {
        const tel = computeEdgePresetTelemetry(p);
        const y = 225 + idx * 100;
        return `<rect x="80" y="${y - 42}" width="1040" height="82" rx="14" fill="#18181B" stroke="#27272A"/><text x="110" y="${y + 8}" fill="#FAFAFA" font-family="Inter, system-ui, sans-serif" font-size="26" font-weight="700">${escapeHtml(p.shortName || p.name)}</text><text x="720" y="${y + 8}" fill="#10B981" font-family="JetBrains Mono, monospace" font-size="28" font-weight="800">${escapeHtml(fmt(tel.total5YrTcoUsd))} (5-Yr)</text><text x="980" y="${y + 8}" fill="#D4D4D8" font-family="JetBrains Mono, monospace" font-size="24" font-weight="700">${tel.reliabilityScore}/100</text>`;
      })
      .join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#09090B"/>
  <rect x="36" y="36" width="1128" height="558" rx="28" fill="#121215" stroke="#27272A" stroke-width="2"/>
  <text x="80" y="100" fill="#10B981" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="700">DRIVELEDGER · SHARED DIGITAL GARAGE (${escapeHtml(regCfg.currencyCode)})</text>
  <text x="80" y="152" fill="#FAFAFA" font-family="Inter, system-ui, sans-serif" font-size="38" font-weight="800">Side-by-Side Ownership Cost &amp; Reliability Comparison</text>
  ${rowsSvg}
  <text x="80" y="556" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="600">mydriveledger.com · Independent Car Ownership Cost &amp; OBD-II Platform</text>
</svg>`;
  }

  // 3. Brand Card (/og/brand/:region/:brandSlug.svg)
  const brandOgMatch = clean.match(/^\/og\/brand\/(us|uk|eu)\/([^/.]+)(?:\.svg)?$/i);
  if (brandOgMatch) {
    const region = brandOgMatch[1].toUpperCase();
    const regCfg = getRegionSeoConfig(region);
    const brand = getBrandBySlug(brandOgMatch[2]) || BRAND_DIRECTORY[0];
    const tel = computeBrandTelemetrySummary(brand);
    const fmt = (v) => formatRegionalCurrency(v, region);

    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#09090B"/>
  <rect x="36" y="36" width="1128" height="558" rx="28" fill="#121215" stroke="#27272A" stroke-width="2"/>
  <text x="80" y="105" fill="#10B981" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="700">DRIVELEDGER · ${escapeHtml(regCfg.label.toUpperCase())} BRAND TELEMETRY</text>
  <text x="80" y="180" fill="#FAFAFA" font-family="Inter, system-ui, sans-serif" font-size="56" font-weight="800">${escapeHtml(brand.name)} Maintenance &amp; 5-Yr TCO</text>
  <text x="80" y="295" fill="#10B981" font-family="JetBrains Mono, monospace" font-size="68" font-weight="800">${escapeHtml(fmt(tel.avgAnnualMaintenanceUsd))}/yr</text>
  <text x="80" y="350" fill="#D4D4D8" font-family="Inter, system-ui, sans-serif" font-size="28" font-weight="600">Avg 5-Year TCO: ${escapeHtml(fmt(tel.avg5YrTcoUsd))} (${escapeHtml(fmt(tel.avgMonthlyTcoUsd))}/mo) across ${brand.modelCount} models</text>
  <text x="80" y="535" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="600">${escapeHtml(regCfg.govAuthorityLabel)} · mydriveledger.com</text>
</svg>`;
  }

  // 4. Default Single Vehicle Dossier Card (/og/vehicle/:region/:presetId.svg)
  const vehMatch = clean.match(/^\/og\/vehicle\/(us|uk|eu)\/([^/.]+)(?:\.svg)?$/i);
  const region = vehMatch ? vehMatch[1].toUpperCase() : 'US';
  const regCfg = getRegionSeoConfig(region);
  const preset = (vehMatch && PRESET_MAP.get(vehMatch[2].toLowerCase())) || VEHICLE_PRESETS[0];
  const tel = computeEdgePresetTelemetry(preset);
  const tone = scoreTone(tel.reliabilityScore);
  const fmt = (v) => formatRegionalCurrency(v, region);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#09090B"/>
  <rect x="36" y="36" width="1128" height="558" rx="28" fill="#121215" stroke="#27272A" stroke-width="2"/>
  <text x="80" y="102" fill="#10B981" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="700">DRIVELEDGER · ${escapeHtml(regCfg.label.toUpperCase())} VEHICLE DOSSIER</text>
  <text x="80" y="168" fill="#FAFAFA" font-family="Inter, system-ui, sans-serif" font-size="44" font-weight="800">${escapeHtml(preset.name)}</text>
  <text x="80" y="212" fill="#A1A1AA" font-family="JetBrains Mono, monospace" font-size="24" font-weight="600">Engine: ${escapeHtml(preset.engineCode || 'Benchmarked Powertrain')}</text>
  <rect x="80" y="256" width="640" height="190" rx="20" fill="#18181B" stroke="#27272A" stroke-width="2"/>
  <text x="114" y="304" fill="#A1A1AA" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="600">5-YEAR TRUE COST TO OWN (${escapeHtml(regCfg.currencyCode)})</text>
  <text x="114" y="378" fill="#FAFAFA" font-family="JetBrains Mono, monospace" font-size="64" font-weight="800">${escapeHtml(fmt(tel.total5YrTcoUsd))}</text>
  <text x="114" y="422" fill="#10B981" font-family="Inter, system-ui, sans-serif" font-size="24" font-weight="700">${escapeHtml(fmt(tel.monthlyTcoUsd))}/month · 12-Mo Reserve: ${escapeHtml(fmt(tel.reserve12MoUsd))}</text>
  <rect x="756" y="256" width="364" height="190" rx="20" fill="${tone.bg}" stroke="${tone.stroke}" stroke-width="2"/>
  <text x="790" y="304" fill="${tone.text}" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="700">RELIABILITY · ${tone.label}</text>
  <text x="790" y="388" fill="#FAFAFA" font-family="JetBrains Mono, monospace" font-size="72" font-weight="800">${tel.reliabilityScore}/100</text>
  <text x="80" y="520" fill="#FDE68A" font-family="Inter, system-ui, sans-serif" font-size="24" font-weight="600">${escapeHtml(preset.criticalDefectTag || 'Scheduled Preventative Maintenance')}</text>
  <text x="80" y="560" fill="#71717A" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="600">${escapeHtml(regCfg.govAuthorityLabel)} · mydriveledger.com</text>
</svg>`;
}
