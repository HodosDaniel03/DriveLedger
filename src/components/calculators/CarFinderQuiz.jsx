import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Compass,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  GitCompare,
  ClipboardCheck,
  Calculator,
  Cpu,
  CheckCircle2,
} from 'lucide-react';
import { Card, PageHeader } from '../common/OdometerPrimitives';
import { useUnits } from '../../context/UnitContext';
import { VEHICLE_PRESETS } from '../../data/vehiclePresets';
import { calculateTcoProjection, isPureElectric } from '../../data/maintenanceData';
import { computeWeightedEngineDossierVerdict } from '../../data/govRegulatoryBaselines';
import {
  isPresetAvailableInRegion,
  buildRegionalPath,
  normalizeRegionId,
} from '../../data/regionalMarkets';

export const CAR_FINDER_STEPS = Object.freeze([
  {
    stepNumber: 1,
    key: 'budgetTier',
    shortLabel: 'Budget',
    question: 'What is your target purchase budget?',
    helper: 'We match realistic market transaction prices and 5-year depreciation exposure.',
    options: [
      {
        id: 'under-18k',
        title: 'Smart Value',
        badge: 'Up to $18k / £14k / €17k',
        description: 'Proven, lower-depreciation commuters with affordable independent parts.',
        maxUsd: 20500,
        targetUsd: 15500,
      },
      {
        id: '18k-30k',
        title: 'Core Everyday Sweet Spot',
        badge: '$18k–$30k / £14k–£24k / €17k–€28k',
        description: 'Modern safety tech, late-model hybrids, and clean mid-mileage family cars.',
        maxUsd: 32500,
        targetUsd: 24500,
      },
      {
        id: '30k-45k',
        title: 'Near-New & Long-Range',
        badge: '$30k–$45k / £24k–£36k / €28k–€42k',
        description: 'Low-mileage crossovers, executive tourers, and long-range EVs.',
        maxUsd: 47500,
        targetUsd: 37500,
      },
      {
        id: '45k-plus',
        title: 'Executive & Flagship',
        badge: '$45k+ / £36k+ / €42k+',
        description: 'Premium SUVs, sports sedans, and high-capacity electric flagships.',
        maxUsd: 120000,
        targetUsd: 55000,
      },
    ],
  },
  {
    stepNumber: 2,
    key: 'usageProfile',
    shortLabel: 'Commute',
    question: 'How do you drive most weeks?',
    helper: 'Short cold-engine city trips heavily penalize modern DPF diesels and favour hybrids or EVs.',
    options: [
      {
        id: 'city-short',
        title: 'Mostly Urban & School Runs',
        badge: '~7,500 mi (12k km)/yr · 80% City',
        description: 'Frequent cold starts, stop-and-go traffic, and trips under 10 miles (15 km).',
        annualMiles: 7500,
        urbanSharePct: 80,
      },
      {
        id: 'mixed-commute',
        title: 'Balanced Suburban & Highway',
        badge: '~12,000 mi (19k km)/yr · 45% City',
        description: 'Weekday suburban commuting mixed with weekend motorway or highway trips.',
        annualMiles: 12000,
        urbanSharePct: 45,
      },
      {
        id: 'highway-tourer',
        title: 'High-Mileage Highway Cruiser',
        badge: '20,000+ mi (32k+ km)/yr · 80% Highway',
        description: 'Sustained motorway speeds where thermal efficiency and range matter most.',
        annualMiles: 20000,
        urbanSharePct: 18,
      },
    ],
  },
  {
    stepNumber: 3,
    key: 'bodyStyle',
    shortLabel: 'Body Style',
    question: 'Which body format fits your household?',
    helper: 'Select your preferred footprint or keep all body types open.',
    options: [
      {
        id: 'compact-sedan',
        title: 'Hatchback or Sedan',
        badge: 'Best aero & tyre economy',
        description: 'Lower curb weight, sharper fuel/charging efficiency, and easier city parking.',
      },
      {
        id: 'suv-crossover',
        title: 'Crossover or SUV',
        badge: 'Higher seating & AWD options',
        description: 'Family cargo height, easier child-seat loading, and all-weather clearance.',
      },
      {
        id: 'wagon-utility',
        title: 'Wagon / Estate / Pickup',
        badge: 'Maximum cargo bay',
        description: 'Long load floor or towing capability without sacrificing highway stability.',
      },
      {
        id: 'any',
        title: 'Open to Any Format',
        badge: 'Rank purely by score',
        description: 'Show the highest-scoring engineering matches regardless of body shape.',
      },
    ],
  },
  {
    stepNumber: 4,
    key: 'topPriority',
    shortLabel: 'Priority',
    question: 'What matters #1 over the next 5 years?',
    helper: 'Adjusts the weighting between our 3.5x powertrain reliability score and 5-year TCO.',
    options: [
      {
        id: 'reliability',
        title: 'Bulletproof Powertrain Reliability',
        badge: 'Avoid surprise $2,500+ bills',
        description: 'Prioritizes engines without wet-belt, timing-chain, or DCT mechatronic traps.',
      },
      {
        id: 'lowest-tco',
        title: 'Lowest Monthly True Cost to Own',
        badge: 'Minimize depreciation + fuel',
        description: 'Optimizes 5-year residual value retention, fuel economy, and insurance.',
      },
      {
        id: 'driver-appeal',
        title: 'Refinement, Power & Long-Trip Comfort',
        badge: 'Balanced performance + sensible risk',
        description: 'Favours stronger output and motorway refinement while filtering out money pits.',
      },
    ],
  },
  {
    stepNumber: 5,
    key: 'powertrainPref',
    shortLabel: 'Powertrain',
    question: 'Do you have a fuel or charging preference?',
    helper: 'Pick a specific energy setup or let the telemetry engine decide.',
    options: [
      {
        id: 'hybrid-petrol',
        title: 'Self-Charging Hybrid or Petrol',
        badge: 'No home charger required',
        description: 'Refuel anywhere in 3 minutes with strong urban stop-and-go reliability.',
      },
      {
        id: 'ev',
        title: 'Pure Electric (BEV)',
        badge: 'Best with home AC charging',
        description: 'Zero oil/exhaust maintenance and ultra-low per-mile energy cost at home.',
      },
      {
        id: 'diesel',
        title: 'Long-Range Turbo Diesel',
        badge: 'Motorway & towing specialist',
        description: 'High torque and 50+ MPG highway range when driven on regular long runs.',
      },
      {
        id: 'any',
        title: 'Best Overall Engineering Match',
        badge: 'Compare all powertrains',
        description: 'Evaluate Petrol, Hybrid, EV, and Diesel side-by-side for your commute.',
      },
    ],
  },
]);

