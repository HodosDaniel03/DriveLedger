import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileText,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Car,
  Wrench,
  ShieldCheck,
} from 'lucide-react';
import { Card } from './OdometerPrimitives';
import { useUnits } from '../../context/UnitContext';
import { useGarage } from '../../context/GarageContext';
import {
  COMMUNITY_UNLOCK_STORAGE_KEY,
  COMMUNITY_LOCAL_SUBMISSIONS_KEY,
  INVOICE_REPAIR_ASSEMBLIES,
  evaluateInvoiceOutlierStatus,
  buildHybridCommunityLedgerResponse,
} from '../../data/communityInvoiceSeed';

function readInitialUnlockFlag(hasGarageSavedVehicle) {
  if (hasGarageSavedVehicle) return true;
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(COMMUNITY_UNLOCK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function readLocalCommunitySubmissions() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(COMMUNITY_LOCAL_SUBMISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalCommunitySubmission(row) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const existing = readLocalCommunitySubmissions();
    const updated = [row, ...existing].slice(0, 60);
    window.localStorage.setItem(COMMUNITY_LOCAL_SUBMISSIONS_KEY, JSON.stringify(updated));
    window.localStorage.setItem(COMMUNITY_UNLOCK_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota restrictions in private browsing
  }
}

const TIER_LABELS = {
  independent: 'Independent Shop',
  dealer: 'Main Dealership',
  diy: 'DIY Parts Only',
};

export default function CommunityInvoicesPanel({
  preset,
  onSaveToGarage,
  isSavedInGarage = false,
}) {
  const {
    region,
    currencySymbol,
    distanceUnit,
    convertRegionToUsd,
    convertRegionToMiles,
  } = useUnits();
  const garage = useGarage();

  const hasGarageVehicle =
    Boolean(isSavedInGarage) ||
    (Array.isArray(garage?.savedVehicles) && garage.savedVehicles.length > 0);

  const [isUnlocked, setIsUnlocked] = useState(() => readInitialUnlockFlag(hasGarageVehicle));
  const [localRows, setLocalRows] = useState(() => readLocalCommunitySubmissions());
  const [remoteRows, setRemoteRows] = useState([]);
  const [activeAssemblyFilter, setActiveAssemblyFilter] = useState('all');
  const [showSubmitForm, setShowSubmitForm] = useState(false);

  // Submission form state
  const [assemblyId, setAssemblyId] = useState(INVOICE_REPAIR_ASSEMBLIES[0].id);
  const [workshopTier, setWorkshopTier] = useState('independent');
  const [amountInput, setAmountInput] = useState('');
  const [odometerInput, setOdometerInput] = useState('');
  const [hasReceipt, setHasReceipt] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [submitFeedback, setSubmitFeedback] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (hasGarageVehicle && !isUnlocked) {
      setIsUnlocked(true);
    }
  }, [hasGarageVehicle, isUnlocked]);

  useEffect(() => {
    setActiveAssemblyFilter('all');
    setSubmitFeedback(null);
  }, [preset?.id]);

  // Hydrate live rows from Cloudflare D1 Worker when online
  useEffect(() => {
    if (!preset?.id || preset.id === '__unselected__' || typeof fetch !== 'function') {
      return undefined;
    }
    let cancelled = false;
    const params = new URLSearchParams({
      presetId: preset.id,
      region: region || 'US',
      unlocked: isUnlocked ? '1' : '0',
    });

    fetch(`/api/invoices?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok || !Array.isArray(data.invoices)) return;
        const dbOnly = data.invoices.filter((row) => row.isCommunitySubmission);
        if (dbOnly.length > 0) {
          setRemoteRows(dbOnly);
        }
      })
      .catch(() => {
        // Offline / static preview fallback handled seamlessly by buildHybridCommunityLedgerResponse
      });

    return () => {
      cancelled = true;
    };
  }, [preset?.id, region, isUnlocked]);

  const mergedRowsForPreset = useMemo(() => {
    if (!preset?.id) return [];
    const localForPreset = localRows.filter(
      (r) => r.presetId === preset.id && !r.isOutlierQuarantined
    );
    const seenIds = new Set(localForPreset.map((r) => r.id));
    const remoteForPreset = remoteRows.filter(
      (r) => (r.presetId === preset.id || !r.presetId) && !seenIds.has(r.id)
    );
    return [...localForPreset, ...remoteForPreset];
  }, [preset?.id, localRows, remoteRows]);

  const ledger = useMemo(() => {
    if (!preset || preset.id === '__unselected__') return null;
    return buildHybridCommunityLedgerResponse({
      preset,
      regionId: region || 'US',
      dbRows: mergedRowsForPreset,
      unlocked: isUnlocked,
    });
  }, [preset, region, mergedRowsForPreset, isUnlocked]);

  const visibleInvoices = useMemo(() => {
    if (!ledger) return [];
    if (activeAssemblyFilter === 'all') return ledger.invoices;
    return ledger.invoices.filter((inv) => inv.assemblyId === activeAssemblyFilter);
  }, [ledger, activeAssemblyFilter]);

  const formatLocalMoney = useCallback(
    (val) => `${ledger?.currencySymbol || currencySymbol}${Math.round(Number(val) || 0).toLocaleString('en-US')}`,
    [ledger?.currencySymbol, currencySymbol]
  );

  const formatRowOdometer = useCallback(
    (odometerKm) => {
      const km = Math.round(Number(odometerKm) || 100000);
      if (distanceUnit === 'km') {
        return `${km.toLocaleString('en-US')} km`;
      }
      const miles = Math.round(km * 0.621371);
      return `${miles.toLocaleString('en-US')} mi`;
    },
    [distanceUnit]
  );

  const handleUnlockViaGarage = () => {
    if (typeof onSaveToGarage === 'function') {
      onSaveToGarage();
    } else if (garage?.saveVehicleToGarage && preset?.id) {
      garage.saveVehicleToGarage({
        presetId: preset.id,
        name: preset.name,
        odometerMiles: preset.defaultOdometerMiles || 60000,
        purchasePriceUsd: preset.purchasePriceUsd || 22000,
        scheduleMode: 'preventative',
      });
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(COMMUNITY_UNLOCK_STORAGE_KEY, '1');
      }
    } catch {
      // Safe guard
    }
    setIsUnlocked(true);
  };

  const handleSubmitInvoice = async (e) => {
    e.preventDefault();
    if (!preset || honeypot.trim() !== '') return;

    const rawAmount = Number(amountInput);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      setSubmitFeedback({
        tone: 'error',
        message: 'Enter the total workshop invoice or parts amount.',
      });
      return;
    }

    const rawOdo = Number(odometerInput) || (distanceUnit === 'km' ? 110000 : 68000);
    const amountUsdNorm = Math.max(1, Math.round(convertRegionToUsd(rawAmount)));
    const odoMiles = Math.max(500, Math.round(convertRegionToMiles(rawOdo)));
    const odometerKm = Math.round(odoMiles * 1.60934);

    const outlierCheck = evaluateInvoiceOutlierStatus({
      assemblyId,
      amountUsdNorm,
      wearFactor: preset.maintenanceWearFactor || 1.0,
    });

    const localEntry = {
      id: `local-inv-${Date.now()}`,
      presetId: preset.id,
      engineCode: preset.engineCode || '',
      region: region || 'US',
      assemblyId,
      workshopTier,
      amountLocal: Math.round(rawAmount),
      amountUsdNorm,
      odometerKm,
      repairYear: new Date().getUTCFullYear(),
      isVerifiedReceipt: Boolean(hasReceipt),
      isOutlierQuarantined: outlierCheck.isOutlierQuarantined,
    };

    setIsSubmitting(true);
    persistLocalCommunitySubmission(localEntry);
    setLocalRows((prev) => [localEntry, ...prev]);
    setIsUnlocked(true);

    if (typeof fetch === 'function') {
      try {
        await fetch('/api/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            presetId: preset.id,
            region: region || 'US',
            assemblyId,
            workshopTier,
            amountLocal: Math.round(rawAmount),
            odometerKm,
            repairYear: localEntry.repairYear,
            isVerifiedReceipt: Boolean(hasReceipt),
            website_honeypot: honeypot,
          }),
        });
      } catch {
        // Offline persistence already completed in localStorage
      }
    }

    setIsSubmitting(false);
    setAmountInput('');
    setOdometerInput('');
    setShowSubmitForm(false);

    if (outlierCheck.isOutlierQuarantined) {
      setSubmitFeedback({
        tone: 'warning',
        message: `Full invoice ledger unlocked. Note: Your entry fell outside plausible P5-P95 workshop bounds (${outlierCheck.reason}) and was isolated by automated outlier quarantine so public medians stay clean.`,
      });
    } else {
      setSubmitFeedback({
        tone: 'success',
        message: 'Thank you — your repair invoice is logged and the full community ledger is now unlocked.',
      });
    }
  };

  if (!preset || preset.id === '__unselected__' || !ledger) return null;

  return (
    <Card
      id="community-repair-invoices"
      data-testid="community-invoices-panel"
      aria-labelledby="community-invoices-heading"
      className="p-5 sm:p-7 space-y-5"
    >
      {/* Header & Unlock Status Pill */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-border/80 dark:border-zinc-800">
        <div>
          <span className="font-sans text-xs font-semibold text-[#183D22] dark:text-emerald-400 block">
            Crowdsourced Workshop Price Benchmarks
          </span>
          <h2
            id="community-invoices-heading"
            className="font-sans text-lg sm:text-xl font-bold tracking-tight text-ink dark:text-zinc-50 mt-0.5"
          >
            {preset.shortName || preset.name} Real Owner Repair Invoices
          </h2>
          <p className="font-sans text-xs text-muted dark:text-zinc-400 mt-1">
            Aggregated P10–P90 workshop bands and sample invoices are public; submit 1 invoice or save to your Digital Garage to unlock the full filterable ledger.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            data-testid="community-ledger-access-badge"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-sans font-semibold ${
              isUnlocked
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                : 'bg-surface-subtle dark:bg-zinc-900 text-body dark:text-zinc-300 border-border/80 dark:border-zinc-700'
            }`}
          >
            {isUnlocked ? (
              <>
                <Unlock aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Full Ledger Unlocked ({ledger.summary.totalInvoicesCount})</span>
              </>
            ) : (
              <>
                <Lock aria-hidden="true" className="w-3.5 h-3.5" />
                <span>3 Public Samples + {ledger.lockedHiddenCount} Locked</span>
              </>
            )}
          </span>

          <button
            type="button"
            data-testid="community-toggle-submit-btn"
            onClick={() => setShowSubmitForm((prev) => !prev)}
            className="min-h-[38px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-1.5 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Log Invoice</span>
          </button>
        </div>
      </div>

      {/* Always-Public Crawl-Friendly Aggregated Benchmark Strip */}
      <div
        data-testid="community-public-summary-strip"
        className="grid grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/70 border border-border/70 dark:border-zinc-800 p-4"
      >
        <div>
          <span className="block font-sans text-[11px] text-muted dark:text-zinc-400">
            P10 Low (DIY / Specialist)
          </span>
          <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatLocalMoney(ledger.summary.p10Local)}
          </span>
        </div>
        <div>
          <span className="block font-sans text-[11px] text-muted dark:text-zinc-400">
            Regional Median Paid
          </span>
          <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-ink dark:text-zinc-50">
            {formatLocalMoney(ledger.summary.medianLocal)}
          </span>
        </div>
        <div>
          <span className="block font-sans text-[11px] text-muted dark:text-zinc-400">
            P90 High (Main Dealer)
          </span>
          <span className="mt-0.5 block font-mono text-base font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {formatLocalMoney(ledger.summary.p90Local)}
          </span>
        </div>
        <div>
          <span className="block font-sans text-[11px] text-muted dark:text-zinc-400">
            Parts vs. Labor Split
          </span>
          <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-200">
            {ledger.summary.avgPartsSharePct}% / {ledger.summary.avgLaborSharePct}%
          </span>
        </div>
        <div className="col-span-2 lg:col-span-1">
          <span className="block font-sans text-[11px] text-muted dark:text-zinc-400">
            DIY Difficulty &amp; Verified
          </span>
          <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-ink dark:text-zinc-200">
            {ledger.summary.avgDiyDifficulty}/5 · {ledger.summary.verifiedReceiptsCount} receipts
          </span>
        </div>
      </div>

      {/* Submission Feedback Toast */}
      {submitFeedback && (
        <div
          role="status"
          data-testid="community-submit-feedback"
          className={`rounded-xl border px-4 py-3 text-xs font-sans flex items-start gap-2.5 ${
            submitFeedback.tone === 'warning'
              ? 'border-amber-300 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
              : submitFeedback.tone === 'error'
                ? 'border-rose-300 dark:border-rose-800/60 bg-rose-50/80 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                : 'border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          {submitFeedback.tone === 'warning' || submitFeedback.tone === 'error' ? (
            <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{submitFeedback.message}</span>
        </div>
      )}

      {/* 20-Second Accessible Give-to-Get Invoice Submission Form */}
      {showSubmitForm && (
        <form
          method="post"
          onSubmit={handleSubmitInvoice}
          data-testid="community-inline-invoice-form"
          className="rounded-2xl border border-emerald-300/80 dark:border-emerald-800/60 bg-surface-subtle/90 dark:bg-zinc-900/80 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-sans text-sm font-bold text-ink dark:text-zinc-100 flex items-center gap-2">
              <FileText aria-hidden="true" className="w-4 h-4 text-[#183D22] dark:text-emerald-400" />
              <span>Submit Repair Invoice for {preset.shortName || preset.name}</span>
            </h3>
            <span className="font-sans text-[11px] text-muted dark:text-zinc-400">
              No account needed · P5–P95 outlier checked
            </span>
          </div>

          {/* Honeypot anti-bot field hidden from assistive tech and tab order */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="invoice-website-honeypot">Leave blank</label>
            <input
              id="invoice-website-honeypot"
              name="website_honeypot"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label
                htmlFor="community-assembly-select"
                className="block font-sans text-xs font-medium text-body dark:text-zinc-300 mb-1.5"
              >
                Repaired assembly
              </label>
              <select
                id="community-assembly-select"
                value={assemblyId}
                onChange={(e) => setAssemblyId(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-border dark:border-zinc-700 bg-surface dark:bg-zinc-950 px-3 py-2 text-base sm:text-xs font-sans text-ink dark:text-zinc-100"
              >
                {INVOICE_REPAIR_ASSEMBLIES.map((asm) => (
                  <option key={asm.id} value={asm.id}>
                    {asm.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="community-amount-input"
                className="block font-sans text-xs font-medium text-body dark:text-zinc-300 mb-1.5"
              >
                Total paid ({ledger.currencySymbol})
              </label>
              <input
                id="community-amount-input"
                type="number"
                inputMode="numeric"
                min="1"
                max="150000"
                required
                placeholder="e.g. 980"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-border dark:border-zinc-700 bg-surface dark:bg-zinc-950 px-3.5 py-2 text-base font-mono tabular-nums text-ink dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="community-odometer-input"
                className="block font-sans text-xs font-medium text-body dark:text-zinc-300 mb-1.5"
              >
                Odometer at repair ({distanceUnit})
              </label>
              <input
                id="community-odometer-input"
                type="number"
                inputMode="numeric"
                min="100"
                max="800000"
                placeholder={distanceUnit === 'km' ? '115000' : '72000'}
                value={odometerInput}
                onChange={(e) => setOdometerInput(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-border dark:border-zinc-700 bg-surface dark:bg-zinc-950 px-3.5 py-2 text-base font-mono tabular-nums text-ink dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <fieldset className="space-y-1.5">
              <legend className="font-sans text-xs font-medium text-body dark:text-zinc-300">
                Workshop tier
              </legend>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'independent', label: 'Independent Shop' },
                  { id: 'dealer', label: 'Main Dealership' },
                  { id: 'diy', label: 'DIY Parts' },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-sans font-semibold cursor-pointer transition-colors ${
                      workshopTier === opt.id
                        ? 'border-[#183D22] dark:border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 text-[#183D22] dark:text-emerald-300'
                        : 'border-border dark:border-zinc-700 bg-surface dark:bg-zinc-950 text-body dark:text-zinc-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="community_workshop_tier"
                      value={opt.id}
                      checked={workshopTier === opt.id}
                      onChange={() => setWorkshopTier(opt.id)}
                      className="accent-[#183D22] dark:accent-emerald-500"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center gap-3">
              <label className="min-h-[44px] inline-flex items-center gap-2 text-xs font-sans text-body dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasReceipt}
                  onChange={(e) => setHasReceipt(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#183D22] dark:accent-emerald-500"
                />
                <span>I hold the itemized workshop receipt</span>
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="min-h-[44px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 font-sans text-xs font-semibold transition-colors cursor-pointer"
              >
                {isSubmitting ? 'Saving...' : 'Submit & Unlock All'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Assembly Filter Pills (Visible Once Full Ledger Is Unlocked) */}
      {isUnlocked && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={activeAssemblyFilter === 'all'}
            onClick={() => setActiveAssemblyFilter('all')}
            className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-sans font-medium transition-colors cursor-pointer ${
              activeAssemblyFilter === 'all'
                ? 'bg-[#183D22] text-white border-[#183D22] dark:bg-emerald-600 dark:border-emerald-500'
                : 'bg-surface-subtle dark:bg-zinc-900 text-body dark:text-zinc-300 border-border/80 dark:border-zinc-800'
            }`}
          >
            All Repairs ({ledger.invoices.length})
          </button>
          {Array.from(new Set(ledger.invoices.map((x) => x.assemblyId))).map((asmId) => {
            const sample = ledger.invoices.find((x) => x.assemblyId === asmId);
            return (
              <button
                key={asmId}
                type="button"
                aria-pressed={activeAssemblyFilter === asmId}
                onClick={() => setActiveAssemblyFilter(asmId)}
                className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-sans font-medium transition-colors cursor-pointer ${
                  activeAssemblyFilter === asmId
                    ? 'bg-[#183D22] text-white border-[#183D22] dark:bg-emerald-600 dark:border-emerald-500'
                    : 'bg-surface-subtle dark:bg-zinc-900 text-body dark:text-zinc-300 border-border/80 dark:border-zinc-800'
                }`}
              >
                {sample?.assemblyLabel || asmId}
              </button>
            );
          })}
        </div>
      )}

      {/* Mobile Card List (< 768px) */}
      <div className="space-y-3 md:hidden">
        {visibleInvoices.map((inv) => (
          <div
            key={inv.id}
            className="rounded-xl border border-border/80 dark:border-zinc-800 bg-surface-subtle/60 dark:bg-zinc-900/50 p-3.5 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-sans text-xs font-bold text-ink dark:text-zinc-100">
                {inv.assemblyLabel}
              </span>
              <span className="font-mono text-sm font-bold tabular-nums text-[#183D22] dark:text-emerald-400 shrink-0">
                {formatLocalMoney(inv.amountLocal)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-sans text-muted dark:text-zinc-400">
              <span>
                {TIER_LABELS[inv.workshopTier] || inv.workshopTier} · {formatRowOdometer(inv.odometerKm)}
              </span>
              <span>
                Parts {formatLocalMoney(inv.partsAmountLocal)} / Labor {formatLocalMoney(inv.laborAmountLocal)}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Keyboard-Scrollable Semantic Table (>= 768px) */}
      <div
        role="region"
        aria-labelledby="community-invoices-heading"
        tabIndex={0}
        className="hidden md:block overflow-x-auto rounded-xl border border-border/80 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#183D22] dark:focus:ring-emerald-500"
      >
        <table className="w-full text-left border-collapse font-sans text-xs">
          <thead>
            <tr className="border-b border-border/80 dark:border-zinc-800 bg-surface-subtle/90 dark:bg-zinc-900/80 text-muted dark:text-zinc-400">
              <th scope="col" className="py-3 px-4 font-semibold">Assembly / Job</th>
              <th scope="col" className="py-3 px-3 font-semibold">Workshop Tier</th>
              <th scope="col" className="py-3 px-3 font-semibold">Odometer</th>
              <th scope="col" className="py-3 px-3 font-semibold">Parts / Labor</th>
              <th scope="col" className="py-3 px-3 font-semibold">DIY</th>
              <th scope="col" className="py-3 px-4 font-semibold text-right">Total Paid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70 dark:divide-zinc-800">
            {visibleInvoices.map((inv) => (
              <tr key={inv.id} className="hover:bg-surface-subtle/50 dark:hover:bg-zinc-900/40">
                <td className="py-3 px-4 font-semibold text-ink dark:text-zinc-100">
                  <div className="flex items-center gap-2">
                    <Wrench aria-hidden="true" className="w-3.5 h-3.5 text-muted dark:text-zinc-400 shrink-0" />
                    <span>{inv.assemblyLabel}</span>
                    {inv.isVerifiedReceipt && (
                      <span
                        title="Verified workshop receipt"
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/50 px-1.5 py-0.5 text-[10px] font-semibold"
                      >
                        <ShieldCheck aria-hidden="true" className="w-3 h-3" />
                        <span>Verified</span>
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 px-3 text-body dark:text-zinc-300">
                  {TIER_LABELS[inv.workshopTier] || inv.workshopTier}
                </td>
                <td className="py-3 px-3 font-mono tabular-nums text-body dark:text-zinc-300">
                  {formatRowOdometer(inv.odometerKm)}
                </td>
                <td className="py-3 px-3 font-mono tabular-nums text-muted dark:text-zinc-400">
                  {formatLocalMoney(inv.partsAmountLocal)} / {formatLocalMoney(inv.laborAmountLocal)}
                </td>
                <td className="py-3 px-3 font-mono tabular-nums text-body dark:text-zinc-300">
                  {inv.diyDifficulty}/5
                </td>
                <td className="py-3 px-4 text-right font-mono text-sm font-bold tabular-nums text-ink dark:text-zinc-50">
                  {formatLocalMoney(inv.amountLocal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Smart Hybrid "Give-to-Get" Gate Banner (Only Shown While Locked) */}
      {!isUnlocked && ledger.lockedHiddenCount > 0 && (
        <div
          data-testid="community-give-to-get-gate"
          className="rounded-2xl border border-dashed border-emerald-400/70 dark:border-emerald-700/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="space-y-1 max-w-xl">
            <h3 className="font-sans text-sm font-bold text-ink dark:text-zinc-100">
              Unlock {ledger.lockedHiddenCount} more {preset.shortName || preset.name} owner invoices &amp; assembly filters
            </h3>
            <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
              Already own a car? Share 1 past repair bill in 20 seconds to keep this database free. Shopping for your next car? Save this model to your Digital Garage to unlock immediately without submitting fake data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="give-to-get-submit-btn"
              onClick={() => setShowSubmitForm(true)}
              className="min-h-[44px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileText aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Share 1 Invoice (20s)</span>
            </button>

            <button
              type="button"
              data-testid="give-to-get-garage-unlock-btn"
              onClick={handleUnlockViaGarage}
              className="min-h-[44px] rounded-xl border border-border dark:border-zinc-700 bg-surface dark:bg-zinc-900 hover:bg-surface-subtle dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 px-4 py-2 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Car aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400" />
              <span>Save to Garage to Unlock</span>
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
