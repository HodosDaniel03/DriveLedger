/**
 * DriveLedger v3.0 | Phase 3 Calendar, Alert Deduplication, Live Forum Badge & Public Seller Dossier Engine
 *
 * Pure Web-Standard JS shared across Cloudflare Workers (`src/worker/garageCloudApi.js`) and the React SPA.
 * Uses location-agnostic calendar date arithmetic (`Temporal.PlainDate` when available, with deterministic
 * integer calendar fallback) so YYYY-MM-DD inspection/insurance dates never shift across time zones.
 */

import { VEHICLE_PRESETS, getPresetById } from './vehiclePresets.js';
import {
  getRegionSeoConfig,
  normalizeRegionId,
  formatRegionalCurrency,
  formatRegionalDistance,
  buildRegionalPath,
} from './regionalMarkets.js';
import {
  computeWeightedEngineDossierVerdict,
  getRegulatoryDossierForPreset,
} from './govRegulatoryBaselines.js';
import { calculateTcoProjection, isPureElectric } from './maintenanceData.js';
import { forecastServiceSinkingFund } from './smartToolsEngine.js';
import { buildAffiliateUrl, MONETIZATION_CONFIG } from '../config/monetizationConfig.js';

const SITE_ORIGIN = `https://${MONETIZATION_CONFIG.domain || 'mydriveledger.com'}`;