export const DEFAULT_CAR_FINDER_ANSWERS = Object.freeze({
  budgetTier: '18k-30k',
  usageProfile: 'mixed-commute',
  bodyStyle: 'any',
  topPriority: 'reliability',
  powertrainPref: 'any',
});

function matchesBodyCategory(preset, bodyStylePref) {
  if (!bodyStylePref || bodyStylePref === 'any') return 1;
  const raw = `${preset.bodyType || ''} ${preset.segment || ''} ${preset.name || ''}`.toLowerCase();
  const isSuv = /suv|crossover|rav4|cr-v|sportage|tucson|tiguan|qashqai|kuga|macan|xc60|xc90|model y|ev6|ioniq 5|cx-5/.test(raw);
  const isWagonOrTruck = /wagon|estate|touring|avant|octavia|superb|f-150|pickup|truck|van|outback/.test(raw);

  if (bodyStylePref === 'suv-crossover') return isSuv ? 1 : 0;
  if (bodyStylePref === 'wagon-utility') return isWagonOrTruck ? 1 : isSuv ? 0.45 : 0;
  if (bodyStylePref === 'compact-sedan') return !isSuv && !isWagonOrTruck ? 1 : 0;
  return 1;
}

/**
 * Pure deterministic matching engine for the 5-Step Car Finder Quiz.
 * Strictly filters by regional market availability (`US`, `UK`, `EU`) and penalizes
 * physics mismatches (e.g. Diesel DPF clogging on 80% short urban trips).
 */
