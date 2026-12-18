/**
 * DriveLedger v3.0 | Smart Hybrid "Give-to-Get" Community Invoice Engine & Outlier Quarantine
 *
 * Shared pure-JS engine used by both the Cloudflare D1 Worker (`src/worker/communityInvoicesApi.js`)
 * and the client UI (`CommunityInvoicesPanel.jsx`, `CommunityInvoiceModal.jsx`).
 *
 * Rules:
 * - Aggregated medians (P10, Median, P90, Parts vs Labor split, DIY difficulty) + 3 sample invoices
 *   are ALWAYS public and crawlable by search/AI engines (preventing fake unlock spam from pre-purchase buyers).
 * - Full filterable invoice ledger unlocks once a user submits 1 real invoice OR saves a Digital Garage.
 * - Automated statistical quarantine (`is_outlier_quarantined = 1`) isolates troll/typo submissions
 *   outside realistic workshop bounds (`[0.20 * diyMin, 3.8 * dealerP90]`).
 */

import { getPresetById } from './vehiclePresets.js';
import { getRegionSeoConfig, normalizeRegionId } from './regionalMarkets.js';

export const COMMUNITY_UNLOCK_STORAGE_KEY = 'driveledger_community_unlocked_v3';
export const COMMUNITY_LOCAL_SUBMISSIONS_KEY = 'driveledger_community_submissions_v3';

export const INVOICE_REPAIR_ASSEMBLIES = Object.freeze([
  {
    id: 'timing-belt-water-pump',
    label: 'Timing Chain / Wet Belt & Water Pump',
    diyDifficulty: 4,
    partsSharePct: 44,
    independentUsd: { p10: 780, median: 1140, p90: 1580 },
    dealerUsd: { p10: 1290, median: 1850, p90: 2540 },
    diyUsd: { p10: 240, median: 380, p90: 560 },
  },
  {
    id: 'dsg-zf-trans-service',
    label: 'DSG / Dual-Clutch / Automatic ATF & Filter',
    diyDifficulty: 3,
    partsSharePct: 52,
    independentUsd: { p10: 340, median: 520, p90: 760 },
    dealerUsd: { p10: 650, median: 940, p90: 1350 },
    diyUsd: { p10: 165, median: 245, p90: 340 },
  },
  {
    id: 'dpf-scr-cleaning',
    label: 'DPF / EGR / AdBlue SCR Cleaning or Renewal',
    diyDifficulty: 3,
    partsSharePct: 48,
    independentUsd: { p10: 480, median: 1120, p90: 2050 },
    dealerUsd: { p10: 1380, median: 2550, p90: 3950 },
    diyUsd: { p10: 140, median: 310, p90: 620 },
  },
  {
    id: 'hpfp-injectors',
    label: 'High-Pressure Fuel Pump (HPFP) / Injectors',
    diyDifficulty: 4,
    partsSharePct: 64,
    independentUsd: { p10: 920, median: 1490, p90: 2280 },
    dealerUsd: { p10: 1790, median: 2780, p90: 4150 },
    diyUsd: { p10: 480, median: 790, p90: 1250 },
  },
  {
    id: 'dmf-clutch-pack',
    label: 'Dual-Mass Flywheel & Clutch / Mechatronic',
    diyDifficulty: 5,
    partsSharePct: 56,
    independentUsd: { p10: 1080, median: 1590, p90: 2240 },
    dealerUsd: { p10: 1920, median: 2790, p90: 3820 },
    diyUsd: { p10: 540, median: 780, p90: 1090 },
  },
  {
    id: 'suspension-brakes-refresh',
    label: 'Front Suspension Arms, Dampers & Brake Rotors',
    diyDifficulty: 2,
    partsSharePct: 58,
    independentUsd: { p10: 420, median: 690, p90: 1080 },
    dealerUsd: { p10: 780, median: 1240, p90: 1790 },
    diyUsd: { p10: 210, median: 340, p90: 510 },
  },
  {
    id: 'ev-thermal-obc-service',
    label: 'EV Heat-Pump Valve / OBC-ICCU / Coolant Loop',
    diyDifficulty: 5,
    partsSharePct: 60,
    independentUsd: { p10: 580, median: 1050, p90: 1780 },
    dealerUsd: { p10: 1120, median: 1890, p90: 3100 },
    diyUsd: { p10: 260, median: 440, p90: 720 },
  },
]);

export function getInvoiceAssemblyById(assemblyId) {
  return (
    INVOICE_REPAIR_ASSEMBLIES.find((a) => a.id === assemblyId) ||
    INVOICE_REPAIR_ASSEMBLIES[0]
  );
}

