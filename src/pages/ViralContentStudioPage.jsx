import React, { useState, useMemo } from 'react';
import {
  Film,
  Smartphone,
  Download,
  Copy,
  Check,
  MessageSquare,
  FileText,
  Car,
  GitCompare,
  Cpu,
} from 'lucide-react';
import { Card, PageHeader } from '../components/common/OdometerPrimitives';
import { useUnits } from '../context/UnitContext';
import { VEHICLE_PRESETS, getPresetById } from '../data/vehiclePresets';
import { OBD_CODES, calculateObdWorkshopEstimate } from '../data/obdCodes';
import { isObdCompatibleWithVehicle } from '../data/seoMatrixData';
import { calculateTcoProjection, isPureElectric } from '../data/maintenanceData';
import { computeWeightedEngineDossierVerdict } from '../data/govRegulatoryBaselines';
import {
  normalizeRegionId,
  getRegionSeoConfig,
  formatRegionalCurrency,
  formatRegionalDistance,
  buildRegionalPath,
} from '../data/regionalMarkets';

const STUDIO_MODES = [
  { id: 'dossier', label: 'Single Car Verdict', icon: Car },
  { id: 'rivalry', label: 'Head-to-Head Rivalry', icon: GitCompare },
  { id: 'obd', label: 'OBD-II Fault Shock', icon: Cpu },
];

function computeQuick5YrTco(preset) {
  return calculateTcoProjection({
    purchasePriceUsd: preset.purchasePriceUsd || 26000,
    odometerMiles: preset.defaultOdometerMiles || 48000,
    annualDistanceMiles: preset.annualDistanceMiles || 12000,
    mpgUs: preset.mpgUs || 32,
    isEv: isPureElectric(preset),
    powertrainType: preset.powertrainType || preset.powertrain,
    vehicle: preset,
    fuelPriceUsdGal: preset.defaultFuelPriceUsdGal || 3.75,
    annualInsuranceUsd: preset.annualInsuranceUsd || 1350,
    baseAnnualMaintenanceUsd: preset.baseAnnualMaintenanceUsd || 800,
    maintenanceWearFactor: preset.maintenanceWearFactor || 1.1,
    financeType: 'cash',
    downPaymentPct: 100,
    aprPct: 0,
    loanTermMonths: 0,
    horizonYears: 5,
    residualCurve10Yr: preset.residualCurve10Yr,
  });
}

/**
 * Pure deterministic 9:16 Shorts / TikTok / Reddit Content Package Builder.
 * Exported directly for Node verification tests.
 */