export function scoreCarFinderMatches(rawAnswers = {}, region = 'US') {
  const reg = normalizeRegionId(region, 'US');
  const answers = { ...DEFAULT_CAR_FINDER_ANSWERS, ...rawAnswers };

  const budgetOpt =
    CAR_FINDER_STEPS[0].options.find((o) => o.id === answers.budgetTier) ||
    CAR_FINDER_STEPS[0].options[1];
  const usageOpt =
    CAR_FINDER_STEPS[1].options.find((o) => o.id === answers.usageProfile) ||
    CAR_FINDER_STEPS[1].options[1];

  const regionalCandidates = VEHICLE_PRESETS.filter((p) =>
    isPresetAvailableInRegion(p, reg)
  );

  const scored = regionalCandidates.map((preset) => {
    const priceUsd = Number(preset.purchasePriceUsd) || 26000;
    const isEv = isPureElectric(preset);
    const pType = String(preset.powertrain || '').toLowerCase();
    const fuel = String(preset.fuelType || '').toLowerCase();
    const isDiesel = pType === 'diesel' || (fuel.includes('diesel') && !fuel.includes('hybrid'));
    const isHybrid = pType === 'hybrid' || fuel.includes('hybrid');

    const verdict = computeWeightedEngineDossierVerdict(preset, {
      odometerMiles: preset.defaultOdometerMiles || 45000,
      urbanTripSharePct: usageOpt.urbanSharePct,
      region: reg,
      scheduleMode: 'preventative',
    });

    const tco = calculateTcoProjection({
      purchasePriceUsd: priceUsd,
      odometerMiles: preset.defaultOdometerMiles || 45000,
      annualDistanceMiles: usageOpt.annualMiles,
      mpgUs: preset.mpgUs || 32,
      isEv,
      powertrainType: preset.powertrainType || preset.powertrain,
      vehicle: preset,
      fuelPriceUsdGal: preset.defaultFuelPriceUsdGal || 3.65,
      annualInsuranceUsd: preset.annualInsuranceUsd || 1350,
      baseAnnualMaintenanceUsd: preset.baseAnnualMaintenanceUsd || 750,
      maintenanceWearFactor: preset.maintenanceWearFactor || 1.0,
      financeType: 'cash',
      downPaymentPct: 100,
      aprPct: 0,
      loanTermMonths: 0,
      horizonYears: 5,
      residualCurve10Yr: preset.residualCurve10Yr,
    });

    const monthlyTcoUsd = Math.max(180, Math.round(tco.monthlyEconomicCostUsd || 520));
    const tcoEfficiencyScore = Math.max(20, Math.min(98, Math.round(115 - monthlyTcoUsd / 11)));
    const powerScore = Math.max(35, Math.min(96, Math.round(40 + (Number(preset.powerHp) || 150) * 0.2)));

    // Priority weighting
    let composite =
      answers.topPriority === 'lowest-tco'
        ? verdict.weightedScore * 0.4 + tcoEfficiencyScore * 0.55 + powerScore * 0.05
        : answers.topPriority === 'driver-appeal'
          ? verdict.weightedScore * 0.45 + powerScore * 0.35 + tcoEfficiencyScore * 0.2
          : verdict.weightedScore * 0.65 + tcoEfficiencyScore * 0.3 + powerScore * 0.05;

    const reasons = [];

    // 1. Budget fit
    if (priceUsd <= budgetOpt.maxUsd) {
      const closeness = 1 - Math.min(1, Math.abs(priceUsd - budgetOpt.targetUsd) / 22000);
      composite += 8 + closeness * 6;
      reasons.push('Fits target purchase budget without stretching depreciation exposure.');
    } else {
      const overRatio = (priceUsd - budgetOpt.maxUsd) / Math.max(1, budgetOpt.maxUsd);
      composite -= Math.min(42, Math.round(overRatio * 65));
    }

    // 2. Body style fit
    const bodyFit = matchesBodyCategory(preset, answers.bodyStyle);
    if (bodyFit === 1 && answers.bodyStyle !== 'any') {
      composite += 10;
      reasons.push('Matches your requested body footprint and cabin practicality.');
    } else if (bodyFit === 0) {
      composite -= 22;
    }

    // 3. Powertrain preference & urban/highway physics fit
    if (answers.powertrainPref !== 'any') {
      const matchesPref =
        (answers.powertrainPref === 'ev' && isEv) ||
        (answers.powertrainPref === 'diesel' && isDiesel) ||
        (answers.powertrainPref === 'hybrid-petrol' && !isEv && !isDiesel);
      composite += matchesPref ? 14 : -30;
    }

    if (usageOpt.urbanSharePct >= 65 && isDiesel) {
      composite -= 28;
      reasons.push('Caution: Short urban trips accelerate DPF/EGR soot buildup on turbo-diesels.');
    } else if (usageOpt.urbanSharePct >= 65 && (isHybrid || isEv)) {
      composite += 9;
      reasons.push('Regenerative braking & zero-DPF architecture thrive in 80% urban traffic.');
    } else if (usageOpt.annualMiles >= 18000 && (isDiesel || isHybrid)) {
      composite += 8;
      reasons.push('Strong long-distance thermal efficiency for 20k+ annual highway miles.');
    }

    if (verdict.weightedScore >= 78) {
      reasons.unshift(
        `High ${verdict.weightedScore}/100 weighted engine reliability (${preset.engineCode || preset.fuelType}).`
      );
    }

    return {
      preset,
      matchScore: Math.max(15, Math.min(99, Math.round(composite))),
      verdict,
      monthlyTcoUsd,
      fiveYearTcoUsd: Math.round(tco.totalEconomicCostUsd || monthlyTcoUsd * 60),
      reasons: reasons.slice(0, 2),
    };
  });

  scored.sort((a, b) => b.matchScore - a.matchScore || a.monthlyTcoUsd - b.monthlyTcoUsd);
  return scored.slice(0, 3);
}