/**
 * Evaluates whether a submitted invoice amount falls within plausible P5-P95 physical bounds.
 * Flags extreme troll/typo numbers (`isOutlierQuarantined = true`) so public medians stay clean.
 */
export function evaluateInvoiceOutlierStatus({
  assemblyId,
  amountUsdNorm,
  wearFactor = 1.0,
}) {
  const assembly = getInvoiceAssemblyById(assemblyId);
  const scale = Math.max(0.75, Math.min(2.2, Number(wearFactor) || 1.0));
  const minPlausibleUsd = Math.round(assembly.diyUsd.p10 * scale * 0.22);
  const maxPlausibleUsd = Math.round(assembly.dealerUsd.p90 * scale * 3.8);
  const val = Number(amountUsdNorm);

  if (!Number.isFinite(val) || val < minPlausibleUsd || val > maxPlausibleUsd) {
    return {
      isOutlierQuarantined: true,
      minPlausibleUsd,
      maxPlausibleUsd,
      reason: `Outside plausible workshop bounds ($${minPlausibleUsd} - $${maxPlausibleUsd} USD equivalent).`,
    };
  }

  return {
    isOutlierQuarantined: false,
    minPlausibleUsd,
    maxPlausibleUsd,
    reason: null,
  };
}

/**
 * Generates deterministic, realistic baseline community records per vehicle preset
 * so users and search crawlers see calibrated owner benchmarks immediately alongside live D1 rows.
 */
export function buildBaselineInvoicesForPreset(presetOrId, regionId = 'US') {
  const preset =
    typeof presetOrId === 'string' ? getPresetById(presetOrId) : presetOrId || getPresetById('vw-golf-20-tdi');
  const reg = normalizeRegionId(regionId, preset.primaryRegion || 'US');
  const regCfg = getRegionSeoConfig(reg);
  const scale = Math.max(0.85, Math.min(1.85, Number(preset.maintenanceWearFactor) || 1.05));
  const isEv = Boolean(preset.isEv);
  const isDiesel = String(preset.powertrain || '').toLowerCase().includes('diesel');

  const candidateAssemblies = isEv
    ? ['suspension-brakes-refresh', 'ev-thermal-obc-service']
    : isDiesel
      ? ['timing-belt-water-pump', 'dpf-scr-cleaning', 'dsg-zf-trans-service', 'dmf-clutch-pack', 'suspension-brakes-refresh']
      : ['timing-belt-water-pump', 'dsg-zf-trans-service', 'hpfp-injectors', 'suspension-brakes-refresh'];

  const seedSpecs = [
    { idx: 0, tier: 'independent', mult: 0.96, odoKm: 118000, year: 2026, verified: 1 },
    { idx: 1, tier: 'dealer', mult: 1.04, odoKm: 94000, year: 2026, verified: 1 },
    { idx: 2, tier: 'independent', mult: 1.08, odoKm: 146000, year: 2025, verified: 0 },
    { idx: 0, tier: 'diy', mult: 1.0, odoKm: 132000, year: 2025, verified: 1 },
    { idx: 3 % candidateAssemblies.length, tier: 'independent', mult: 0.92, odoKm: 164000, year: 2026, verified: 1 },
    { idx: 1 % candidateAssemblies.length, tier: 'independent', mult: 1.02, odoKm: 88000, year: 2025, verified: 0 },
  ];

  return seedSpecs.map((spec, i) => {
    const assembly = getInvoiceAssemblyById(candidateAssemblies[spec.idx % candidateAssemblies.length]);
    const tierBucket =
      spec.tier === 'dealer'
        ? assembly.dealerUsd
        : spec.tier === 'diy'
          ? assembly.diyUsd
          : assembly.independentUsd;
    const usdNorm = Math.round(tierBucket.median * scale * spec.mult);
    const localAmount = Math.round(usdNorm * regCfg.currencyRate);
    const partsShare = spec.tier === 'diy' ? 1.0 : assembly.partsSharePct / 100;
    const partsLocal = Math.round(localAmount * partsShare);
    const laborLocal = Math.max(0, localAmount - partsLocal);

    return {
      id: `seed-${preset.id}-${i + 1}`,
      presetId: preset.id,
      engineCode: preset.engineCode || '',
      region: reg,
      assemblyId: assembly.id,
      assemblyLabel: assembly.label,
      workshopTier: spec.tier,
      partsAmountLocal: partsLocal,
      laborAmountLocal: laborLocal,
      amountLocal: localAmount,
      currencyCode: regCfg.currencyCode,
      currencySymbol: regCfg.currencySymbol,
      amountUsdNorm: usdNorm,
      odometerKm: spec.odoKm,
      repairYear: spec.year,
      diyDifficulty: assembly.diyDifficulty,
      isVerifiedReceipt: Boolean(spec.verified),
      isOutlierQuarantined: false,
    };
  });
}

