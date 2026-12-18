import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
  Cpu,
  Calendar,
  ExternalLink,
  ClipboardCheck,
  Calculator,
  Copy,
  Check,
  Wrench,
  CheckCircle2,
} from 'lucide-react';
import { Card, PageHeader } from '../components/common/OdometerPrimitives';
import { useUnits } from '../context/UnitContext';
import { buildPublicSellerDossierPayload } from '../data/garageCalendarAndDossierEngine';

export default function PublicSellerDossierPage({
  dossierSlug,
  onNavigateToTco,
  onNavigateToChecklist,
}) {
  const { region, formatDistance } = useUnits();
  const [remoteDossier, setRemoteDossier] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const localFallbackDossier = useMemo(
    () =>
      buildPublicSellerDossierPayload({
        slug: dossierSlug || 'vw-golf-20-tdi',
        regionOverride: region || null,
      }),
    [dossierSlug, region]
  );

  useEffect(() => {
    if (!dossierSlug || typeof fetch !== 'function') return undefined;
    let cancelled = false;
    setRemoteDossier(null);

    fetch(`/api/dossier/${encodeURIComponent(dossierSlug)}?reg=${encodeURIComponent(region || '')}`, {
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json?.ok) {
          setRemoteDossier(json);
        }
      })
      .catch(() => {
        // Offline / static snapshot fallback already resolved synchronously
      });

    return () => {
      cancelled = true;
    };
  }, [dossierSlug, region]);

  const dossier = remoteDossier || localFallbackDossier;

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard?.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  if (!dossier) {
    return (
      <div className="max-w-3xl mx-auto py-12 text-center space-y-3">
        <PageHeader
          as="h1"
          title="Seller Service Dossier Not Found"
          subtitle="Check the shared dossier link or inspect any model directly in our 5-Year TCO & Pre-Purchase Checklist tools."
        />
      </div>
    );
  }

  const tierColors =
    dossier.verdict.riskTier === 'GREEN'
      ? {
          scoreBg: 'bg-[#183D22] dark:bg-emerald-700 text-white',
          pill: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
          Icon: ShieldCheck,
        }
      : dossier.verdict.riskTier === 'AMBER'
        ? {
            scoreBg: 'bg-amber-600 dark:bg-amber-700 text-white',
            pill: 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
            Icon: AlertTriangle,
          }
        : {
            scoreBg: 'bg-rose-700 dark:bg-rose-800 text-white',
            pill: 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
            Icon: ShieldAlert,
          };

  const VerdictIcon = tierColors.Icon;

  return (
    <div
      data-testid="public-seller-dossier-page"
      className="max-w-4xl mx-auto space-y-6 pb-16 text-ink dark:text-zinc-100"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <PageHeader
          as="h1"
          title={`${dossier.preset.name} — Verified Seller Service Dossier`}
          subtitle="Transparent owner maintenance ledger, weighted 0–100 engine health assessment, and independent buyer verification."
          className="!mb-0"
        />

        <button
          type="button"
          onClick={handleCopyShareLink}
          className="min-h-[42px] shrink-0 rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3.5 py-2 font-sans text-xs font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5 hover:border-[#183D22] cursor-pointer"
        >
          {copiedUrl ? (
            <>
              <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600" />
              <span>Listing Link Copied!</span>
            </>
          ) : (
            <>
              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Copy Listing Link</span>
            </>
          )}
        </button>
      </div>

      {/* Weighted Engine Verdict & Vehicle Snapshot Card */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div
              className={`${tierColors.scoreBg} rounded-2xl px-3.5 py-3 shrink-0 flex flex-col items-center justify-center min-w-[78px]`}
            >
              <span className="font-mono text-2xl sm:text-3xl font-extrabold tabular-nums leading-none">
                {dossier.verdict.weightedScore}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-wider opacity-90 mt-1">
                / 100 pts
              </span>
            </div>

            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-sans font-semibold ${tierColors.pill}`}
                >
                  <VerdictIcon aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  <span>{dossier.verdict.tierLabel}</span>
                </span>
                {dossier.preset.engineCode && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-border/80 dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 px-2.5 py-0.5 font-mono text-xs font-semibold">
                    <Cpu aria-hidden="true" className="w-3 h-3 text-muted" />
                    <span>{dossier.preset.engineCode}</span>
                  </span>
                )}
                {dossier.vinOrRegMasked && (
                  <span className="rounded-lg border border-border/80 dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 px-2.5 py-0.5 font-mono text-xs font-semibold">
                    ID: {dossier.vinOrRegMasked}
                  </span>
                )}
              </div>

              <h2 className="font-sans text-base sm:text-lg font-bold text-ink dark:text-zinc-50">
                Recorded Odometer: {dossier.odometerFormatted}
              </h2>
              <p className="font-sans text-xs sm:text-sm text-body dark:text-zinc-300 leading-relaxed">
                {dossier.verdict.twoSentenceVerdict}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-1 gap-2.5 shrink-0 rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/70 border border-border/70 dark:border-zinc-800 p-3.5 text-xs font-sans">
            <div>
              <span className="block text-[11px] text-muted dark:text-zinc-400">
                12-Mo Wear Reserve
              </span>
              <span className="font-mono text-sm font-bold tabular-nums text-ink dark:text-zinc-50">
                {dossier.verdict.reserve12MoFormatted}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-muted dark:text-zinc-400">
                Logged Receipts
              </span>
              <span className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {dossier.serviceLogs.length} entries ({dossier.verifiedReceiptsCount} verified)
              </span>
            </div>
            {dossier.inspectionDueDate && (
              <div>
                <span className="block text-[11px] text-muted dark:text-zinc-400">
                  MOT / Inspection Valid To
                </span>
                <span className="font-mono text-xs font-bold tabular-nums text-ink dark:text-zinc-100 inline-flex items-center gap-1">
                  <Calendar aria-hidden="true" className="w-3 h-3" />
                  <span>{dossier.inspectionDueDate}</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Owner Recorded Service & Receipt Ledger */}
      <Card
        aria-labelledby="seller-service-ledger-heading"
        className="p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-border/80 dark:border-zinc-800">
          <div>
            <h2
              id="seller-service-ledger-heading"
              className="font-sans text-base sm:text-lg font-bold text-ink dark:text-zinc-50"
            >
              Owner Maintenance &amp; Repair Ledger
            </h2>
            <p className="font-sans text-xs text-muted dark:text-zinc-400">
              {dossier.sinkingFund.nextMilestoneTitle
                ? `Next upcoming milestone: ${dossier.sinkingFund.nextMilestoneTitle} in ${dossier.sinkingFund.milesRemainingFormatted}`
                : 'Preventative maintenance schedule up to date for current mileage.'}
            </p>
          </div>
          <span className="font-mono text-xs text-muted dark:text-zinc-400">
            Sinking fund: {dossier.sinkingFund.monthlyReserveFormatted}/mo
          </span>
        </div>

        {dossier.serviceLogs.length === 0 ? (
          <p className="rounded-xl bg-surface-subtle dark:bg-zinc-900/60 p-4 text-xs sm:text-sm font-sans text-muted dark:text-zinc-400">
            No individual workshop invoices have been attached to this share link yet. Ask the seller for paper/PDF receipts covering {dossier.verdict.primaryWatchpoint}.
          </p>
        ) : (
          <>
            {/* Mobile stacked cards */}
            <div className="space-y-2.5 md:hidden">
              {dossier.serviceLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle/60 dark:bg-zinc-900/50 p-3.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-sans text-xs font-bold text-ink dark:text-zinc-100">
                      {log.title}
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums text-[#183D22] dark:text-emerald-400">
                      {log.currencySymbol}
                      {Number(log.amountLocal || 0).toLocaleString('en-US')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-muted dark:text-zinc-400">
                    <span>
                      {log.date || 'Logged'} · {formatDistance(log.odometerMiles)}
                    </span>
                    {log.receiptVerified && (
                      <span className="text-emerald-700 dark:text-emerald-400 font-sans font-semibold">
                        Verified Receipt
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop keyboard-scrollable table */}
            <div
              role="region"
              aria-labelledby="seller-service-ledger-heading"
              tabIndex={0}
              className="hidden md:block overflow-x-auto rounded-xl border border-border/80 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#183D22]"
            >
              <table className="w-full text-left border-collapse font-sans text-xs">
                <thead>
                  <tr className="border-b border-border/80 dark:border-zinc-800 bg-surface-subtle/90 dark:bg-zinc-900/80 text-muted dark:text-zinc-400">
                    <th scope="col" className="py-3 px-4 font-semibold">Date</th>
                    <th scope="col" className="py-3 px-3 font-semibold">Odometer</th>
                    <th scope="col" className="py-3 px-3 font-semibold">Completed Work</th>
                    <th scope="col" className="py-3 px-3 font-semibold">Proof</th>
                    <th scope="col" className="py-3 px-4 font-semibold text-right">Invoice Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70 dark:divide-zinc-800">
                  {dossier.serviceLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 px-4 font-mono tabular-nums text-muted dark:text-zinc-400">
                        {log.date || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-body dark:text-zinc-300">
                        {formatDistance(log.odometerMiles)}
                      </td>
                      <td className="py-3 px-3 font-semibold text-ink dark:text-zinc-100">
                        <span className="inline-flex items-center gap-1.5">
                          <Wrench aria-hidden="true" className="w-3.5 h-3.5 text-muted" />
                          <span>{log.title}</span>
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {log.receiptVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 px-2 py-0.5 text-[11px] font-semibold">
                            <CheckCircle2 aria-hidden="true" className="w-3 h-3" />
                            <span>Receipt Logged</span>
                          </span>
                        ) : (
                          <span className="text-muted dark:text-zinc-400">Owner Entry</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-ink dark:text-zinc-50">
                        {log.currencySymbol}
                        {Number(log.amountLocal || 0).toLocaleString('en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Buyer Due-Diligence & Exclusive carVertical Provenance Verification Card */}
      <section
        data-testid="seller-dossier-carvertical-card"
        aria-labelledby="buyer-verification-heading"
        className="rounded-2xl border-2 border-[#183D22]/40 dark:border-emerald-600/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#183D22] dark:bg-emerald-700 text-white px-2.5 py-0.5 font-sans text-[11px] font-bold">
              Independent Buyer Due Diligence · 20% Reader Discount
            </span>
            <h2
              id="buyer-verification-heading"
              className="font-sans text-base sm:text-lg font-bold text-ink dark:text-zinc-50"
            >
              Viewing this {dossier.preset.shortName} from a classifieds listing?
            </h2>
            <p className="font-sans text-xs sm:text-sm text-body dark:text-zinc-300 leading-relaxed">
              Owner service logs document maintenance care, while an independent cross-border VIN check verifies hidden insurance write-offs, salvage auction photos, and pre-import odometer rollbacks.
            </p>
          </div>

          <a
            href={dossier.buyerActions.carVerticalUrl}
            target="_blank"
            rel="sponsored noopener noreferrer"
            data-testid="seller-dossier-carvertical-cta"
            className="min-h-[46px] shrink-0 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-5 py-2.5 font-sans text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span>Verify VIN on carVertical (-20%)</span>
            <ExternalLink aria-hidden="true" className="w-4 h-4" />
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-emerald-200/80 dark:border-emerald-800/50">
          <a
            href={dossier.buyerActions.ppiChecklistPath}
            onClick={
              onNavigateToChecklist
                ? (e) => {
                    e.preventDefault();
                    onNavigateToChecklist(dossier.preset.id);
                  }
                : undefined
            }
            className="min-h-[40px] rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3.5 py-2 font-sans text-xs font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5 hover:border-[#183D22]"
          >
            <ClipboardCheck aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400" />
            <span>Open On-Site PPI Haggle Checklist</span>
          </a>

          <a
            href={dossier.buyerActions.tcoDossierPath}
            onClick={
              onNavigateToTco
                ? (e) => {
                    e.preventDefault();
                    onNavigateToTco(dossier.preset.id);
                  }
                : undefined
            }
            className="min-h-[40px] rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3.5 py-2 font-sans text-xs font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5 hover:border-[#183D22]"
          >
            <Calculator aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400" />
            <span>Run 5-Year True Cost Forecast</span>
          </a>
        </div>
      </section>
    </div>
  );
}
