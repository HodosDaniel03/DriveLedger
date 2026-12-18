import React from 'react';
import {
  Sparkles,
  Scale,
  DollarSign,
  FileSearch,
  ArrowRight,
} from 'lucide-react';

export default function GuidedJourneyBar({
  onNavigateToDealAnalyzer,
  onNavigateToChecklist,
  onNavigateToQuoteChecker,
  onNavigateToObd,
  onNavigateToBudgetMatcher,
  onNavigateToVinLookup,
  onNavigateToCompare,
}) {
  const journeys = [
    {
      id: 'buying',
      title: 'Buying a Used Car',
      subtitle:
        'Score any used car listing against market value and verify defects before paying.',
      icon: Sparkles,
      primaryLabel: 'Listing Deal Score',
      onPrimary: () => onNavigateToDealAnalyzer?.(),
      secondaryLabel: 'PPI Checklist',
      onSecondary: () => onNavigateToChecklist?.(),
    },
    {
      id: 'repair',
      title: 'Checking a Repair Quote or Fault',
      subtitle:
        'Benchmark mechanic labor and parts markups or diagnose active dashboard fault codes fast.',
      icon: Scale,
      primaryLabel: 'Workshop Quote Checker',
      onPrimary: () => onNavigateToQuoteChecker?.(),
      secondaryLabel: 'OBD-II Lookup',
      onSecondary: () => onNavigateToObd?.(),
    },
    {
      id: 'budget',
      title: 'Matching Cars to Monthly Budget',
      subtitle:
        'Discover reliable models that fit your monthly ownership budget and daily commute profile.',
      icon: DollarSign,
      primaryLabel: 'Budget & Commute Matcher',
      onPrimary: () => onNavigateToBudgetMatcher?.(),
    },
    {
      id: 'vin-compare',
      title: 'Decoding a VIN or Comparing Cars',
      subtitle:
        'Decode 17-character VIN specs and open recalls or compare finalists side by side.',
      icon: FileSearch,
      primaryLabel: 'Free VIN Lookup',
      onPrimary: () => onNavigateToVinLookup?.(),
      secondaryLabel: 'Compare Cars',
      onSecondary: () => onNavigateToCompare?.(),
    },
  ];

  return (
    <section
      data-testid="guided-journey-bar"
      aria-labelledby="guided-journey-heading"
      className="space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2
            id="guided-journey-heading"
            className="text-h2 font-sans font-bold tracking-tight text-ink dark:text-zinc-50"
          >
            What are you doing today?
          </h2>
          <p className="text-xs sm:text-sm font-sans text-muted dark:text-zinc-400 mt-1">
            Jump straight to the decision tool built for your situation.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {journeys.map((card) => {
          const IconComp = card.icon;
          return (
            <article
              key={card.id}
              className="rounded-2xl bg-[#FFFFFF] dark:bg-[#121215] border border-[#E6E6E1] dark:border-zinc-800 shadow-card p-5 flex flex-col justify-between gap-4 hover:border-border-strong dark:hover:border-zinc-700 transition-colors"
            >
              <div>
                <div className="w-9 h-9 rounded-xl bg-surface-subtle dark:bg-zinc-900 flex items-center justify-center text-[#183D22] dark:text-emerald-400 mb-3.5">
                  <IconComp aria-hidden="true" className="w-4 h-4" />
                </div>
                <h3 className="text-sm sm:text-base font-sans font-semibold text-ink dark:text-zinc-50 leading-snug">
                  {card.title}
                </h3>
                <p className="text-xs font-sans text-body dark:text-zinc-400 leading-relaxed mt-1.5">
                  {card.subtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={card.onPrimary}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white font-sans text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="truncate">{card.primaryLabel}</span>
                  <ArrowRight aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                </button>
                {card.secondaryLabel && (
                  <button
                    type="button"
                    onClick={card.onSecondary}
                    className="min-h-[40px] inline-flex items-center justify-center px-3 py-2 rounded-xl border border-[#E6E6E1] dark:border-zinc-800 bg-surface-subtle hover:bg-canvas dark:bg-zinc-900 dark:hover:bg-zinc-800 text-ink dark:text-zinc-200 font-sans text-xs font-medium transition-colors shrink-0 cursor-pointer"
                  >
                    {card.secondaryLabel}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
