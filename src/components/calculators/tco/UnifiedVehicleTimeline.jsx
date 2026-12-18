import React, { useState, useMemo } from 'react';
import {
  Wrench,
  AlertTriangle,
  ShieldAlert,
  FileCheck2,
  Gauge,
} from 'lucide-react';
import { Card } from '../../common/OdometerPrimitives';
import { useUnits } from '../../../context/UnitContext';
import { isPureElectric } from '../../../data/maintenanceData';
import { getKnownIssuesForEngine } from '../../../data/vehicles/index.js';
import { getRegulatoryDossierForPreset } from '../../../data/govRegulatoryBaselines';

const TIER_MULTIPLIERS = {
  diy: { id: 'diy', label: 'DIY Parts', mult: 0.38 },
  independent: { id: 'independent', label: 'Independent Shop', mult: 1.0 },
  dealer: { id: 'dealer', label: 'Main Dealership', mult: 1.62 },
};

const FILTER_OPTIONS = [
  { id: 'all', label: 'All Horizon Events' },
  { id: 'failure', label: 'Engine Failure Windows' },
  { id: 'service', label: 'Scheduled Services' },
  { id: 'regulatory', label: 'MOT & Recall Checks' },
];

function parseKnownIssueUsdRange(issue) {
  const minEur = Number(issue?.repairCost?.minEur);
  const maxEur = Number(issue?.repairCost?.maxEur);
  if (Number.isFinite(minEur) && Number.isFinite(maxEur) && maxEur > 0) {
    return [Math.round(minEur / 0.92), Math.round(maxEur / 0.92)];
  }
  const minUsd = Number(issue?.repairCost?.minUsd);
  const maxUsd = Number(issue?.repairCost?.maxUsd);
  if (Number.isFinite(minUsd) && Number.isFinite(maxUsd) && maxUsd > 0) {
    return [Math.round(minUsd), Math.round(maxUsd)];
  }
  return [650, 1850];
}