function computePercentile(sortedNums, pct) {
  if (!sortedNums.length) return 0;
  const pos = (sortedNums.length - 1) * pct;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sortedNums[base + 1] !== undefined) {
    return Math.round(sortedNums[base] + rest * (sortedNums[base + 1] - sortedNums[base]));
  }
  return Math.round(sortedNums[base]);
}

/**
 * Aggregates clean (non-quarantined) community invoices into public SEO summary bands
 * and enforces the Smart Hybrid Give-to-Get visibility slice (`3` public samples vs full list).
 */
export function buildHybridCommunityLedgerResponse({
  preset,
  regionId = 'US',
  dbRows = [],
  unlocked = false,
}) {
  const reg = normalizeRegionId(regionId, preset?.primaryRegion || 'US');
  const regCfg = getRegionSeoConfig(reg);
  const baseline = buildBaselineInvoicesForPreset(preset, reg);

  const normalizedDb = dbRows
    .filter((r) => !r.is_outlier_quarantined && !r.isOutlierQuarantined)
    .map((r) => {
      const assembly = getInvoiceAssemblyById(r.assembly_id || r.assemblyId);
      const usdNorm = Number(r.amount_usd_norm ?? r.amountUsdNorm) || 600;
      const amountLocal = Math.round(usdNorm * regCfg.currencyRate);
      const partsShare = (r.workshop_tier || r.workshopTier) === 'diy' ? 1.0 : assembly.partsSharePct / 100;
      const partsLocal =
        r.parts_amount_local != null && r.currency_code === regCfg.currencyCode
          ? Math.round(Number(r.parts_amount_local))
          : Math.round(amountLocal * partsShare);
      return {
        id: r.id,
        presetId: r.preset_id || r.presetId || preset?.id,
        engineCode: r.engine_code || r.engineCode || preset?.engineCode || '',
        region: r.region || reg,
        assemblyId: assembly.id,
        assemblyLabel: assembly.label,
        workshopTier: r.workshop_tier || r.workshopTier || 'independent',
        partsAmountLocal: partsLocal,
        laborAmountLocal: Math.max(0, amountLocal - partsLocal),
        amountLocal,
        currencyCode: regCfg.currencyCode,
        currencySymbol: regCfg.currencySymbol,
        amountUsdNorm: usdNorm,
        odometerKm: Number(r.odometer_km ?? r.odometerKm) || 100000,
        repairYear: Number(r.repair_year ?? r.repairYear) || 2026,
        diyDifficulty: Number(r.diy_difficulty ?? r.diyDifficulty) || assembly.diyDifficulty,
        isVerifiedReceipt: Boolean(r.is_verified_receipt ?? r.isVerifiedReceipt),
        isCommunitySubmission: true,
      };
    });

  const allClean = [...normalizedDb, ...baseline];
  const sortedAmounts = allClean.map((x) => x.amountLocal).sort((a, b) => a - b);
  const nonDiy = allClean.filter((x) => x.workshopTier !== 'diy');
  const avgPartsSharePct =
    nonDiy.length > 0
      ? Math.round(
          nonDiy.reduce((acc, x) => acc + (x.amountLocal > 0 ? (x.partsAmountLocal / x.amountLocal) * 100 : 50), 0) /
            nonDiy.length
        )
      : 52;
  const avgDiyDifficulty = +(
    allClean.reduce((acc, x) => acc + (Number(x.diyDifficulty) || 3), 0) / Math.max(1, allClean.length)
  ).toFixed(1);

  return {
    ok: true,
    presetId: preset?.id,
    region: reg,
    currencyCode: regCfg.currencyCode,
    currencySymbol: regCfg.currencySymbol,
    unlocked: Boolean(unlocked),
    summary: {
      totalInvoicesCount: allClean.length,
      verifiedReceiptsCount: allClean.filter((x) => x.isVerifiedReceipt).length,
      p10Local: computePercentile(sortedAmounts, 0.1),
      medianLocal: computePercentile(sortedAmounts, 0.5),
      p90Local: computePercentile(sortedAmounts, 0.9),
      avgPartsSharePct,
      avgLaborSharePct: 100 - avgPartsSharePct,
      avgDiyDifficulty,
    },
    publicSamples: allClean.slice(0, 3),
    invoices: unlocked ? allClean : allClean.slice(0, 3),
    lockedHiddenCount: unlocked ? 0 : Math.max(0, allClean.length - 3),
  };
}