function pad2(n) {
  return String(Math.trunc(n)).padStart(2, '0');
}

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year, month) {
  const table = [0, 31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return table[month] || 30;
}

/**
 * Parses an ISO `YYYY-MM-DD` string as a location-agnostic calendar date without
 * ever constructing `new Date(`${str}T00:00:00Z`)` (preventing west-of-UTC day drift).
 */
export function parsePlainCalendarDate(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return null;
  const trimmed = isoStr.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  if (typeof globalThis.Temporal !== 'undefined' && globalThis.Temporal?.PlainDate) {
    try {
      const pd = globalThis.Temporal.PlainDate.from(trimmed);
      return {
        year: pd.year,
        month: pd.month,
        day: pd.day,
        iso: pd.toString(),
      };
    } catch {
      return null;
    }
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || year > 2100 || month < 1 || month > 12) return null;
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;

  return {
    year,
    month,
    day,
    iso: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

/**
 * Returns today's location-agnostic `YYYY-MM-DD` string in UTC/ISO calendar format.
 */
export function getTodayPlainIso() {
  if (typeof globalThis.Temporal !== 'undefined' && globalThis.Temporal?.Now?.plainDateISO) {
    try {
      return globalThis.Temporal.Now.plainDateISO().toString();
    } catch {
      // Fallback below
    }
  }
  const now = new Date();
  return `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`;
}

function plainDateToRataDie({ year, month, day }) {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  return (
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) +
    Math.floor((153 * m - 457) / 5) +
    day -
    306
  );
}

/**
 * Computes exact calendar-day difference (`targetIso - fromIso`) without time zone drift.
 */
export function daysBetweenPlainDates(fromIso, targetIso) {
  const start = parsePlainCalendarDate(fromIso);
  const end = parsePlainCalendarDate(targetIso);
  if (!start || !end) return null;

  if (typeof globalThis.Temporal !== 'undefined' && globalThis.Temporal?.PlainDate) {
    try {
      const a = globalThis.Temporal.PlainDate.from(start.iso);
      const b = globalThis.Temporal.PlainDate.from(end.iso);
      return a.until(b, { largestUnit: 'days' }).days;
    } catch {
      // Integer Rata Die fallback below
    }
  }

  return plainDateToRataDie(end) - plainDateToRataDie(start);
}

/**
 * Adds `monthsToAdd` calendar months with `overflow: 'constrain'` month-end clamping
 * (e.g. `2026-01-31` + 1 month -> `2026-02-28`).
 */
export function addMonthsToPlainDate(isoStr, monthsToAdd = 1) {
  const base = parsePlainCalendarDate(isoStr);
  if (!base) return null;
  const delta = Math.trunc(Number(monthsToAdd) || 0);

  if (typeof globalThis.Temporal !== 'undefined' && globalThis.Temporal?.PlainDate) {
    try {
      return globalThis.Temporal.PlainDate.from(base.iso)
        .add({ months: delta }, { overflow: 'constrain' })
        .toString();
    } catch {
      // Fallback below
    }
  }

  const totalMonths = base.year * 12 + (base.month - 1) + delta;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(base.day, daysInMonth(nextYear, nextMonth));
  return `${nextYear}-${pad2(nextMonth)}-${pad2(clampedDay)}`;
}

function addOneDayForIcsExclusiveEnd(isoStr) {
  const base = parsePlainCalendarDate(isoStr);
  if (!base) return null;
  if (typeof globalThis.Temporal !== 'undefined' && globalThis.Temporal?.PlainDate) {
    try {
      return globalThis.Temporal.PlainDate.from(base.iso).add({ days: 1 }).toString();
    } catch {
      // Fallback below
    }
  }
  let { year, month, day } = base;
  day += 1;
  if (day > daysInMonth(year, month)) {
    day = 1;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function toIcsCompactDate(isoStr) {
  return String(isoStr || '').replace(/-/g, '');
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Generates an RFC 5545 `.ics` iCalendar file with location-agnostic `VALUE=DATE` all-day reminders
 * (30-day and 7-day advance `VALARM` triggers) for MOT/Technical Inspection, Insurance Renewal,
 * and the next projected preventative service milestone.
 */
export function generateGarageRemindersIcs({
  vehicleName = 'My Vehicle',
  presetId = 'vw-golf-20-tdi',
  vinOrReg = '',
  inspectionDueDate = '',
  insuranceRenewalDate = '',
  nextMilestoneTitle = '',
  nextMilestoneMonthsRemaining = null,
  referenceTodayIso = getTodayPlainIso(),
} = {}) {
  const events = [];
  const labelPrefix = vinOrReg ? `${vehicleName} (${vinOrReg})` : vehicleName;

  const parsedInspection = parsePlainCalendarDate(inspectionDueDate);
  if (parsedInspection) {
    events.push({
      uid: `inspection-${presetId}-${toIcsCompactDate(parsedInspection.iso)}@mydriveledger.com`,
      dateIso: parsedInspection.iso,
      summary: `MOT / Technical Inspection Due: ${labelPrefix}`,
      description: `Statutory inspection deadline for ${labelPrefix}. Run DriveLedger Pre-Purchase & Pre-MOT checklist at ${SITE_ORIGIN}/checklist/${presetId}`,
    });
  }

  const parsedInsurance = parsePlainCalendarDate(insuranceRenewalDate);
  if (parsedInsurance) {
    events.push({
      uid: `insurance-${presetId}-${toIcsCompactDate(parsedInsurance.iso)}@mydriveledger.com`,
      dateIso: parsedInsurance.iso,
      summary: `Motor Insurance Renewal: ${labelPrefix}`,
      description: `Compare annual motor insurance quotes 21-30 days before renewal to avoid loyalty markup for ${labelPrefix}.`,
    });
  }

  if (
    nextMilestoneTitle &&
    Number.isFinite(Number(nextMilestoneMonthsRemaining)) &&
    Number(nextMilestoneMonthsRemaining) >= 1
  ) {
    const projectedDate = addMonthsToPlainDate(
      referenceTodayIso,
      Math.max(1, Math.min(48, Math.round(Number(nextMilestoneMonthsRemaining))))
    );
    if (projectedDate) {
      events.push({
        uid: `service-${presetId}-${toIcsCompactDate(projectedDate)}@mydriveledger.com`,
        dateIso: projectedDate,
        summary: `Preventative Service Window: ${nextMilestoneTitle} (${vehicleName})`,
        description: `Projected mileage milestone window for ${labelPrefix}. Review fair workshop pricing at ${SITE_ORIGIN}/service-log`,
      });
    }
  }

  // Always guarantee at least 1 helpful reminder event if user clicks Export .ics before setting custom dates
  if (events.length === 0) {
    const fallbackDate = addMonthsToPlainDate(referenceTodayIso, 6) || '2027-06-01';
    events.push({
      uid: `checkup-${presetId}-${toIcsCompactDate(fallbackDate)}@mydriveledger.com`,
      dateIso: fallbackDate,
      summary: `6-Month Fluid & Tyre Checkup: ${labelPrefix}`,
      description: `Update your current odometer and sinking-fund reserve at ${SITE_ORIGIN}/service-log`,
    });
  }

  const dtstamp = `${toIcsCompactDate(referenceTodayIso)}T090000Z`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DriveLedger//Digital Garage Reminders v3.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const ev of events) {
    const dtStart = toIcsCompactDate(ev.dateIso);
    const dtEnd = toIcsCompactDate(addOneDayForIcsExclusiveEnd(ev.dateIso) || ev.dateIso);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${dtStart}`,
      `DTEND;VALUE=DATE:${dtEnd}`,
      `SUMMARY:${escapeIcsText(ev.summary)}`,
      `DESCRIPTION:${escapeIcsText(ev.description)}`,
      'BEGIN:VALARM',
      'TRIGGER:-P30D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`30 days until ${ev.summary}`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'TRIGGER:-P7D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`7 days until ${ev.summary}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Evaluates the 4 non-spam event-driven alert triggers (`INSPECTION_30D`, `INSURANCE_30D`,
 * `NEW_RECALL`, `SEASONAL`) for a saved garage vehicle row.
 */
export function evaluateDueGarageAlerts(garageVehicleRow, referenceTodayIso = getTodayPlainIso()) {
  if (!garageVehicleRow || Number(garageVehicleRow.alerts_enabled ?? garageVehicleRow.alertsEnabled ?? 1) === 0) {
    return [];
  }

  const today = parsePlainCalendarDate(referenceTodayIso);
  if (!today) return [];

  const presetId = garageVehicleRow.preset_id || garageVehicleRow.presetId || 'vw-golf-20-tdi';
  const preset = VEHICLE_PRESETS.find((p) => p.id === presetId) || getPresetById(presetId);
  const region = normalizeRegionId(garageVehicleRow.region, preset.primaryRegion || 'EU');
  const dueAlerts = [];

  // 1. INSPECTION_30D (1..30 calendar days ahead)
  const inspDate = garageVehicleRow.inspection_due_date || garageVehicleRow.inspectionDueDate || null;
  if (inspDate) {
    const daysLeft = daysBetweenPlainDates(today.iso, inspDate);
    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 30) {
      dueAlerts.push({
        alertType: 'INSPECTION_30D',
        referenceKey: inspDate,
        subject: `[DriveLedger] ${preset.shortName || preset.name} MOT / Technical Inspection due in ${daysLeft} days`,
        summary: `Your ${preset.name} statutory inspection expires on ${inspDate} (${daysLeft} days remaining). Check common MOT failure points before booking.`,
      });
    }
  }

  // 2. INSURANCE_30D (1..30 calendar days ahead)
  const insDate = garageVehicleRow.insurance_renewal_date || garageVehicleRow.insuranceRenewalDate || null;
  if (insDate) {
    const daysLeft = daysBetweenPlainDates(today.iso, insDate);
    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 30) {
      dueAlerts.push({
        alertType: 'INSURANCE_30D',
        referenceKey: insDate,
        subject: `[DriveLedger] ${preset.shortName || preset.name} Insurance Renewal in ${daysLeft} days`,
        summary: `Your motor insurance policy renews on ${insDate}. Benchmarking quotes 21-28 days ahead typically avoids automatic renewal markups.`,
      });
    }
  }

  // 3. NEW_RECALL (Official EU Safety Gate / NHTSA monitored campaign)
  const regDossier = getRegulatoryDossierForPreset(preset, region);
  const activeAlertId =
    region === 'US'
      ? regDossier?.usNhtsa?.campaignNumber
      : regDossier?.euSafetyGate?.alertId;
  if (
    activeAlertId &&
    activeAlertId !== 'EU-SG-MONITORED' &&
    activeAlertId !== 'NHTSA-VIN-CHECK'
  ) {
    dueAlerts.push({
      alertType: 'NEW_RECALL',
      referenceKey: activeAlertId,
      subject: `[DriveLedger Safety Alert] Official Recall Campaign ${activeAlertId} for ${preset.shortName || preset.name}`,
      summary:
        region === 'US'
          ? `${regDossier.usNhtsa.component}: ${regDossier.usNhtsa.summary}`
          : `${regDossier.euSafetyGate.component}: ${regDossier.euSafetyGate.riskType}`,
    });
  }

  // 4. SEASONAL (October/November Winter prep & April Spring underbody/AC prep)
  if (today.month === 10 || today.month === 11) {
    dueAlerts.push({
      alertType: 'SEASONAL',
      referenceKey: `${today.year}-WINTER`,
      subject: `[DriveLedger Winter Prep] 12V AGM / HV Thermal & Tyre Checklist for ${preset.shortName || preset.name}`,
      summary: `Cold temperatures expose weak 12V batteries, glow plugs, and EV heat-pump valves. Verify coolant freeze protection and winter tyre tread depth.`,
    });
  } else if (today.month === 4) {
    dueAlerts.push({
      alertType: 'SEASONAL',
      referenceKey: `${today.year}-SPRING`,
      subject: `[DriveLedger Spring Prep] Road-Salt Brake & Cabin Filter Check for ${preset.shortName || preset.name}`,
      summary: `Flush winter road salt from rear brake calipers/subframes and inspect cabin HEPA filtration ahead of summer highway trips.`,
    });
  }

  return dueAlerts;
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Renders a live Spritmonitor-style dynamic SVG Forum Signature Badge (`/api/badge/:id.svg`)
 * showing verified running cost per mi/km, weighted engine reliability score, and regional currency.
 */
export function renderLiveForumBadgeSvg({
  presetId = 'vw-golf-20-tdi',
  regionId = null,
  odometerMilesOverride = null,
  loggedCountOverride = null,
} = {}) {
  const cleanId = String(presetId || 'vw-golf-20-tdi')
    .replace(/\.svg$/i, '')
    .trim()
    .toLowerCase();
  const preset = VEHICLE_PRESETS.find((p) => p.id === cleanId) || getPresetById(cleanId);
  const region = normalizeRegionId(regionId, preset.primaryRegion || 'EU');
  const regCfg = getRegionSeoConfig(region);
  const odoMiles =
    Number(odometerMilesOverride) > 0
      ? Number(odometerMilesOverride)
      : Number(preset.defaultOdometerMiles) || 48000;

  const verdict = computeWeightedEngineDossierVerdict(preset, {
    odometerMiles: odoMiles,
    region,
  });

  const tco = calculateTcoProjection({
    purchasePriceUsd: preset.purchasePriceUsd,
    odometerMiles: odoMiles,
    annualDistanceMiles: preset.annualDistanceMiles || 12000,
    mpgUs: preset.mpgUs || 32,
    isEv: isPureElectric(preset),
    powertrainType: preset.powertrainType || preset.powertrain,
    vehicle: preset,
    fuelPriceUsdGal: preset.defaultFuelPriceUsdGal || 3.75,
    annualInsuranceUsd: preset.annualInsuranceUsd || 1350,
    baseAnnualMaintenanceUsd: preset.baseAnnualMaintenanceUsd || 780,
    maintenanceWearFactor: preset.maintenanceWearFactor || 1.05,
    financeType: 'cash',
    downPaymentPct: 100,
    aprPct: 0,
    loanTermMonths: 0,
    horizonYears: 5,
    residualCurve10Yr: preset.residualCurve10Yr,
  });

  const totalDistMiles5Yr = Math.max(1000, (preset.annualDistanceMiles || 12000) * 5);
  const totalDistRegional = regCfg.distanceUnit === 'km' ? totalDistMiles5Yr * 1.609344 : totalDistMiles5Yr;
  const totalCostRegional = (tco.totalEconomicCostUsd || 24000) * regCfg.currencyRate;
  const costPerUnit = (totalCostRegional / totalDistRegional).toFixed(2);
  const monthlyFormatted = formatRegionalCurrency(tco.monthlyEconomicCostUsd, region);
  const distFormatted = formatRegionalDistance(odoMiles, region);
  const scoreColor =
    verdict.riskTier === 'GREEN'
      ? '#10B981'
      : verdict.riskTier === 'AMBER'
        ? '#F59E0B'
        : '#EF4444';
  const logsLabel =
    Number(loggedCountOverride) > 0 ? ` · ${Math.trunc(Number(loggedCountOverride))} logs` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="58" viewBox="0 0 460 58" role="img" aria-label="${escapeXml(preset.shortName || preset.name)} DriveLedger telemetry badge">
  <rect width="460" height="58" rx="10" fill="#0F1411" stroke="#233329" stroke-width="1.5"/>
  <rect x="8" y="8" width="66" height="42" rx="7" fill="#183D22"/>
  <text x="41" y="27" text-anchor="middle" fill="${scoreColor}" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="16" font-weight="800">${verdict.weightedScore}</text>
  <text x="41" y="42" text-anchor="middle" fill="#A7F3D0" font-family="system-ui, -apple-system, sans-serif" font-size="9" font-weight="600">/100 ENG</text>
  <text x="84" y="23" fill="#F4F4F5" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700">${escapeXml((preset.shortName || preset.name).slice(0, 28))}</text>
  <text x="84" y="41" fill="#A1A1AA" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="11">${escapeXml(preset.engineCode || preset.fuelType)} · ${escapeXml(distFormatted)}${escapeXml(logsLabel)}</text>
  <line x1="316" y1="10" x2="316" y2="48" stroke="#27272A" stroke-width="1"/>
  <text x="388" y="24" text-anchor="middle" fill="#34D399" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="14" font-weight="800">${escapeXml(regCfg.currencySymbol)}${escapeXml(costPerUnit)}/${escapeXml(regCfg.distanceUnit)}</text>
  <text x="388" y="41" text-anchor="middle" fill="#D4D4D8" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="600">${escapeXml(monthlyFormatted)}/mo · DriveLedger</text>
</svg>`;
}

/**
 * Builds 1-click copyable Forum BBCode, HTML, and Markdown snippets for `/api/badge/:presetId.svg`.
 */
export function buildForumBadgeEmbedSnippets({
  presetId = 'vw-golf-20-tdi',
  vehicleName = 'Vehicle',
  region = 'EU',
  odometerMiles = 48000,
  loggedCount = 0,
} = {}) {
  const reg = normalizeRegionId(region, 'EU');
  const query = new URLSearchParams({
    reg,
    odo: String(Math.round(Number(odometerMiles) || 48000)),
  });
  if (Number(loggedCount) > 0) {
    query.set('logs', String(Math.trunc(Number(loggedCount))));
  }
  const badgeUrl = `${SITE_ORIGIN}/api/badge/${encodeURIComponent(presetId)}.svg?${query.toString()}`;
  const dossierUrl = `${SITE_ORIGIN}${buildRegionalPath(`/tco/${presetId}`, reg)}`;

  return {
    badgeUrl,
    dossierUrl,
    bbcode: `[url=${dossierUrl}][img]${badgeUrl}[/img][/url]`,
    markdown: `[![${vehicleName} True Running Cost & Engine Score](${badgeUrl})](${dossierUrl})`,
    html: `<a href="${dossierUrl}" target="_blank" rel="noopener"><img src="${badgeUrl}" alt="${escapeXml(vehicleName)} True Cost &amp; Reliability Badge — DriveLedger" width="460" height="58" /></a>`,
  };
}

/**
 * Encodes a lightweight URL-safe base64 snapshot slug (`dl1-<base64url>`) so a seller can share a
 * verified Seller Service Dossier immediately even before syncing to D1, while D1-synced vehicles
 * get clean short slugs (`vw-golf-20-tdi-9f2a1c`).
 */
export function encodeStatelessSellerDossierToken({
  presetId,
  region = 'EU',
  odometerMiles = 60000,
  vinOrReg = '',
  askingPriceUsd = null,
  inspectionDueDate = '',
  serviceLogs = [],
} = {}) {
  const compactPayload = {
    p: presetId || 'vw-golf-20-tdi',
    r: normalizeRegionId(region, 'EU'),
    o: Math.round(Number(odometerMiles) || 60000),
    v: String(vinOrReg || '').slice(0, 20),
    a: askingPriceUsd ? Math.round(Number(askingPriceUsd)) : null,
    i: String(inspectionDueDate || '').slice(0, 10),
    l: (Array.isArray(serviceLogs) ? serviceLogs : []).slice(0, 8).map((entry) => ({
      d: String(entry.date || entry.service_date || '').slice(0, 10),
      t: String(entry.title || entry.category || 'Service').slice(0, 48),
      m: Math.round(Number(entry.odometerMiles || (entry.odometer_km ? entry.odometer_km * 0.621371 : 0)) || 0),
      c: Math.round(Number(entry.costUsd || entry.amount_local || 0)),
      ok: Boolean(entry.receiptVerified || entry.receipt_verified || entry.notes),
    })),
  };

  const json = JSON.stringify(compactPayload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let idx = 0; idx < bytes.length; idx++) {
    binary += String.fromCharCode(bytes[idx]);
  }
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `dl1-${b64}`;
}

export function decodeStatelessSellerDossierToken(slug) {
  if (!slug || typeof slug !== 'string' || !slug.startsWith('dl1-')) return null;
  try {
    const rawB64 = slug.slice(4).replace(/-/g, '+').replace(/_/g, '/');
    const padded = rawB64 + '='.repeat((4 - (rawB64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let idx = 0; idx < binary.length; idx++) {
      bytes[idx] = binary.charCodeAt(idx);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed.p !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Resolves a complete Public Seller Service Dossier payload (from a D1 `garage_vehicles` row + `service_logs`,
 * a stateless `dl1-...` token, or a direct preset slug preview), always including the exclusive carVertical
 * buyer provenance verification CTA (`mydriveledger` 20% discount).
 */
export function buildPublicSellerDossierPayload({
  slug,
  d1VehicleRow = null,
  d1ServiceLogs = [],
  regionOverride = null,
} = {}) {
  const cleanSlug = String(slug || '').trim();
  const decodedStateless = !d1VehicleRow ? decodeStatelessSellerDossierToken(cleanSlug) : null;

  let presetId = d1VehicleRow?.preset_id || decodedStateless?.p || '';
  if (!presetId) {
    // Allow clean slugs like `vw-golf-20-tdi` or `vw-golf-20-tdi-a1b2c3`
    const exactPreset = VEHICLE_PRESETS.find((p) => p.id === cleanSlug.toLowerCase());
    if (exactPreset) {
      presetId = exactPreset.id;
    } else {
      const prefixPreset = VEHICLE_PRESETS.find((p) =>
        cleanSlug.toLowerCase().startsWith(`${p.id}-`)
      );
      if (prefixPreset) presetId = prefixPreset.id;
    }
  }

  const preset = VEHICLE_PRESETS.find((p) => p.id === presetId) || null;
  if (!preset) return null;

  const region = normalizeRegionId(
    regionOverride || d1VehicleRow?.region || decodedStateless?.r,
    preset.primaryRegion || 'EU'
  );
  const regCfg = getRegionSeoConfig(region);

  const odometerMiles = d1VehicleRow?.current_odometer_km
    ? Math.round(Number(d1VehicleRow.current_odometer_km) * 0.621371)
    : Number(decodedStateless?.o) > 0
      ? Number(decodedStateless.o)
      : preset.defaultOdometerMiles || 58000;

  const vinOrReg = d1VehicleRow?.vin_or_reg || decodedStateless?.v || '';
  const inspectionDueDate = d1VehicleRow?.inspection_due_date || decodedStateless?.i || '';

  const normalizedLogs = d1VehicleRow
    ? d1ServiceLogs.map((row, idx) => ({
        id: row.id || `d1-log-${idx}`,
        date: row.service_date || '',
        title: row.notes || row.category || 'Logged Maintenance',
        category: row.category || 'maintenance',
        odometerMiles: Math.round((Number(row.odometer_km) || 0) * 0.621371),
        amountLocal: Math.round(Number(row.amount_local) || 0),
        currencySymbol: regCfg.currencySymbol,
        receiptVerified: Boolean(row.receipt_verified),
      }))
    : (decodedStateless?.l || []).map((item, idx) => ({
        id: `sl-log-${idx}`,
        date: item.d || '',
        title: item.t || 'Logged Maintenance',
        category: 'maintenance',
        odometerMiles: item.m || odometerMiles,
        amountLocal: Math.round((Number(item.c) || 0) * regCfg.currencyRate),
        currencySymbol: regCfg.currencySymbol,
        receiptVerified: Boolean(item.ok),
      }));

  const verdict = computeWeightedEngineDossierVerdict(preset, {
    odometerMiles,
    region,
  });

  const sinkingFund = forecastServiceSinkingFund(
    preset,
    odometerMiles,
    preset.annualDistanceMiles || 12000,
    normalizedLogs
  );

  // Exclusive carVertical buyer verification link (D8 strict 100% carVertical exclusivity)
  const carVerticalVerificationUrl = buildAffiliateUrl({
    placement: 'seller_public_dossier',
    vin: vinOrReg.length === 17 ? vinOrReg : undefined,
  });

  return {
    ok: true,
    slug: cleanSlug,
    source: d1VehicleRow ? 'd1_verified_garage' : decodedStateless ? 'signed_snapshot' : 'catalog_preview',
    region,
    currencyCode: regCfg.currencyCode,
    currencySymbol: regCfg.currencySymbol,
    distanceUnit: regCfg.distanceUnit,
    preset: {
      id: preset.id,
      name: preset.name,
      shortName: preset.shortName || preset.name,
      brand: preset.brand,
      modelName: preset.modelName,
      engineCode: preset.engineCode,
      fuelType: preset.fuelType,
      year: preset.year,
      powerHp: preset.powerHp,
    },
    odometerMiles,
    odometerFormatted: formatRegionalDistance(odometerMiles, region),
    vinOrRegMasked:
      vinOrReg.length === 17
        ? `${vinOrReg.slice(0, 8)}*****${vinOrReg.slice(13)}`
        : vinOrReg,
    inspectionDueDate,
    verdict: {
      weightedScore: verdict.weightedScore,
      powertrainSubscore: verdict.powertrainSubscore,
      chassisMotSubscore: verdict.chassisMotSubscore,
      riskTier: verdict.riskTier,
      tierLabel: verdict.tierLabel,
      twoSentenceVerdict: verdict.twoSentenceVerdict,
      primaryWatchpoint: verdict.primaryWatchpoint,
      reserve12MoFormatted: formatRegionalCurrency(verdict.reserve12MoUsd, region),
    },
    sinkingFund: {
      monthlyReserveFormatted: formatRegionalCurrency(
        sinkingFund.recommendedMonthlySinkingFundUsd,
        region
      ),
      nextMilestoneTitle: sinkingFund.nextMilestone?.title || null,
      milesRemainingFormatted: sinkingFund.nextMilestone
        ? formatRegionalDistance(sinkingFund.milesRemaining, region)
        : null,
    },
    serviceLogs: normalizedLogs,
    verifiedReceiptsCount: normalizedLogs.filter((l) => l.receiptVerified).length,
    buyerActions: {
      carVerticalPartner: 'carVertical',
      carVerticalDiscountCode: 'mydriveledger',
      carVerticalUrl: carVerticalVerificationUrl,
      ppiChecklistPath: buildRegionalPath(`/checklist/${preset.id}`, region),
      tcoDossierPath: buildRegionalPath(`/tco/${preset.id}`, region),
    },
  };
}