export function buildViralStudioPackage({
  mode = 'dossier',
  primaryPresetId = 'peugeot-208-12-puretech',
  rivalPresetId = 'toyota-corolla-18-hybrid',
  obdCode = 'P0016',
  region = 'UK',
} = {}) {
  const reg = normalizeRegionId(region, 'UK');
  const regCfg = getRegionSeoConfig(reg);
  const fmtMoney = (usd) => formatRegionalCurrency(usd, reg);
  const fmtDist = (mi) => formatRegionalDistance(mi, reg);

  const carA = getPresetById(primaryPresetId) || VEHICLE_PRESETS[0];
  const carB =
    getPresetById(rivalPresetId) ||
    VEHICLE_PRESETS.find((p) => p.id !== carA.id) ||
    VEHICLE_PRESETS[1];

  const verdictA = computeWeightedEngineDossierVerdict(carA, { region: reg });
  const tcoA = computeQuick5YrTco(carA);

  if (mode === 'rivalry') {
    const verdictB = computeWeightedEngineDossierVerdict(carB, { region: reg });
    const tcoB = computeQuick5YrTco(carB);
    const deltaUsd = Math.abs(tcoA.totalEconomicCostUsd - tcoB.totalEconomicCostUsd);
    const cheaper = tcoA.totalEconomicCostUsd <= tcoB.totalEconomicCostUsd ? carA : carB;
    const pricier = cheaper.id === carA.id ? carB : carA;
    const ctaPath = `mydriveledger.com${buildRegionalPath('/compare', reg)}`;

    const slides = [
      {
        slideNumber: 1,
        tag: '0–3s HOOK · 5-YEAR COST CLASH',
        headline: `${carA.shortName || carA.name} vs. ${carB.shortName || carB.name}`,
        bigStat: `${fmtMoney(deltaUsd)} GAP`,
        subline: `Same annual ${regCfg.distanceUnitLong}. Wildly different 5-year bank account hit.`,
        accent: 'amber',
      },
      {
        slideNumber: 2,
        tag: 'TRUE MONTHLY COST',
        headline: 'Real All-In Monthly Bleed',
        bigStat: `${fmtMoney(tcoA.monthlyEconomicCostUsd)} vs ${fmtMoney(tcoB.monthlyEconomicCostUsd)}`,
        subline: `Includes non-linear depreciation, fuel/energy, insurance & wear reserves (${regCfg.currencyCode}).`,
        accent: 'emerald',
      },
      {
        slideNumber: 3,
        tag: '3.5x ENGINE RELIABILITY SCORE',
        headline: 'Internal Powertrain Verdict',
        bigStat: `${verdictA.weightedScore}/100 vs ${verdictB.weightedScore}/100`,
        subline: `${carA.engineCode || carA.brand}: ${verdictA.primaryWatchpoint} | ${carB.engineCode || carB.brand}: ${verdictB.primaryWatchpoint}`,
        accent: verdictA.weightedScore < 65 || verdictB.weightedScore < 65 ? 'rose' : 'emerald',
      },
      {
        slideNumber: 4,
        tag: 'ENGINEERING WINNER',
        headline: `${cheaper.shortName || cheaper.name} Saves ${fmtMoney(deltaUsd)}`,
        bigStat: 'FREE HAGGLE LIST',
        subline: `Run your own mileage & city % at ${ctaPath}`,
        accent: 'emerald',
      },
    ];

    const script45s = [
      `[0:00–0:03 HOOK] Thinking of buying a ${pricier.shortName || pricier.name} over a ${cheaper.shortName || cheaper.name}? That badge decision costs ${fmtMoney(deltaUsd)} over five years.`,
      `[0:03–0:18 THE NUMBERS] Once you factor in real depreciation curves, fuel, insurance, and out-of-warranty repairs in ${regCfg.label}, the ${carA.shortName || carA.name} runs ${fmtMoney(tcoA.monthlyEconomicCostUsd)} a month versus ${fmtMoney(tcoB.monthlyEconomicCostUsd)} a month for the ${carB.shortName || carB.name}.`,
      `[0:18–0:35 ENGINE RISK] Under our 3.5x internal powertrain weighting, ${carA.shortName || carA.name} (${carA.engineCode || carA.fuelType}) scores ${verdictA.weightedScore} out of 100—watch out for ${verdictA.primaryWatchpoint}. Meanwhile ${carB.shortName || carB.name} scores ${verdictB.weightedScore} out of 100.`,
      `[0:35–0:45 CTA] Before viewing either car, grab the free cold-start PPI haggle checklist at ${ctaPath}.`,
    ].join('\n\n');

    const redditMarkdown = [
      `### 5-Year True Cost & Powertrain Reliability Breakdown: ${carA.name} vs. ${carB.name} (${regCfg.id})`,
      '',
      `| Metric | ${carA.shortName || carA.name} | ${carB.shortName || carB.name} |`,
      '| :--- | :--- | :--- |',
      `| **Engine / Architecture** | \`${carA.engineCode || carA.fuelType}\` | \`${carB.engineCode || carB.fuelType}\` |`,
      `| **5-Year Net Economic TCO** | **${fmtMoney(tcoA.totalEconomicCostUsd)}** | **${fmtMoney(tcoB.totalEconomicCostUsd)}** |`,
      `| **True Monthly Cost** | ${fmtMoney(tcoA.monthlyEconomicCostUsd)}/mo | ${fmtMoney(tcoB.monthlyEconomicCostUsd)}/mo |`,
      `| **Weighted Engine Score (3.5x)** | **${verdictA.weightedScore}/100** (${verdictA.tierLabel}) | **${verdictB.weightedScore}/100** (${verdictB.tierLabel}) |`,
      `| **12-Month Repair Reserve** | ${fmtMoney(verdictA.reserve12MoUsd)} | ${fmtMoney(verdictB.reserve12MoUsd)} |`,
      `| **Primary Mechanical Watchpoint** | ${verdictA.primaryWatchpoint} | ${verdictB.primaryWatchpoint} |`,
      '',
      `*Methodology: Non-linear segment residual retention + ${regCfg.govAuthorityLabel} telemetry & independent specialist labor rates (${regCfg.currencyCode}).*`,
    ].join('\n');

    return { mode, region: reg, slides, script45s, redditMarkdown };
  }

  if (mode === 'obd') {
    const resolvedDossier =
      OBD_CODES.find((c) => c.code === String(obdCode || '').toUpperCase()) || OBD_CODES[0];
    const indEst = calculateObdWorkshopEstimate(resolvedDossier, 'independent');
    const dealerEst = calculateObdWorkshopEstimate(resolvedDossier, 'dealership');
    const diyEst = calculateObdWorkshopEstimate(resolvedDossier, 'diy');
    const topCause = resolvedDossier.probableCauses?.[0];
    const ctaPath = `mydriveledger.com${buildRegionalPath('/quote-checker', reg)}`;

    const slides = [
      {
        slideNumber: 1,
        tag: `0–3s HOOK · CODE ${resolvedDossier.code}`,
        headline: `${carA.shortName || carA.name} Flashed ${resolvedDossier.code}?`,
        bigStat: `DON'T PAY ${fmtMoney(dealerEst.maxTotalUsd)}`,
        subline: `${resolvedDossier.title} — test the cheap root cause before authorizing parts cannon repairs.`,
        accent: 'rose',
      },
      {
        slideNumber: 2,
        tag: '3-TIER WORKSHOP SPREAD',
        headline: 'DIY vs. Specialist vs. Main Dealer',
        bigStat: `${fmtMoney(indEst.minTotalUsd)}–${fmtMoney(indEst.maxTotalUsd)}`,
        subline: `DIY parts: ${fmtMoney(diyEst.minTotalUsd)} | Main Dealer quote: up to ${fmtMoney(dealerEst.maxTotalUsd)}`,
        accent: 'amber',
      },
      {
        slideNumber: 3,
        tag: '#1 BAYESIAN ROOT CAUSE',
        headline: topCause ? `${topCause.cause} (${topCause.probability}%)` : resolvedDossier.title,
        bigStat: `${carA.engineCode || resolvedDossier.code}`,
        subline: topCause?.verification || 'Verify freeze-frame fuel trims and live sensor PIDs before clearing DTCs.',
        accent: 'emerald',
      },
      {
        slideNumber: 4,
        tag: 'AUDIT YOUR MECHANIC QUOTE',
        headline: 'Check Fair Labor Hours in 10 Seconds',
        bigStat: 'FREE QUOTE AUDIT',
        subline: `Benchmark your estimate at ${ctaPath}`,
        accent: 'emerald',
      },
    ];

    const script45s = [
      `[0:00–0:03 HOOK] If your ${carA.shortName || carA.name} just threw fault code ${resolvedDossier.code}, do not hand a main dealer ${fmtMoney(dealerEst.maxTotalUsd)} before checking one 5-minute sensor test.`,
      `[0:03–0:18 WHAT IT MEANS] ${resolvedDossier.code} flags "${resolvedDossier.title}". Across independent workshops, ${topCause ? `${topCause.probability}% of fixes trace back to ${topCause.cause}` : 'sensors and wiring account for a major share of misdiagnosed quotes'}.`,
      `[0:18–0:35 FAIR PRICE] DIY parts start around ${fmtMoney(diyEst.minTotalUsd)}, while a certified independent specialist charges ${fmtMoney(indEst.minTotalUsd)} to ${fmtMoney(indEst.maxTotalUsd)}—saving hundreds over franchised dealer labor rates.`,
      `[0:35–0:45 CTA] Already holding a repair quote? Punch the numbers into the free Workshop Quote Checker at ${ctaPath}.`,
    ].join('\n\n');

    const redditMarkdown = [
      `### ${carA.name} — DTC ${resolvedDossier.code} (${resolvedDossier.title}) Workshop Cost & Root-Cause Breakdown (${regCfg.id})`,
      '',
      '| Service Tier | Estimated Parts + Labor | Notes |',
      '| :--- | :--- | :--- |',
      `| **DIY Home Garage** | **${fmtMoney(diyEst.minTotalUsd)} – ${fmtMoney(diyEst.maxTotalUsd)}** | Parts only ($0/hr labor) |`,
      `| **Independent Marque Specialist** | **${fmtMoney(indEst.minTotalUsd)} – ${fmtMoney(indEst.maxTotalUsd)}** | OE-tier supplier parts (Bosch/ZF/Mahle) |`,
      `| **Franchised Main Dealership** | **${fmtMoney(dealerEst.minTotalUsd)} – ${fmtMoney(dealerEst.maxTotalUsd)}** | Branded OEM assembly + dealer flat rate |`,
      '',
      '**Probability-Ranked Root Causes:**',
      ...(resolvedDossier.probableCauses || []).slice(0, 3).map(
        (c) => `- **${c.cause} (${c.probability}%):** ${c.verification || 'Verify via live OBD-II PIDs.'}`
      ),
    ].join('\n');

    return { mode, region: reg, slides, script45s, redditMarkdown };
  }

  // Default mode: 'dossier' (Single Vehicle Buy-or-Avoid Verdict)
  const motRate = verdictA.regulatory.ukMot.passRatePct;
  const ctaPath = `mydriveledger.com${buildRegionalPath(`/checklist/${carA.id}`, reg)}`;

  const slides = [
    {
      slideNumber: 1,
      tag: `0–3s HOOK · ${carA.engineCode || carA.fuelType}`,
      headline: `Buying a Used ${carA.shortName || carA.name}?`,
      bigStat: `${verdictA.weightedScore}/100 SCORE`,
      subline: `${verdictA.tierLabel} at ${fmtDist(carA.defaultOdometerMiles || 55000)} — know the hidden bill first.`,
      accent: verdictA.riskTier === 'GREEN' ? 'emerald' : verdictA.riskTier === 'AMBER' ? 'amber' : 'rose',
    },
    {
      slideNumber: 2,
      tag: 'REAL 5-YEAR OWNERSHIP COST',
      headline: 'What Sticker Price Hides',
      bigStat: `${fmtMoney(tcoA.monthlyEconomicCostUsd)}/mo`,
      subline: `5-Yr True Cost: ${fmtMoney(tcoA.totalEconomicCostUsd)} · 12-Mo Wear Reserve: ${fmtMoney(verdictA.reserve12MoUsd)}`,
      accent: 'amber',
    },
    {
      slideNumber: 3,
      tag: '3.5x ENGINE WATCHPOINT & MOT',
      headline: verdictA.primaryWatchpoint,
      bigStat: `${motRate}% UK MOT`,
      subline: `Powertrain subscore: ${verdictA.powertrainSubscore}/100. Remember: MOT tests never open internal timing/wet-belt covers!`,
      accent: verdictA.powertrainSubscore < 65 ? 'rose' : 'emerald',
    },
    {
      slideNumber: 4,
      tag: 'ON-SITE HAGGLE LEVERAGE',
      headline: verdictA.buyOrAvoidHeadline,
      bigStat: 'LIVE PPI LIST',
      subline: `Open the free offline checklist & haggle counter at ${ctaPath}`,
      accent: 'emerald',
    },
  ];

  const script45s = [
    `[0:00–0:03 HOOK] Looking at a used ${carA.shortName || carA.name} with the ${carA.engineCode || carA.fuelType} engine? Do not sign until you check one critical mileage trap.`,
    `[0:03–0:18 REAL COST] At ${fmtDist(carA.defaultOdometerMiles || 55000)}, true all-in ownership runs ${fmtMoney(tcoA.monthlyEconomicCostUsd)} per month—or ${fmtMoney(tcoA.totalEconomicCostUsd)} over five years—with a ${fmtMoney(verdictA.reserve12MoUsd)} 12-month wear reserve.`,
    `[0:18–0:35 ENGINE VERDICT] Even with a ${motRate}% UK DVSA MOT pass rate, MOT testers never inspect internal engine assemblies. Under our 3.5x powertrain weighting, this engine scores ${verdictA.weightedScore} out of 100 because of ${verdictA.primaryWatchpoint}.`,
    `[0:35–0:45 CTA] Demand dated workshop receipts—or use our free offline PPI haggle counter at ${ctaPath} to deduct the repair on the spot.`,
  ].join('\n\n');

  const redditMarkdown = [
    `### Used Buyer Dossier: ${carA.name} (\`${carA.engineCode || carA.fuelType}\`) — ${regCfg.id} Edition`,
    '',
    '| Telemetry Metric | Value | Engineering Context |',
    '| :--- | :--- | :--- |',
    `| **Weighted Engine Verdict** | **${verdictA.weightedScore}/100** (${verdictA.tierLabel}) | Powertrain (3.5x): ${verdictA.powertrainSubscore}/100 · Chassis/MOT (1x): ${verdictA.chassisMotSubscore}/100 |`,
    `| **True Monthly Cost** | **${fmtMoney(tcoA.monthlyEconomicCostUsd)}/mo** | ${fmtMoney(tcoA.totalEconomicCostUsd)} 5-yr economic total at ${fmtDist(carA.defaultOdometerMiles || 55000)} |`,
    `| **12-Month Repair Reserve** | **${fmtMoney(verdictA.reserve12MoUsd)}** | Independent specialist parts + labor baseline |`,
    `| **#1 Inspection Watchpoint** | **${verdictA.primaryWatchpoint}** | Demand itemized invoice proof during cold-start PPI |`,
    `| **UK DVSA MOT Pass Rate** | **${motRate}%** | Note: Statutory MOT does not inspect internal timing/clutch wear |`,
    '',
    `> **Verdict:** ${verdictA.twoSentenceVerdict}`,
  ].join('\n');

  return { mode, region: reg, slides, script45s, redditMarkdown };
}