export function buildUnifiedVehicleTimelineEvents(preset, region = 'US') {
  if (!preset || preset.id === '__unselected__') return [];
  const isEv = isPureElectric(preset);
  const wearScale = Math.max(0.85, Math.min(1.85, Number(preset.maintenanceWearFactor) || 1.05));
  const events = [];

  // 1. Scheduled Preventative Maintenance Milestones
  const baseServices = isEv
    ? [
        {
          id: 'svc-30k-ev',
          minMiles: 28000,
          maxMiles: 32000,
          kind: 'service',
          severity: 'low',
          title: 'DOT 4 Brake Fluid, Cabin HEPA & Regen Rotor Clean',
          detail: 'Lubricate sliding brake caliper pins to prevent regen-induced disc corrosion.',
          indUsdRange: [190, 340],
        },
        {
          id: 'svc-60k-ev',
          minMiles: 58000,
          maxMiles: 65000,
          kind: 'service',
          severity: 'moderate',
          title: 'Drive-Unit Reduction Gear Oil & HV Thermal Loop Check',
          detail: 'Replace reduction gearbox oil and pressure-test battery chiller / heat-pump valve manifold.',
          indUsdRange: [340, 620],
        },
        {
          id: 'svc-100k-ev',
          minMiles: 95000,
          maxMiles: 115000,
          kind: 'service',
          severity: 'moderate',
          title: 'Suspension Control Arm Bushes & HV Coolant Exchange',
          detail: 'Curb-weight load wears front lower hydro-bushes and ball joints by 100k miles.',
          indUsdRange: [580, 1180],
        },
      ]
    : [
        {
          id: 'svc-35k-fluid',
          minMiles: 35000,
          maxMiles: 42000,
          kind: 'service',
          severity: 'low',
          title: 'Transmission / Dual-Clutch ATF & Hydraulic Brake Flush',
          detail: 'Ignore OEM "lifetime fluid" claims—fresh DSG/ZF fluid prevents mechatronic solenoid wear.',
          indUsdRange: [360, 640],
        },
        {
          id: 'svc-60k-major',
          minMiles: 55000,
          maxMiles: 68000,
          kind: 'service',
          severity: 'moderate',
          title: 'Major 60k Service: Plugs/Fuel Filter, Aux Belt & Coolant Loop',
          detail: 'Inspect water pump housing for seepage and test 12V AGM battery conductance.',
          indUsdRange: [440, 790],
        },
        {
          id: 'svc-95k-timing',
          minMiles: 85000,
          maxMiles: 105000,
          kind: 'service',
          severity: 'high',
          title: 'Preventative Timing Belt / Chain Tensioner & Water Pump',
          detail: 'Specialist preventative horizon ahead of OEM marketing interval to avoid valve-piston contact.',
          indUsdRange: [780, 1450],
        },
      ];

  for (const svc of baseServices) {
    events.push({
      ...svc,
      indUsdRange: [
        Math.round(svc.indUsdRange[0] * wearScale),
        Math.round(svc.indUsdRange[1] * wearScale),
      ],
      sourceBadge: 'Specialist Schedule',
    });
  }

  // 2. Engine-Code Specific Known Failure Windows
  const knownIssues = getKnownIssuesForEngine(preset.id) || [];
  knownIssues.slice(0, 5).forEach((iss, idx) => {
    const minKm = Number(iss.criticalMileage?.minKm) || 80000;
    const maxKm = Number(iss.criticalMileage?.maxKm) || 160000;
    const minMiles = Math.round(minKm / 1.609344);
    const maxMiles = Math.max(minMiles + 10000, Math.round(maxKm / 1.609344));
    events.push({
      id: `flaw-${iss.id || idx}`,
      minMiles,
      maxMiles,
      kind: 'failure',
      severity: iss.severity === 'critical' ? 'critical' : 'high',
      title: iss.name,
      detail: iss.prevention || iss.symptoms || 'Model-specific powertrain vulnerability window.',
      indUsdRange: parseKnownIssueUsdRange(iss),
      sourceBadge: preset.engineCode || 'Engine Dossier',
    });
  });

  if (knownIssues.length === 0 && preset.criticalDefectTag) {
    events.push({
      id: 'flaw-primary-tag',
      minMiles: 62000,
      maxMiles: 112000,
      kind: 'failure',
      severity: 'high',
      title: String(preset.criticalDefectTag).replace(/^⚠️\s*/, ''),
      detail: preset.knownRiskNotes || 'Inspect documented workshop invoices across this mileage band.',
      indUsdRange: [Math.round(680 * wearScale), Math.round(1680 * wearScale)],
      sourceBadge: preset.engineCode || 'Engine Watchpoint',
    });
  }

  // 3. Official Regulatory & UK DVSA MOT Inspection Horizon
  const regDossier = getRegulatoryDossierForPreset(preset, region);
  events.push({
    id: 'reg-mot-recall',
    minMiles: 45000,
    maxMiles: 90000,
    kind: 'regulatory',
    severity: 'moderate',
    title: `${regDossier.euSafetyGate.alertId} & DVSA MOT Peak Advisory Window`,
    detail: `${regDossier.euSafetyGate.component}. UK MOT pass rate benchmark: ${regDossier.ukMot.passRatePct}% (top MOT defect: ${regDossier.ukMot.topFailureCategories[0]?.category}).`,
    indUsdRange: [180, 620],
    sourceBadge: 'Official Authority',
  });

  return events.sort((a, b) => a.minMiles - b.minMiles);
}

