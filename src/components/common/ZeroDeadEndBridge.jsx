import React, { useMemo } from 'react';
import {
  ArrowRight,
  GitCompare,
  ClipboardCheck,
  FileSpreadsheet,
  Compass,
  Calculator,
  Car,
  Printer,
  Wrench,
} from 'lucide-react';
import { useUnits } from '../../context/UnitContext';
import { PROGRAMMATIC_COMPARE_PAIRS } from '../../data/seoMatrixData';
import { getPresetById } from '../../data/vehiclePresets';
import {
  buildRegionalPath,
  isPresetAvailableInRegion,
} from '../../data/regionalMarkets';

function resolveClosestPrerenderedCompareMatchup(preset) {
  if (!preset?.id || preset.id === '__unselected__') return null;
  const hit = PROGRAMMATIC_COMPARE_PAIRS.find(
    (p) => p.idA === preset.id || p.idB === preset.id
  );
  if (!hit) return null;
  const rivalId = hit.idA === preset.id ? hit.idB : hit.idA;
  const rivalPreset = getPresetById(rivalId);
  return {
    slug: hit.slug,
    path: hit.path,
    rivalId,
    rivalName: rivalPreset?.shortName || rivalPreset?.name || 'Segment Rival',
  };
}

export default function ZeroDeadEndBridge({
  context = 'tco',
  preset = null,
  activeCode = null,
  onNavigateToCompare,
  onNavigateToChecklist,
  onNavigateToTco,
  onNavigateToQuoteChecker,
  onNavigateToCarFinder,
  onNavigateToServiceLog,
  onOpenPrintSummary,
  onSaveToGarage,
  isSavedInGarage = false,
}) {
  const { region } = useUnits();

  const hasPreset = Boolean(preset?.id && preset.id !== '__unselected__');
  const effectiveVehicleRegion = useMemo(() => {
    if (!hasPreset) return region || 'US';
    return isPresetAvailableInRegion(preset, region)
      ? region
      : preset.primaryRegion || 'US';
  }, [hasPreset, preset, region]);

  const compareMatch = useMemo(
    () => (hasPreset ? resolveClosestPrerenderedCompareMatchup(preset) : null),
    [hasPreset, preset]
  );

  const cards = useMemo(() => {
    const shortName = hasPreset ? preset.shortName || preset.name : 'your vehicle';

    if (context === 'tco') {
      const compareHref = compareMatch
        ? compareMatch.path
        : buildRegionalPath('/compare', region);
      const checklistHref = hasPreset
        ? buildRegionalPath(`/checklist/${preset.id}`, effectiveVehicleRegion)
        : buildRegionalPath('/checklist', region);
      const quoteHref = buildRegionalPath('/quote-checker', region);

      return [
        {
          id: 'bridge-tco-compare',
          Icon: GitCompare,
          eyebrow: 'Benchmark Alternative',
          title: compareMatch
            ? `Compare vs. ${compareMatch.rivalName}`
            : 'Compare Side-by-Side vs. Rivals',
          description:
            'Pit 5-year depreciation, fuel/charging spend, and engine wear risk directly against its closest segment rival.',
          href: compareHref,
          onClick: onNavigateToCompare
            ? (e) => {
                e.preventDefault();
                if (hasPreset && compareMatch) {
                  onNavigateToCompare(preset.id, compareMatch.rivalId);
                } else {
                  onNavigateToCompare();
                }
              }
            : undefined,
          ctaLabel: 'Run Head-to-Head',
        },
        {
          id: 'bridge-tco-checklist',
          Icon: ClipboardCheck,
          eyebrow: 'Going to Inspect One?',
          title: `Open ${shortName} On-Site PPI Checklist`,
          description:
            'Engine-specific cold-start, OBD-II PID, and test-drive checks with a live price-deduction haggle counter.',
          href: checklistHref,
          onClick: onNavigateToChecklist
            ? (e) => {
                e.preventDefault();
                onNavigateToChecklist(hasPreset ? preset.id : undefined);
              }
            : undefined,
          ctaLabel: 'Start Field Checklist',
        },
        {
          id: 'bridge-tco-finder',
          Icon: Compass,
          eyebrow: 'Exploring Other Options?',
          title: '5-Step Visual Car Finder Quiz',
          description:
            'Match your budget, annual mileage, and city-driving ratio against weighted engine reliability scores.',
          href: buildRegionalPath('/car-finder', region),
          onClick: onNavigateToCarFinder
            ? (e) => {
                e.preventDefault();
                onNavigateToCarFinder();
              }
            : onNavigateToQuoteChecker
              ? undefined
              : undefined,
          ctaLabel: quoteHref ? 'Find Best Match' : 'Start Quiz',
        },
      ];
    }

    if (context === 'obd') {
      const quoteHref = buildRegionalPath('/quote-checker', region);
      const tcoHref = hasPreset
        ? buildRegionalPath(`/tco/${preset.id}`, effectiveVehicleRegion)
        : buildRegionalPath('/tco', region);
      const checklistHref = hasPreset
        ? buildRegionalPath(`/checklist/${preset.id}`, effectiveVehicleRegion)
        : buildRegionalPath('/checklist', region);

      return [
        {
          id: 'bridge-obd-quote',
          Icon: FileSpreadsheet,
          eyebrow: 'Have a Mechanic Estimate?',
          title: `Audit Your ${activeCode ? `${activeCode} ` : ''}Workshop Quote`,
          description:
            'Benchmark parts and labor lines against regional P10–P90 independent specialist and dealership rates.',
          href: quoteHref,
          onClick: onNavigateToQuoteChecker
            ? (e) => {
                e.preventDefault();
                onNavigateToQuoteChecker();
              }
            : undefined,
          ctaLabel: 'Verify Quote Fairness',
        },
        {
          id: 'bridge-obd-tco',
          Icon: Calculator,
          eyebrow: 'Keep or Replace?',
          title: `Check ${shortName} 5-Year Cost Horizon`,
          description:
            'See upcoming mileage failure windows, 12-month wear reserves, and total cost per mile/km before approving major repairs.',
          href: tcoHref,
          onClick: onNavigateToTco
            ? (e) => {
                e.preventDefault();
                onNavigateToTco(hasPreset ? preset.id : undefined);
              }
            : undefined,
          ctaLabel: 'Open Vehicle Dossier',
        },
        {
          id: 'bridge-obd-checklist',
          Icon: Wrench,
          eyebrow: 'Pre-Purchase Scan?',
          title: 'Log Fault Into Live Negotiation Offer',
          description:
            'Flag active fault codes inside the field PPI checklist to compute a justified price deduction on the spot.',
          href: checklistHref,
          onClick: onNavigateToChecklist
            ? (e) => {
                e.preventDefault();
                onNavigateToChecklist(hasPreset ? preset.id : undefined);
              }
            : undefined,
          ctaLabel: 'Calculate Price Deduction',
        },
      ];
    }

    if (context === 'checklist') {
      const tcoHref = hasPreset
        ? buildRegionalPath(`/tco/${preset.id}`, effectiveVehicleRegion)
        : buildRegionalPath('/tco', region);
      const serviceLogHref = buildRegionalPath('/service-log', region);

      return [
        {
          id: 'bridge-ppi-print',
          Icon: Printer,
          eyebrow: 'Ready to Negotiate?',
          title: 'Print or Export Negotiation Battlecard',
          description:
            'Generate a clean 1-page buyer inspection summary with every flagged repair deduction and your opening offer.',
          isButton: typeof onOpenPrintSummary === 'function',
          href: tcoHref,
          onClick: onOpenPrintSummary,
          ctaLabel: 'Export Battlecard PDF',
        },
        {
          id: 'bridge-ppi-garage',
          Icon: Car,
          eyebrow: 'Buying This Vehicle?',
          title: isSavedInGarage
            ? 'Saved in Your Digital Garage'
            : '1-Click Save to Digital Garage',
          description:
            'Track upcoming mileage maintenance intervals, sinking-fund reserves, and service history locally with zero sign-up.',
          isButton: typeof onSaveToGarage === 'function',
          href: serviceLogHref,
          onClick: onSaveToGarage
            ? onSaveToGarage
            : onNavigateToServiceLog
              ? (e) => {
                  e.preventDefault();
                  onNavigateToServiceLog();
                }
              : undefined,
          ctaLabel: isSavedInGarage ? 'Saved in Garage' : 'Save Vehicle to Garage',
        },
        {
          id: 'bridge-ppi-tco',
          Icon: Calculator,
          eyebrow: 'Ownership Forecast',
          title: `Review ${shortName} 5-Year TCO & Verdict`,
          description:
            'Verify 5-year depreciation, insurance, fuel/charging costs, and unified 0–160k mi failure windows before signing.',
          href: tcoHref,
          onClick: onNavigateToTco
            ? (e) => {
                e.preventDefault();
                onNavigateToTco(hasPreset ? preset.id : undefined);
              }
            : undefined,
          ctaLabel: 'Open Full Dossier',
        },
      ];
    }

    // Default: 'guides' editorial zero dead-end bridge
    return [
      {
        id: 'bridge-guides-finder',
        Icon: Compass,
        eyebrow: 'Not Sure Which Model Fits?',
        title: 'Take the 5-Step Visual Car Finder Quiz',
        description:
          'Answer 5 quick questions on budget, commute, and urban trip share to get 3 reliability-weighted matches.',
        href: buildRegionalPath('/car-finder', region),
        onClick: onNavigateToCarFinder
          ? (e) => {
              e.preventDefault();
              onNavigateToCarFinder();
            }
          : undefined,
        ctaLabel: 'Start 5-Step Car Finder',
      },
      {
        id: 'bridge-guides-tco',
        Icon: Calculator,
        eyebrow: 'Already Shortlisted a Car?',
        title: 'Run 5-Year True Cost & Engine Verdict',
        description:
          'Inspect real depreciation curves, weighted engine-code scores, and UK MOT / US NHTSA / EU Safety Gate data.',
        href: buildRegionalPath('/tco', region),
        onClick: onNavigateToTco
          ? (e) => {
              e.preventDefault();
              onNavigateToTco();
            }
          : undefined,
        ctaLabel: 'Calculate Real Ownership Cost',
      },
      {
        id: 'bridge-guides-ppi',
        Icon: ClipboardCheck,
        eyebrow: 'Heading to a Viewing?',
        title: 'Interactive On-Site PPI & Haggle Tool',
        description:
          'Works offline on dealership lots with live UK Registration MOT / US 17-char VIN lookup and instant defect deductions.',
        href: buildRegionalPath('/checklist', region),
        onClick: onNavigateToChecklist
          ? (e) => {
              e.preventDefault();
              onNavigateToChecklist();
            }
          : undefined,
        ctaLabel: 'Open Field Checklist',
      },
    ];
  }, [
    context,
    hasPreset,
    preset,
    activeCode,
    compareMatch,
    region,
    effectiveVehicleRegion,
    onNavigateToCompare,
    onNavigateToChecklist,
    onNavigateToTco,
    onNavigateToQuoteChecker,
    onNavigateToCarFinder,
    onNavigateToServiceLog,
    onOpenPrintSummary,
    onSaveToGarage,
    isSavedInGarage,
  ]);

  return (
    <section
      data-testid={`zero-dead-end-bridge-${context}`}
      aria-label="Recommended next steps"
      className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-5 sm:p-6 shadow-card space-y-4 print:hidden"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-sans text-base sm:text-lg font-bold tracking-tight text-ink dark:text-zinc-50">
          Next Engineering &amp; Buying Steps
        </h2>
        <span className="font-sans text-xs text-muted dark:text-zinc-400">
          Connected vehicle telemetry · Zero sign-up required
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {cards.map((card) => {
          const IconComp = card.Icon;
          const inner = (
            <>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-[#183D22] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                    <IconComp aria-hidden="true" className="w-4 h-4" />
                  </span>
                  <span className="font-sans text-[11px] font-semibold text-muted dark:text-zinc-400">
                    {card.eyebrow}
                  </span>
                </div>
                <h3 className="font-sans text-sm font-bold text-ink dark:text-zinc-100 group-hover:text-[#183D22] dark:group-hover:text-emerald-400 transition-colors">
                  {card.title}
                </h3>
                <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
                  {card.description}
                </p>
              </div>
              <span className="pt-2 inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-[#183D22] dark:text-emerald-400">
                <span>{card.ctaLabel}</span>
                <ArrowRight
                  aria-hidden="true"
                  className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </>
          );

          if (card.isButton) {
            return (
              <button
                key={card.id}
                type="button"
                data-testid={card.id}
                onClick={card.onClick}
                className="group text-left rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle/60 dark:bg-zinc-900/50 hover:border-[#183D22]/60 dark:hover:border-emerald-500/60 p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
              >
                {inner}
              </button>
            );
          }

          return (
            <a
              key={card.id}
              href={card.href}
              data-testid={card.id}
              onClick={card.onClick}
              className="group text-left rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle/60 dark:bg-zinc-900/50 hover:border-[#183D22]/60 dark:hover:border-emerald-500/60 p-4 flex flex-col justify-between gap-3 transition-colors"
            >
              {inner}
            </a>
          );
        })}
      </div>
    </section>
  );
}