function wrapCanvasLines(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function exportSlideTo1080x1920Png(slide, filename) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // High-contrast 9:16 dark telemetry studio background
  const grad = ctx.createLinearGradient(0, 0, 0, 1920);
  grad.addColorStop(0, '#090D0B');
  grad.addColorStop(0.55, '#102417');
  grad.addColorStop(1, '#09090B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1920);

  const accentHex =
    slide.accent === 'rose'
      ? '#FB7185'
      : slide.accent === 'amber'
        ? '#FBBF24'
        : '#34D399';

  // Top brand header pill
  ctx.fillStyle = '#183D22';
  ctx.fillRect(84, 150, 360, 64);
  ctx.fillStyle = '#ECFDF5';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('DRIVELEDGER TELEMETRY', 108, 192);

  // Slide tag
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 30px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText(`SLIDE ${slide.slideNumber}/4 · ${slide.tag}`, 84, 340);

  // Headline
  ctx.fillStyle = '#FAFAFA';
  ctx.font = 'bold 68px system-ui, -apple-system, sans-serif';
  const headLines = wrapCanvasLines(ctx, slide.headline, 912);
  let cursorY = 460;
  for (const line of headLines.slice(0, 4)) {
    ctx.fillText(line, 84, cursorY);
    cursorY += 84;
  }

  // Hero stat card
  const boxY = Math.max(820, cursorY + 60);
  ctx.fillStyle = '#121815';
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.fillRect(84, boxY, 912, 260);
  ctx.strokeRect(84, boxY, 912, 260);

  ctx.fillStyle = accentHex;
  ctx.font = '900 84px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText(String(slide.bigStat).slice(0, 22), 124, boxY + 158);

  // Subline
  ctx.fillStyle = '#D4D4D8';
  ctx.font = '500 42px system-ui, -apple-system, sans-serif';
  const subLines = wrapCanvasLines(ctx, slide.subline, 912);
  let subY = boxY + 370;
  for (const line of subLines.slice(0, 5)) {
    ctx.fillText(line, 84, subY);
    subY += 58;
  }

  // Bottom watermark bar
  ctx.fillStyle = '#71717A';
  ctx.font = '600 28px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText('mydriveledger.com · Independent Automotive Telemetry (US · UK · EU)', 84, 1780);

  const dataUrl = canvas.toDataURL('image/png');
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export default function ViralContentStudioPage() {
  const { region } = useUnits();
  const [mode, setMode] = useState('dossier');
  const [primaryId, setPrimaryId] = useState('peugeot-208-12-puretech');
  const [rivalId, setRivalId] = useState('toyota-corolla-18-hybrid');
  const [obdCode, setObdCode] = useState('P0016');
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedReddit, setCopiedReddit] = useState(false);

  const primaryPreset = useMemo(() => getPresetById(primaryId), [primaryId]);
  const compatibleCodes = useMemo(
    () => OBD_CODES.filter((c) => isObdCompatibleWithVehicle(primaryPreset, c)),
    [primaryPreset]
  );

  const studioPkg = useMemo(
    () =>
      buildViralStudioPackage({
        mode,
        primaryPresetId: primaryId,
        rivalPresetId: rivalId,
        obdCode,
        region: region || 'UK',
      }),
    [mode, primaryId, rivalId, obdCode, region]
  );

  const activeSlide = studioPkg.slides[activeSlideIdx] || studioPkg.slides[0];

  const handleCopyText = async (text, setter) => {
    try {
      await navigator.clipboard?.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 2500);
    } catch {
      // Clipboard fallback
    }
  };

  const handleDownloadAllPngs = () => {
    studioPkg.slides.forEach((sl, idx) => {
      setTimeout(() => {
        exportSlideTo1080x1920Png(
          sl,
          `driveledger-${mode}-${primaryId}-slide-${idx + 1}-1080x1920.png`
        );
      }, idx * 180);
    });
  };

  return (
    <div
      data-testid="viral-content-studio-page"
      className="max-w-6xl mx-auto space-y-6 pb-16 text-ink dark:text-zinc-100"
    >
      <PageHeader
        as="h1"
        title="9:16 Shorts, TikTok & Reddit Telemetry Content Studio"
        subtitle="Generate 1080×1920 vertical PNG slides, 45-second video scripts, and zero-spam Reddit Markdown tables from any engine dossier or rivalry."
        className="!mb-0"
      />

      {/* Mode & Vehicle/Code Configuration Bar */}
      <Card className="p-5 space-y-4">
        <div
          role="group"
          aria-label="Content studio format mode"
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
        >
          {STUDIO_MODES.map((m) => {
            const IconComp = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`studio-mode-${m.id}`}
                aria-pressed={active}
                onClick={() => {
                  setMode(m.id);
                  setActiveSlideIdx(0);
                }}
                className={`min-h-[46px] rounded-xl border px-4 py-2.5 font-sans text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#183D22] bg-[#183D22] text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-border/80 dark:border-zinc-800 bg-surface-subtle dark:bg-zinc-900 text-body dark:text-zinc-300'
                }`}
              >
                <IconComp aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="studio-primary-vehicle"
              className="mb-1.5 block font-sans text-xs font-semibold text-muted dark:text-zinc-400"
            >
              Primary Vehicle Model
            </label>
            <select
              id="studio-primary-vehicle"
              value={primaryId}
              onChange={(e) => setPrimaryId(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-xs sm:text-sm text-ink dark:text-zinc-100"
            >
              {VEHICLE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.engineCode || p.fuelType})
                </option>
              ))}
            </select>
          </div>

          {mode === 'rivalry' && (
            <div>
              <label
                htmlFor="studio-rival-vehicle"
                className="mb-1.5 block font-sans text-xs font-semibold text-muted dark:text-zinc-400"
              >
                Rival Vehicle Model
              </label>
              <select
                id="studio-rival-vehicle"
                value={rivalId}
                onChange={(e) => setRivalId(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-xs sm:text-sm text-ink dark:text-zinc-100"
              >
                {VEHICLE_PRESETS.filter((p) => p.id !== primaryId).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.engineCode || p.fuelType})
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'obd' && (
            <div>
              <label
                htmlFor="studio-obd-code"
                className="mb-1.5 block font-sans text-xs font-semibold text-muted dark:text-zinc-400"
              >
                Compatible OBD-II Fault Code
              </label>
              <select
                id="studio-obd-code"
                value={obdCode}
                onChange={(e) => setObdCode(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-xs sm:text-sm text-ink dark:text-zinc-100"
              >
                {(compatibleCodes.length > 0 ? compatibleCodes : OBD_CODES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </Card>

      {/* Main Split Studio Workspace: Left 9:16 Slide Deck Preview / Right 45s Script & Reddit Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: 9:16 (1080x1920) Vertical Slide Preview & PNG Exporter */}
        <Card className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50 inline-flex items-center gap-1.5">
              <Smartphone aria-hidden="true" className="w-4 h-4 text-[#183D22] dark:text-emerald-400" />
              <span>9:16 Vertical Cards (1080×1920)</span>
            </h2>
            <span className="font-mono text-xs text-muted dark:text-zinc-400">
              Slide {activeSlide.slideNumber}/4
            </span>
          </div>

          {/* Slide selector pills */}
          <div className="grid grid-cols-4 gap-1.5">
            {studioPkg.slides.map((sl, idx) => (
              <button
                key={sl.slideNumber}
                type="button"
                aria-pressed={activeSlideIdx === idx}
                onClick={() => setActiveSlideIdx(idx)}
                className={`min-h-[38px] rounded-xl border font-mono text-xs font-bold transition-colors cursor-pointer ${
                  activeSlideIdx === idx
                    ? 'border-[#183D22] bg-[#183D22] text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-border/80 dark:border-zinc-800 bg-surface-subtle dark:bg-zinc-900 text-muted'
                }`}
              >
                #{sl.slideNumber}
              </button>
            ))}
          </div>

          {/* 9:16 Aspect-Ratio High-Contrast Card Preview */}
          <div
            data-testid="studio-9x16-preview"
            className="mx-auto w-full max-w-[310px] aspect-[9/16] rounded-3xl border-2 border-zinc-800 bg-gradient-to-b from-[#090D0B] via-[#102417] to-[#09090B] p-6 flex flex-col justify-between text-white shadow-xl"
          >
            <div className="space-y-3">
              <span className="inline-block rounded-md bg-[#183D22] px-2.5 py-1 font-sans text-[10px] font-bold tracking-wider uppercase text-emerald-100">
                DriveLedger Telemetry
              </span>
              <span
                className={`block font-mono text-[11px] font-bold ${
                  activeSlide.accent === 'rose'
                    ? 'text-rose-400'
                    : activeSlide.accent === 'amber'
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                }`}
              >
                SLIDE {activeSlide.slideNumber}/4 · {activeSlide.tag}
              </span>
              <h3 className="font-sans text-xl font-extrabold leading-tight text-zinc-50">
                {activeSlide.headline}
              </h3>
            </div>

            <div
              className={`rounded-2xl border-2 bg-zinc-950/85 p-4 text-center ${
                activeSlide.accent === 'rose'
                  ? 'border-rose-400 text-rose-300'
                  : activeSlide.accent === 'amber'
                    ? 'border-amber-300 text-amber-300'
                    : 'border-emerald-400 text-emerald-300'
              }`}
            >
              <span className="font-mono text-2xl font-black tracking-tight break-words">
                {activeSlide.bigStat}
              </span>
            </div>

            <div className="space-y-3">
              <p className="font-sans text-xs text-zinc-200 leading-relaxed">
                {activeSlide.subline}
              </p>
              <span className="block pt-2 border-t border-zinc-800 font-mono text-[10px] text-zinc-400">
                mydriveledger.com · US · UK · EU
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="studio-download-current-png"
              onClick={() =>
                exportSlideTo1080x1920Png(
                  activeSlide,
                  `driveledger-${mode}-${primaryId}-slide-${activeSlide.slideNumber}-1080x1920.png`
                )
              }
              className="min-h-[42px] rounded-xl border border-border-strong bg-surface-subtle dark:bg-zinc-900 px-3.5 py-2 font-sans text-xs font-semibold text-ink dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 hover:border-[#183D22] cursor-pointer"
            >
              <Download aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Save Slide #{activeSlide.slideNumber} PNG</span>
            </button>

            <button
              type="button"
              data-testid="studio-download-all-pngs"
              onClick={handleDownloadAllPngs}
              className="min-h-[42px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-2 font-sans text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Film aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Download All 4 PNGs</span>
            </button>
          </div>
        </Card>

        {/* Right: 45-Second Video Script + Subreddit Markdown Table */}
        <div className="lg:col-span-7 space-y-5">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50 inline-flex items-center gap-1.5">
                <FileText aria-hidden="true" className="w-4 h-4 text-[#183D22] dark:text-emerald-400" />
                <span>45-Second Shorts / TikTok / Reels Script</span>
              </h2>
              <button
                type="button"
                data-testid="studio-copy-script-btn"
                onClick={() => handleCopyText(studioPkg.script45s, setCopiedScript)}
                className="min-h-[38px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 text-white px-3.5 py-1.5 font-sans text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedScript ? (
                  <>
                    <Check aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Script Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Copy 45s Script</span>
                  </>
                )}
              </button>
            </div>
            <pre
              data-testid="studio-script-output"
              className="w-full whitespace-pre-wrap rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle dark:bg-zinc-950 p-4 font-mono text-xs text-ink dark:text-zinc-200 leading-relaxed"
            >
              {studioPkg.script45s}
            </pre>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-50 inline-flex items-center gap-1.5">
                  <MessageSquare aria-hidden="true" className="w-4 h-4 text-[#183D22] dark:text-emerald-400" />
                  <span>Reddit Markdown Data Table</span>
                </h2>
                <p className="font-sans text-[11px] text-muted dark:text-zinc-400">
                  Ad-free format for r/whatcarshouldIbuy, r/CarTalkUK &amp; r/MechanicAdvice
                </p>
              </div>

              <button
                type="button"
                data-testid="studio-copy-reddit-btn"
                onClick={() => handleCopyText(studioPkg.redditMarkdown, setCopiedReddit)}
                className="min-h-[38px] rounded-xl border border-border-strong bg-surface-subtle dark:bg-zinc-900 hover:border-[#183D22] px-3.5 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedReddit ? (
                  <>
                    <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Markdown Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Copy Reddit Table</span>
                  </>
                )}
              </button>
            </div>
            <pre
              data-testid="studio-reddit-output"
              className="w-full max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle dark:bg-zinc-950 p-4 font-mono text-xs text-ink dark:text-zinc-200 leading-relaxed"
            >
              {studioPkg.redditMarkdown}
            </pre>
          </Card>
        </div>
      </div>
    </div>
  );
}