export default function UnifiedVehicleTimeline({
  preset,
  odometerMiles = 48000,
}) {
  const { region, distanceUnit, formatCurrency, formatDistance } = useUnits();
  const [activeFilter, setActiveFilter] = useState('all');
  const [workshopTier, setWorkshopTier] = useState('independent');

  const allEvents = useMemo(
    () => buildUnifiedVehicleTimelineEvents(preset, region),
    [preset, region]
  );

  const visibleEvents = useMemo(() => {
    if (activeFilter === 'all') return allEvents;
    return allEvents.filter((ev) => ev.kind === activeFilter);
  }, [allEvents, activeFilter]);

  if (!preset || preset.id === '__unselected__' || allEvents.length === 0) {
    return null;
  }

  const tierCfg = TIER_MULTIPLIERS[workshopTier] || TIER_MULTIPLIERS.independent;
  const maxAxisMiles = 160000;
  const currentPct = Math.max(2, Math.min(98, Math.round((odometerMiles / maxAxisMiles) * 100)));

  const formatScaledRange = (indRange) => {
    const low = Math.round((indRange[0] || 200) * tierCfg.mult);
    const high = Math.round((indRange[1] || 500) * tierCfg.mult);
    return `${formatCurrency(low)} – ${formatCurrency(high)}`;
  };

  const getEventStatus = (ev) => {
    if (odometerMiles >= ev.minMiles && odometerMiles <= ev.maxMiles) {
      return {
        label: 'ACTIVE WINDOW NOW',
        cls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
      };
    }
    if (odometerMiles > ev.maxMiles) {
      return {
        label: 'VERIFY PAST RECEIPT',
        cls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
      };
    }
    return {
      label: 'UPCOMING HORIZON',
      cls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
    };
  };

  return (
    <Card
      id="unified-vehicle-timeline"
      data-testid="unified-vehicle-timeline"
      className="p-5 sm:p-7 space-y-5"
      aria-labelledby="unified-timeline-heading"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border/80 dark:border-zinc-800">
        <div>
          <span className="font-sans text-xs font-semibold text-[#183D22] dark:text-emerald-400 block">
            Unified Ownership &amp; Failure Horizon
          </span>
          <h2
            id="unified-timeline-heading"
            className="font-sans text-lg sm:text-xl font-bold tracking-tight text-ink dark:text-zinc-50 mt-0.5"
          >
            {preset.shortName || preset.name} Complete Mileage Timeline ({distanceUnit})
          </h2>
          <p className="font-sans text-xs text-muted dark:text-zinc-400 mt-1">
            Scheduled services, {preset.engineCode || 'engine-specific'} failure bands, and official MOT/recall checkpoints on one axis.
          </p>
        </div>

        {/* 3-Tier Workshop Labor Rate Switcher */}
        <div
          role="group"
          aria-label="Workshop pricing tier"
          className="inline-flex items-center rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle dark:bg-zinc-900 p-1 self-start"
        >
          {Object.values(TIER_MULTIPLIERS).map((t) => {
            const active = workshopTier === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => setWorkshopTier(t.id)}
                className={`min-h-[36px] px-3 py-1 rounded-lg font-sans text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#183D22] text-white dark:bg-emerald-600'
                    : 'text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Current Odometer Position Bar */}
      <div className="rounded-xl bg-surface-subtle/90 dark:bg-zinc-900/80 p-3.5 space-y-2">
        <div className="flex items-center justify-between text-xs font-sans">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink dark:text-zinc-100">
            <Gauge aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400" />
            <span>Your current odometer:</span>
            <strong className="font-mono tabular-nums">{formatDistance(odometerMiles)}</strong>
          </span>
          <span className="font-mono text-[11px] text-muted dark:text-zinc-400 tabular-nums">
            0 — {formatDistance(maxAxisMiles)}
          </span>
        </div>
        <div className="relative h-2.5 w-full rounded-full bg-border/70 dark:bg-zinc-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-[#183D22] dark:bg-emerald-500 transition-all duration-200"
            style={{ width: `${currentPct}%` }}
          />
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_OPTIONS.map((f) => {
          const active = activeFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={active}
              onClick={() => setActiveFilter(f.id)}
              className={`min-h-[36px] rounded-xl px-3 py-1.5 font-sans text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'border-[#183D22] bg-emerald-50/90 text-[#183D22] dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-border/80 dark:border-zinc-800 bg-surface dark:bg-zinc-900 text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Mobile One-Handed Stacked Cards (< 768px) */}
      <div className="md:hidden space-y-3">
        {visibleEvents.map((ev) => {
          const status = getEventStatus(ev);
          const KindIcon =
            ev.kind === 'failure'
              ? ev.severity === 'critical'
                ? ShieldAlert
                : AlertTriangle
              : ev.kind === 'regulatory'
                ? FileCheck2
                : Wrench;
          return (
            <article
              key={`mob-${ev.id}`}
              className="rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle/60 dark:bg-zinc-900/50 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-mono tabular-nums text-xs font-bold text-ink dark:text-zinc-100">
                  {formatDistance(ev.minMiles)} – {formatDistance(ev.maxMiles)}
                </span>
                <span className={`rounded-md border px-2 py-0.5 text-[10px] font-mono font-bold ${status.cls}`}>
                  {status.label}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <KindIcon aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-[#183D22] dark:text-emerald-400" />
                <h3 className="font-sans text-sm font-bold text-ink dark:text-zinc-50 leading-snug">
                  {ev.title}
                </h3>
              </div>
              <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
                {ev.detail}
              </p>
              <div className="pt-2 border-t border-border/60 dark:border-zinc-800 flex items-center justify-between text-xs">
                <span className="font-sans text-muted dark:text-zinc-400">{ev.sourceBadge}</span>
                <span className="font-mono tabular-nums font-bold text-ink dark:text-zinc-100">
                  {formatScaledRange(ev.indUsdRange)}
                </span>
              </div>
            </article>
          );
        })}
      </div>

      {/* Desktop Keyboard-Scrollable Semantic Table (>= 768px, per responsive-table guide) */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="unified-timeline-heading"
        className="hidden md:block overflow-x-auto rounded-xl border border-border/80 dark:border-zinc-800"
      >
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-surface-subtle dark:bg-zinc-900 border-b border-border/80 dark:border-zinc-800 text-xs font-sans font-semibold text-muted dark:text-zinc-400">
            <tr>
              <th scope="col" className="py-3 px-4 whitespace-nowrap">Mileage Window</th>
              <th scope="col" className="py-3 px-4">Event &amp; Engineering Action</th>
              <th scope="col" className="py-3 px-4 whitespace-nowrap">Horizon Bar</th>
              <th scope="col" className="py-3 px-4 whitespace-nowrap">Your Status</th>
              <th scope="col" className="py-3 px-4 text-right whitespace-nowrap">{tierCfg.label} Cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70 dark:divide-zinc-800 text-xs font-sans">
            {visibleEvents.map((ev) => {
              const status = getEventStatus(ev);
              const startPct = Math.max(0, Math.min(92, Math.round((ev.minMiles / maxAxisMiles) * 100)));
              const widthPct = Math.max(8, Math.min(100 - startPct, Math.round(((ev.maxMiles - ev.minMiles) / maxAxisMiles) * 100)));
              const barColor =
                ev.kind === 'failure'
                  ? 'bg-rose-500/85 dark:bg-rose-500'
                  : ev.kind === 'regulatory'
                    ? 'bg-amber-500/85 dark:bg-amber-500'
                    : 'bg-[#183D22] dark:bg-emerald-500';

              return (
                <tr key={ev.id} className="hover:bg-surface-subtle/50 dark:hover:bg-zinc-900/40 transition-colors">
                  <th scope="row" className="py-3.5 px-4 font-mono tabular-nums font-bold text-ink dark:text-zinc-100 whitespace-nowrap align-top">
                    {formatDistance(ev.minMiles)}
                    <span className="block text-[11px] font-normal text-muted dark:text-zinc-400">
                      to {formatDistance(ev.maxMiles)}
                    </span>
                  </th>
                  <td className="py-3.5 px-4 align-top max-w-md">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-ink dark:text-zinc-50">{ev.title}</span>
                      <span className="rounded bg-surface-subtle dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-muted dark:text-zinc-400">
                        {ev.sourceBadge}
                      </span>
                    </div>
                    <p className="text-muted dark:text-zinc-400 mt-1 leading-relaxed">
                      {ev.detail}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 align-middle w-36">
                    <div className="relative h-2.5 w-32 rounded-full bg-surface-subtle dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={`absolute top-0 bottom-0 rounded-full ${barColor}`}
                        style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-3.5 px-4 align-top whitespace-nowrap">
                    <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-mono font-bold ${status.cls}`}>
                      {status.label}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums font-bold text-ink dark:text-zinc-50 whitespace-nowrap">
                    {formatScaledRange(ev.indUsdRange)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