export default function CarFinderQuiz({
  onNavigateToTco,
  onNavigateToChecklist,
  onNavigateToCompare,
}) {
  const { region, formatCurrency } = useUnits();
  const [stepIndex, setStepIndex] = useState(0); // 0..4 = steps 1..5; 5 = results
  const [answers, setAnswers] = useState(DEFAULT_CAR_FINDER_ANSWERS);
  const stepHeadingRef = useRef(null);
  const didMountRef = useRef(false);

  const isResultsView = stepIndex >= CAR_FINDER_STEPS.length;
  const activeStep = !isResultsView ? CAR_FINDER_STEPS[stepIndex] : null;

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (stepHeadingRef.current && typeof stepHeadingRef.current.focus === 'function') {
      try {
        stepHeadingRef.current.focus({ preventScroll: true });
      } catch {
        // Safe focus fallback
      }
    }
  }, [stepIndex]);

  const topMatches = useMemo(() => {
    if (!isResultsView) return [];
    return scoreCarFinderMatches(answers, region || 'US');
  }, [isResultsView, answers, region]);

  const handleSelectOption = (stepKey, optionId) => {
    setAnswers((prev) => ({ ...prev, [stepKey]: optionId }));
    setStepIndex((prev) => Math.min(CAR_FINDER_STEPS.length, prev + 1));
  };

  const handleRestart = () => {
    setStepIndex(0);
  };

  return (
    <div
      data-testid="car-finder-quiz"
      className="max-w-4xl mx-auto space-y-6 pb-16 text-ink dark:text-zinc-100"
    >
      <PageHeader
        as="h1"
        title="5-Step Visual Car Finder & Reliability Matcher"
        subtitle="Match your real budget, annual mileage, and urban trip share against weighted engine-code reliability scores and 5-year ownership costs."
        className="!mb-0"
      />

      {/* Accessible Multi-Step Progress Navigation (<nav><ol> + aria-current="step" + <progress>) */}
      <Card className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs font-sans">
          <span className="font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5">
            <Compass aria-hidden="true" className="w-4 h-4 text-[#183D22] dark:text-emerald-400" />
            <span>
              {isResultsView
                ? `Top 3 ${region || 'US'}-Market Engineering Matches`
                : `Step ${stepIndex + 1} of ${CAR_FINDER_STEPS.length}: ${activeStep.shortLabel}`}
            </span>
          </span>
          <span className="font-mono tabular-nums text-muted dark:text-zinc-400">
            {isResultsView ? '100%' : `${Math.round(((stepIndex + 1) / CAR_FINDER_STEPS.length) * 100)}%`}
          </span>
        </div>

        <progress
          value={isResultsView ? CAR_FINDER_STEPS.length : stepIndex + 1}
          max={CAR_FINDER_STEPS.length}
          aria-label="Car finder quiz progress"
          className="sr-only"
        />

        <nav aria-label="Car finder quiz steps">
          <ol className="grid grid-cols-5 gap-2">
            {CAR_FINDER_STEPS.map((st, idx) => {
              const isCurrent = !isResultsView && idx === stepIndex;
              const isDone = isResultsView || idx < stepIndex;
              return (
                <li key={st.key}>
                  <button
                    type="button"
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => setStepIndex(idx)}
                    className={`w-full min-h-[40px] rounded-xl border px-2 py-1.5 text-center font-sans text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                      isCurrent
                        ? 'border-[#183D22] bg-[#183D22] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : isDone
                          ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-[#183D22] dark:text-emerald-300'
                          : 'border-border/80 dark:border-zinc-800 bg-surface-subtle dark:bg-zinc-900 text-muted dark:text-zinc-400'
                    }`}
                  >
                    <span className="font-mono mr-1">{st.stepNumber}.</span>
                    <span className="hidden sm:inline">{st.shortLabel}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </Card>

      {/* Active Wizard Step ONLY (Inactive steps omitted from DOM & keyboard Tab order) */}
      {!isResultsView && activeStep && (
        <Card
          key={activeStep.key}
          data-testid={`car-finder-step-${activeStep.stepNumber}`}
          className="p-5 sm:p-7 space-y-5"
        >
          <div className="space-y-1">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="font-sans text-lg sm:text-xl font-bold tracking-tight text-ink dark:text-zinc-50 outline-none"
            >
              {activeStep.question}
            </h2>
            <p className="font-sans text-xs sm:text-sm text-muted dark:text-zinc-400">
              {activeStep.helper}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {activeStep.options.map((opt) => {
              const isSelected = answers[activeStep.key] === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`quiz-opt-${activeStep.key}-${opt.id}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectOption(activeStep.key, opt.id)}
                  className={`text-left rounded-2xl border p-4 sm:p-5 space-y-2 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#183D22] dark:border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 ring-2 ring-[#183D22]/20 dark:ring-emerald-500/25'
                      : 'border-border/80 dark:border-zinc-800 bg-surface-subtle/60 dark:bg-zinc-900/50 hover:border-[#183D22]/60 dark:hover:border-emerald-500/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-sans text-sm sm:text-base font-bold text-ink dark:text-zinc-100">
                      {opt.title}
                    </span>
                    <span className="rounded-lg bg-surface dark:bg-zinc-800 border border-border/80 dark:border-zinc-700 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#183D22] dark:text-emerald-400 shrink-0">
                      {opt.badge}
                    </span>
                  </div>
                  <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-border/70 dark:border-zinc-800">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              className={`min-h-[44px] rounded-xl px-4 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                stepIndex === 0
                  ? 'text-muted/50 dark:text-zinc-600 cursor-not-allowed'
                  : 'border border-border dark:border-zinc-700 bg-surface dark:bg-zinc-900 text-ink dark:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-800 cursor-pointer'
              }`}
            >
              <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Previous Step</span>
            </button>

            <button
              type="button"
              data-testid="car-finder-next-btn"
              onClick={() => setStepIndex((prev) => Math.min(CAR_FINDER_STEPS.length, prev + 1))}
              className="min-h-[44px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>
                {stepIndex === CAR_FINDER_STEPS.length - 1 ? 'Reveal Top 3 Matches' : 'Next Step'}
              </span>
              <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          </div>
        </Card>
      )}

      {/* Results View: Top 3 Regional Engineering Matches + Side-by-Side Bridge */}
      {isResultsView && (
        <section data-testid="car-finder-results" className="space-y-5">
          <div className="rounded-2xl border border-emerald-300/80 dark:border-emerald-800/60 bg-surface dark:bg-[#121215] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-card">
            <div className="space-y-1">
              <h2
                ref={stepHeadingRef}
                tabIndex={-1}
                className="font-sans text-lg sm:text-xl font-bold tracking-tight text-ink dark:text-zinc-50 outline-none"
              >
                Your Top 3 Reliability-Weighted Matches
              </h2>
              <p className="font-sans text-xs text-muted dark:text-zinc-400">
                Filtered strictly for {region || 'US'}-market models with 3.5x powertrain risk weighting.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {topMatches.length >= 2 && typeof onNavigateToCompare === 'function' && (
                <button
                  type="button"
                  data-testid="car-finder-compare-top2-btn"
                  onClick={() =>
                    onNavigateToCompare(topMatches[0].preset.id, topMatches[1].preset.id)
                  }
                  className="min-h-[44px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <GitCompare aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Compare #1 vs. #2</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRestart}
                className="min-h-[44px] rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 hover:bg-canvas dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 px-3.5 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Adjust Answers</span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {topMatches.map((item, idx) => {
              const { preset, matchScore, verdict, monthlyTcoUsd, fiveYearTcoUsd, reasons } = item;
              const tcoHref = buildRegionalPath(`/tco/${preset.id}`, region || preset.primaryRegion);
              const ppiHref = buildRegionalPath(
                `/checklist/${preset.id}`,
                region || preset.primaryRegion
              );

              return (
                <Card
                  key={preset.id}
                  data-testid={`car-finder-match-${idx + 1}`}
                  className="p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#183D22] dark:bg-emerald-600 text-white px-2.5 py-0.5 font-mono text-xs font-bold">
                          #{idx + 1} · {matchScore}% Match
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-sans font-semibold ${
                            verdict.riskTier === 'GREEN'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                              : verdict.riskTier === 'AMBER'
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                          }`}
                        >
                          {verdict.riskTier === 'GREEN' ? (
                            <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5" />
                          )}
                          <span>Engine Score {verdict.weightedScore}/100</span>
                        </span>
                        {preset.engineCode && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-border/80 dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 px-2 py-0.5 font-mono text-xs text-ink dark:text-zinc-200">
                            <Cpu aria-hidden="true" className="w-3 h-3 text-muted dark:text-zinc-400" />
                            <span>{preset.engineCode}</span>
                          </span>
                        )}
                      </div>

                      <h3 className="font-sans text-base sm:text-lg font-bold text-ink dark:text-zinc-50">
                        {preset.name}
                      </h3>

                      <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
                        {verdict.twoSentenceVerdict}
                      </p>
                    </div>

                    <div className="md:text-right shrink-0 rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/70 border border-border/70 dark:border-zinc-800 px-4 py-3">
                      <span className="block font-sans text-[11px] text-muted dark:text-zinc-400">
                        Est. True Monthly Cost
                      </span>
                      <span className="font-mono text-xl font-bold tabular-nums text-ink dark:text-zinc-50">
                        {formatCurrency(monthlyTcoUsd)}
                        <span className="text-xs font-sans font-normal text-muted dark:text-zinc-400">/mo</span>
                      </span>
                      <span className="block font-mono text-[11px] tabular-nums text-muted dark:text-zinc-400 mt-0.5">
                        5-yr total: {formatCurrency(fiveYearTcoUsd)}
                      </span>
                    </div>
                  </div>

                  {reasons.length > 0 && (
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-border/70 dark:border-zinc-800 text-xs font-sans text-body dark:text-zinc-300">
                      {reasons.map((r, rIdx) => (
                        <li key={rIdx} className="flex items-start gap-2">
                          <CheckCircle2
                            aria-hidden="true"
                            className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5"
                          />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <a
                      href={tcoHref}
                      onClick={
                        onNavigateToTco
                          ? (e) => {
                              e.preventDefault();
                              onNavigateToTco(preset.id);
                            }
                          : undefined
                      }
                      className="min-h-[42px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Calculator aria-hidden="true" className="w-3.5 h-3.5" />
                      <span>Open Full Vehicle Dossier</span>
                    </a>

                    <a
                      href={ppiHref}
                      onClick={
                        onNavigateToChecklist
                          ? (e) => {
                              e.preventDefault();
                              onNavigateToChecklist(preset.id);
                            }
                          : undefined
                      }
                      className="min-h-[42px] rounded-xl border border-border dark:border-zinc-700 bg-surface dark:bg-zinc-900 hover:bg-surface-subtle dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 px-4 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ClipboardCheck aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400" />
                      <span>On-Site PPI Checklist</span>
                    </a>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
