import React, { useMemo } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
  Cpu,
  FileCheck2,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { useUnits } from '../../../context/UnitContext';
import { computeWeightedEngineDossierVerdict } from '../../../data/govRegulatoryBaselines';

export default function EngineVerdictBanner({
  preset,
  odometerMiles,
  monthlyCostUsd,
  urbanTripSharePct = 45,
  onOpenChecklist,
  onOpenTimeline,
}) {
  const { region, formatCurrency, formatDistance } = useUnits();

  const verdict = useMemo(() => {
    if (!preset || preset.id === '__unselected__') return null;
    return computeWeightedEngineDossierVerdict(preset, {
      odometerMiles,
      urbanTripSharePct,
      region,
      scheduleMode: 'preventative',
    });
  }, [preset, odometerMiles, urbanTripSharePct, region]);

  if (!verdict || !preset) return null;

  const tierStyles =
    verdict.riskTier === 'GREEN'
      ? {
          cardBorder: 'border-emerald-300/80 dark:border-emerald-800/70',
          scoreBg: 'bg-[#183D22] dark:bg-emerald-700 text-white',
          pillBg:
            'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
          Icon: ShieldCheck,
        }
      : verdict.riskTier === 'AMBER'
        ? {
            cardBorder: 'border-amber-300/80 dark:border-amber-800/70',
            scoreBg: 'bg-amber-600 dark:bg-amber-700 text-white',
            pillBg:
              'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
            Icon: AlertTriangle,
          }
        : {
            cardBorder: 'border-rose-300/80 dark:border-rose-800/70',
            scoreBg: 'bg-rose-700 dark:bg-rose-800 text-white',
            pillBg:
              'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
            Icon: ShieldAlert,
          };

  const StatusIcon = tierStyles.Icon;
  const reg = verdict.regulatory;

  return (
    <section
      data-testid="engine-verdict-banner"
      aria-labelledby="engine-verdict-heading"
      className={`rounded-2xl border ${tierStyles.cardBorder} bg-surface dark:bg-[#121215] p-5 sm:p-6 shadow-card transition-colors`}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
        {/* Left: Weighted 0-100 Score & 2-Sentence Engineering Verdict */}
        <div className="flex items-start gap-4 min-w-0 flex-1">
          <div
            data-testid="engine-verdict-score-box"
            className={`${tierStyles.scoreBg} rounded-2xl px-3.5 py-3 shrink-0 flex flex-col items-center justify-center min-w-[78px] shadow-xs`}
          >
            <span className="font-mono tabular-nums text-2xl sm:text-3xl font-extrabold leading-none">
              {verdict.weightedScore}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider opacity-90 mt-1">
              / 100 pts
            </span>
          </div>

          <div className="min-w-0 space-y-2 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="engine-verdict-tier-pill"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-sans font-semibold ${tierStyles.pillBg}`}
              >
                <StatusIcon aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>{verdict.tierLabel}</span>
              </span>

              {preset.engineCode && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-border/80 dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 px-2.5 py-0.5 font-mono text-xs font-semibold text-ink dark:text-zinc-200">
                  <Cpu aria-hidden="true" className="w-3 h-3 text-muted dark:text-zinc-400" />
                  <span>{preset.engineCode}</span>
                </span>
              )}

              <span className="font-mono text-[11px] text-muted dark:text-zinc-400 tabular-nums">
                Powertrain (3.5x): <strong className="text-ink dark:text-zinc-200">{verdict.powertrainSubscore}</strong> · Chassis/MOT (1x): <strong className="text-ink dark:text-zinc-200">{verdict.chassisMotSubscore}</strong>
              </span>
            </div>

            <h2
              id="engine-verdict-heading"
              className="font-sans text-base sm:text-lg font-bold tracking-tight text-ink dark:text-zinc-50 leading-snug"
            >
              {preset.shortName || preset.name}: {verdict.buyOrAvoidHeadline}
            </h2>

            <p className="font-sans text-xs sm:text-sm text-body dark:text-zinc-300 leading-relaxed max-w-[78ch]">
              {verdict.twoSentenceVerdict}
            </p>
          </div>
        </div>

        {/* Right: Quick Financial & Action Strip */}
        <div className="flex flex-row lg:flex-col justify-between lg:items-end gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-border/70 dark:border-zinc-800 shrink-0">
          <div className="lg:text-right">
            <span className="block font-sans text-[11px] text-muted dark:text-zinc-400">
              Real monthly cost at {formatDistance(odometerMiles)}
            </span>
            <span className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-ink dark:text-zinc-50">
              {formatCurrency(monthlyCostUsd)}
              <span className="text-xs font-sans font-normal text-muted dark:text-zinc-400">/mo</span>
            </span>
            <span className="block font-sans text-[11px] text-muted dark:text-zinc-400 mt-0.5">
              12-mo wear reserve:{' '}
              <strong className="font-mono tabular-nums text-ink dark:text-zinc-200">
                {formatCurrency(verdict.reserve12MoUsd)}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {typeof onOpenTimeline === 'function' && (
              <button
                type="button"
                onClick={onOpenTimeline}
                className="min-h-[40px] rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle hover:bg-canvas dark:bg-zinc-900 dark:hover:bg-zinc-800 px-3 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 transition-colors cursor-pointer"
              >
                Mileage Timeline ↓
              </button>
            )}
            {typeof onOpenChecklist === 'function' && (
              <button
                type="button"
                onClick={onOpenChecklist}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-1.5 font-sans text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Inspect &amp; Haggle</span>
                <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Verifiable Multi-Region Regulatory Authority Bar (Anti-Black-Box E-E-A-T Strip) */}
      <div
        data-testid="regulatory-authority-strip"
        className="mt-4 pt-3.5 border-t border-border/70 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs font-sans"
      >
        <div className="rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/70 px-3 py-2 flex items-start gap-2">
          <FileCheck2 aria-hidden="true" className="w-4 h-4 text-[#183D22] dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-semibold text-ink dark:text-zinc-100 block">
              UK DVSA MOT Pass Rate:{' '}
              <span className="font-mono tabular-nums">{reg.ukMot.passRatePct}%</span>
            </span>
            <span className="text-[11px] text-muted dark:text-zinc-400 block truncate">
              Peer avg {reg.ukMot.nationalPeerAvgPct}% · Top MOT item: {reg.ukMot.topFailureCategories[0]?.category}
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/70 px-3 py-2 flex items-start gap-2">
          <AlertTriangle aria-hidden="true" className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-semibold text-ink dark:text-zinc-100 block truncate">
              {reg.euSafetyGate.alertId}
            </span>
            <span className="text-[11px] text-muted dark:text-zinc-400 block truncate">
              {reg.euSafetyGate.component}
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/70 px-3 py-2 flex items-start gap-2">
          <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-primary-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-semibold text-ink dark:text-zinc-100 block truncate">
              US NHTSA {reg.usNhtsa.campaignNumber} &amp; EPA
            </span>
            <span className="text-[11px] text-muted dark:text-zinc-400 block truncate">
              {preset.isEv
                ? 'Official EPA EV efficiency & NHTSA campaign watch'
                : `EPA ${reg.usEpa.combinedMpgUs} MPG US (${reg.usEpa.combinedL100Km} L/100km)`}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
