import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Calendar,
  Cloud,
  Bell,
  Share2,
  Copy,
  Check,
  CheckCircle2,
  Mail,
  X,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { useUnits } from '../../../context/UnitContext';
import { useGarage } from '../../../context/GarageContext';
import {
  getTodayPlainIso,
  daysBetweenPlainDates,
  generateGarageRemindersIcs,
  buildForumBadgeEmbedSnippets,
  encodeStatelessSellerDossierToken,
} from '../../../data/garageCalendarAndDossierEngine';

function downloadIcsFile(filename, icsContent) {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

async function copyTextSafe(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  if (typeof document === 'undefined' || !document.body) return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(area);
  return ok;
}

export default function CloudGarageRemindersPanel({
  activeVehicle,
  odometerMiles,
  sinkingForecast,
  activeServiceLogs = [],
  onOpenSellerDossierPath,
}) {
  const { region } = useUnits();
  const garage = useGarage();

  const reminders = garage.getVehicleReminders(activeVehicle.id);
  const inspectionDueDate = reminders.inspectionDueDate || '';
  const insuranceRenewalDate = reminders.insuranceRenewalDate || '';
  const vinOrReg = reminders.vinOrReg || '';
  const alertsEnabled = reminders.alertsEnabled !== false;

  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [emailInput, setEmailInput] = useState(garage.cloudSession?.email || '');
  const [honeypot, setHoneypot] = useState('');
  const [authStatus, setAuthStatus] = useState(null);
  const [previewMagicToken, setPreviewMagicToken] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const [copiedSellerLink, setCopiedSellerLink] = useState(false);
  const [copiedBadgeCode, setCopiedBadgeCode] = useState(false);

  const dialogRef = useRef(null);

  // Open native modal <dialog> via showModal() & attach Safari closedby="any" light-dismiss fallback
  useEffect(() => {
    if (!isSyncModalOpen || typeof document === 'undefined') return undefined;
    const dialogEl = dialogRef.current;
    if (!dialogEl) return undefined;

    if (typeof dialogEl.showModal === 'function' && !dialogEl.open) {
      try {
        dialogEl.showModal();
      } catch {
        // Safe guard in mock DOM
      }
    }

    // Fallback for browsers without native HTMLDialogElement.prototype.closedBy support
    const needsLightDismissFallback =
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype);

    if (!needsLightDismissFallback || typeof dialogEl.addEventListener !== 'function') {
      return undefined;
    }

    const handleBackdropClick = (event) => {
      if (event.target !== dialogEl) return;
      const rect = dialogEl.getBoundingClientRect();
      const isDialogContent =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!isDialogContent) {
        dialogEl.close();
      }
    };

    dialogEl.addEventListener('click', handleBackdropClick);
    return () => {
      dialogEl.removeEventListener('click', handleBackdropClick);
    };
  }, [isSyncModalOpen]);

  // Auto-verify `?magic_token=...` when returning from a Magic Link email
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location?.search || typeof fetch !== 'function') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('magic_token');
    const urlEmail = params.get('email') || '';
    if (!urlToken) return;

    fetch('/api/garage/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: urlToken,
        email: urlEmail,
        region: region || 'EU',
        garageSnapshot: {
          savedVehicles: garage.savedVehicles,
          serviceLogsByPreset: garage.serviceLogsByPreset,
          remindersByPreset: garage.remindersByPreset,
        },
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.ok || !data.sessionToken) return;
        garage.setCloudSession({
          email: data.user.email,
          userId: data.user.id,
          sessionToken: data.sessionToken,
          lastSyncedAt: new Date().toISOString(),
        });
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const todayIso = useMemo(() => getTodayPlainIso(), []);
  const inspectionDaysLeft = useMemo(
    () => (inspectionDueDate ? daysBetweenPlainDates(todayIso, inspectionDueDate) : null),
    [todayIso, inspectionDueDate]
  );
  const insuranceDaysLeft = useMemo(
    () => (insuranceRenewalDate ? daysBetweenPlainDates(todayIso, insuranceRenewalDate) : null),
    [todayIso, insuranceRenewalDate]
  );

  const sellerDossierSlug = useMemo(() => {
    if (reminders.publicShareSlug) return reminders.publicShareSlug;
    return encodeStatelessSellerDossierToken({
      presetId: activeVehicle.id,
      region: region || 'EU',
      odometerMiles,
      vinOrReg,
      inspectionDueDate,
      serviceLogs: activeServiceLogs,
    });
  }, [
    reminders.publicShareSlug,
    activeVehicle.id,
    region,
    odometerMiles,
    vinOrReg,
    inspectionDueDate,
    activeServiceLogs,
  ]);

  const sellerDossierPath = `/dossier/${sellerDossierSlug}`;
  const sellerDossierFullUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://mydriveledger.com';
    return `${origin}${sellerDossierPath}`;
  }, [sellerDossierPath]);

  const badgeSnippets = useMemo(
    () =>
      buildForumBadgeEmbedSnippets({
        presetId: activeVehicle.id,
        vehicleName: activeVehicle.shortName || activeVehicle.name,
        region: region || 'EU',
        odometerMiles,
        loggedCount: activeServiceLogs.length,
      }),
    [activeVehicle, region, odometerMiles, activeServiceLogs.length]
  );

  const handleExportIcs = () => {
    const ics = generateGarageRemindersIcs({
      vehicleName: activeVehicle.shortName || activeVehicle.name,
      presetId: activeVehicle.id,
      vinOrReg,
      inspectionDueDate,
      insuranceRenewalDate,
      nextMilestoneTitle: sinkingForecast?.nextMilestone?.title || '',
      nextMilestoneMonthsRemaining: sinkingForecast?.monthsRemaining || null,
      referenceTodayIso: todayIso,
    });
    downloadIcsFile(`driveledger-${activeVehicle.id}-reminders.ics`, ics);
  };

  const handleCopySellerLink = async () => {
    const ok = await copyTextSafe(sellerDossierFullUrl);
    if (ok) {
      setCopiedSellerLink(true);
      setTimeout(() => setCopiedSellerLink(false), 2500);
    }
  };

  const handleCopyForumBadge = async () => {
    const ok = await copyTextSafe(badgeSnippets.bbcode);
    if (ok) {
      setCopiedBadgeCode(true);
      setTimeout(() => setCopiedBadgeCode(false), 2500);
    }
  };

  const buildCurrentSnapshot = () => {
    const ensuredSaved = garage.savedVehicles.some((v) => v.presetId === activeVehicle.id)
      ? garage.savedVehicles
      : [
          ...garage.savedVehicles,
          {
            presetId: activeVehicle.id,
            name: activeVehicle.name,
            odometerMiles,
            purchasePriceUsd: activeVehicle.purchasePriceUsd || 24000,
          },
        ];
    return {
      savedVehicles: ensuredSaved,
      serviceLogsByPreset: garage.serviceLogsByPreset,
      remindersByPreset: garage.remindersByPreset,
    };
  };

  const handleRequestMagicLinkSubmit = async (e) => {
    e.preventDefault();
    if (honeypot.trim() !== '' || typeof fetch !== 'function') return;

    setIsBusy(true);
    setAuthStatus(null);
    setPreviewMagicToken(null);

    try {
      const res = await fetch('/api/garage/auth/request-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.trim(),
          region: region || 'EU',
          website_honeypot: honeypot,
          garageSnapshot: buildCurrentSnapshot(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setAuthStatus({ tone: 'error', text: data?.error || 'Could not request Magic Link.' });
      } else if (data.previewMagicToken) {
        setPreviewMagicToken(data.previewMagicToken);
        setAuthStatus({
          tone: 'success',
          text: `Magic Link token generated for ${data.email}. Click "Verify & Sync Instant Preview" below to complete cloud sync.`,
        });
      } else {
        setAuthStatus({
          tone: 'success',
          text: `Check ${data.email} — your 1-click Magic Sync Link is valid for 20 minutes.`,
        });
      }
    } catch {
      setAuthStatus({
        tone: 'error',
        text: 'Offline mode: your garage remains safely saved in local browser storage.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleInstantPreviewVerify = async () => {
    if (!previewMagicToken || typeof fetch !== 'function') return;
    setIsBusy(true);
    try {
      const res = await fetch('/api/garage/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: previewMagicToken,
          email: emailInput.trim(),
          region: region || 'EU',
          garageSnapshot: buildCurrentSnapshot(),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.ok && data.sessionToken) {
        garage.setCloudSession({
          email: data.user.email,
          userId: data.user.id,
          sessionToken: data.sessionToken,
          lastSyncedAt: new Date().toISOString(),
        });
        setPreviewMagicToken(null);
        setAuthStatus({
          tone: 'success',
          text: 'Digital Garage synced to Cloudflare D1 with event-driven reminders active.',
        });
      }
    } catch {
      setAuthStatus({ tone: 'error', text: 'Verification failed while offline.' });
    } finally {
      setIsBusy(false);
    }
  };

  const handlePushCloudSync = async () => {
    if (!garage.cloudSession?.sessionToken || typeof fetch !== 'function') return;
    setIsBusy(true);
    try {
      const res = await fetch('/api/garage/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${garage.cloudSession.sessionToken}`,
        },
        body: JSON.stringify({ garageSnapshot: buildCurrentSnapshot() }),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        garage.setCloudSession({
          ...garage.cloudSession,
          lastSyncedAt: data.syncedAt || new Date().toISOString(),
        });
        setAuthStatus({
          tone: 'success',
          text: `Cloud D1 synced (${data.vehiclesSynced} vehicle(s), ${data.logsSynced} log(s)).`,
        });
      }
    } catch {
      setAuthStatus({ tone: 'error', text: 'Sync paused — offline local storage remains up to date.' });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section
      data-testid="cloud-garage-reminders-panel"
      aria-labelledby="cloud-garage-reminders-heading"
      className="rounded-2xl border border-[#183D22]/30 dark:border-emerald-800/60 bg-surface dark:bg-[#121215] p-5 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-border/80 dark:border-zinc-800">
        <div>
          <span className="font-sans text-xs font-semibold text-[#183D22] dark:text-emerald-400 block">
            Zero-Signup Local First · Optional Cloud D1 Sync
          </span>
          <h3
            id="cloud-garage-reminders-heading"
            className="font-sans text-base sm:text-lg font-bold text-ink dark:text-zinc-50 mt-0.5"
          >
            Inspection &amp; Insurance Deadlines, Seller Dossier &amp; Cloud Sync
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="garage-export-ics-btn"
            onClick={handleExportIcs}
            className="min-h-[40px] rounded-xl border border-border-strong bg-[#F7F7F4] dark:bg-zinc-900 hover:border-[#183D22] dark:hover:border-emerald-500 px-3.5 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Calendar aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400" />
            <span>Export .ics Calendar</span>
          </button>

          <button
            type="button"
            data-testid="garage-open-magic-link-btn"
            onClick={() => setIsSyncModalOpen(true)}
            className="min-h-[40px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3.5 py-1.5 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Cloud aria-hidden="true" className="w-3.5 h-3.5" />
            <span>
              {garage.cloudSession ? `Cloud Synced (${garage.cloudSession.email})` : 'Cloud Sync & Email Alerts'}
            </span>
          </button>
        </div>
      </div>

      {/* Location-Agnostic Calendar Deadlines & Plate/VIN Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div>
          <label
            htmlFor="garage-inspection-due"
            className="mb-1.5 flex items-center justify-between font-sans text-xs font-medium text-muted dark:text-zinc-400"
          >
            <span>MOT / Inspection Expiry</span>
            {inspectionDaysLeft !== null && (
              <span
                className={`font-mono font-semibold ${
                  inspectionDaysLeft <= 30
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {inspectionDaysLeft >= 0 ? `${inspectionDaysLeft}d left` : 'Expired'}
              </span>
            )}
          </label>
          <input
            id="garage-inspection-due"
            type="date"
            value={inspectionDueDate}
            onChange={(e) =>
              garage.updateVehicleReminders(activeVehicle.id, {
                inspectionDueDate: e.target.value,
              })
            }
            className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-mono text-xs sm:text-sm text-ink dark:text-zinc-100"
          />
        </div>

        <div>
          <label
            htmlFor="garage-insurance-due"
            className="mb-1.5 flex items-center justify-between font-sans text-xs font-medium text-muted dark:text-zinc-400"
          >
            <span>Insurance Renewal Date</span>
            {insuranceDaysLeft !== null && (
              <span
                className={`font-mono font-semibold ${
                  insuranceDaysLeft <= 30
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {insuranceDaysLeft >= 0 ? `${insuranceDaysLeft}d left` : 'Due'}
              </span>
            )}
          </label>
          <input
            id="garage-insurance-due"
            type="date"
            value={insuranceRenewalDate}
            onChange={(e) =>
              garage.updateVehicleReminders(activeVehicle.id, {
                insuranceRenewalDate: e.target.value,
              })
            }
            className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-mono text-xs sm:text-sm text-ink dark:text-zinc-100"
          />
        </div>

        <div>
          <label
            htmlFor="garage-vin-or-reg"
            className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
          >
            VIN or UK Reg (Optional)
          </label>
          <input
            id="garage-vin-or-reg"
            type="text"
            value={vinOrReg}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={20}
            placeholder="e.g. HJ18 OYW or 17-char VIN"
            onChange={(e) =>
              garage.updateVehicleReminders(activeVehicle.id, {
                vinOrReg: e.target.value.toUpperCase(),
              })
            }
            className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-mono text-xs sm:text-sm uppercase text-ink dark:text-zinc-100 placeholder:normal-case placeholder:font-sans"
          />
        </div>
      </div>

      {/* Viral Ownership Outputs: Public Seller Service Dossier + Live Forum Signature Badge */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pt-1">
        <div className="rounded-xl border border-border/80 dark:border-zinc-800 bg-[#F7F7F4] dark:bg-zinc-900/60 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-sans text-xs font-bold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5">
              <ShieldCheck aria-hidden="true" className="w-4 h-4 text-[#183D22] dark:text-emerald-400" />
              <span>Shareable Seller Service Dossier</span>
            </span>
            <span className="font-sans text-[11px] text-muted dark:text-zinc-400">
              For classifieds ads
            </span>
          </div>
          <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
            Paste a verified service-history &amp; engine-health link into your AutoTrader, Mobile.de, or Facebook Marketplace listing.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="garage-copy-seller-dossier-btn"
              onClick={handleCopySellerLink}
              className="min-h-[38px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3 py-1.5 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedSellerLink ? (
                <>
                  <Check aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Dossier Link Copied!</span>
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Copy Seller Dossier Link</span>
                </>
              )}
            </button>

            <a
              href={sellerDossierPath}
              data-testid="garage-preview-seller-dossier-link"
              onClick={
                onOpenSellerDossierPath
                  ? (e) => {
                      e.preventDefault();
                      onOpenSellerDossierPath(sellerDossierPath);
                    }
                  : undefined
              }
              className="min-h-[38px] rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5 hover:border-[#183D22]"
            >
              <span>Preview Dossier</span>
              <ExternalLink aria-hidden="true" className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-border/80 dark:border-zinc-800 bg-[#F7F7F4] dark:bg-zinc-900/60 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-sans text-xs font-bold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5">
              <Share2 aria-hidden="true" className="w-4 h-4 text-[#183D22] dark:text-emerald-400" />
              <span>Live Forum Signature SVG Badge</span>
            </span>
            <span className="font-mono text-[11px] text-muted dark:text-zinc-400">
              /api/badge/{activeVehicle.id}.svg
            </span>
          </div>
          <p className="font-sans text-xs text-body dark:text-zinc-300 leading-relaxed">
            Embed your real per-{region === 'EU' ? 'km' : 'mi'} running cost and 0–100 engine score in Bimmerpost, PistonHeads, or VWVortex forum signatures.
          </p>
          <button
            type="button"
            data-testid="garage-copy-forum-badge-btn"
            onClick={handleCopyForumBadge}
            className="min-h-[38px] rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 hover:border-[#183D22] dark:hover:border-emerald-500 px-3.5 py-1.5 font-sans text-xs font-semibold text-ink dark:text-zinc-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copiedBadgeCode ? (
              <>
                <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600" />
                <span>Forum BBCode Copied!</span>
              </>
            ) : (
              <>
                <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Copy BBCode Signature</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Native Modal <dialog> for Passwordless Magic Link Cloud Sync & 4 Event-Driven Alerts */}
      {isSyncModalOpen && (
        <dialog
          ref={dialogRef}
          closedby="any"
          aria-labelledby="magic-link-dialog-title"
          onClose={() => {
            if (dialogRef.current) {
              dialogRef.current.returnValue = '';
            }
            setIsSyncModalOpen(false);
          }}
          className="dl-bottom-sheet-dialog sm:items-center sm:justify-center sm:p-4"
        >
          <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-surface dark:bg-[#121215] border border-border dark:border-zinc-800 p-5 sm:p-6 shadow-2xl space-y-5 text-ink dark:text-zinc-100">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/80 dark:border-zinc-800">
              <div className="space-y-1">
                <h1
                  id="magic-link-dialog-title"
                  className="font-sans text-base sm:text-lg font-bold tracking-tight text-ink dark:text-zinc-50"
                >
                  Passwordless Cloud Garage &amp; Event Alerts
                </h1>
                <p className="font-sans text-xs text-muted dark:text-zinc-400">
                  Sync your local garage across devices and receive 30-day MOT, insurance, recall, and seasonal reminders.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close cloud sync dialog"
                onClick={() => dialogRef.current?.close() || setIsSyncModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl inline-flex items-center justify-center text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>

            {garage.cloudSession ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs font-sans space-y-1">
                  <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                    <span>Signed in as {garage.cloudSession.email}</span>
                  </div>
                  <p className="text-body dark:text-zinc-300">
                    Last cloud sync: {garage.cloudSession.lastSyncedAt || 'Just now'}
                  </p>
                </div>

                <label className="min-h-[44px] flex items-center gap-2.5 rounded-xl border border-border/80 dark:border-zinc-800 p-3 text-xs font-sans cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertsEnabled}
                    onChange={(e) =>
                      garage.updateVehicleReminders(activeVehicle.id, {
                        alertsEnabled: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#183D22]"
                  />
                  <span>
                    Enable non-spam email alerts (30d Inspection, 30d Insurance, New Official Recalls &amp; Seasonal Prep)
                  </span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handlePushCloudSync}
                    className="min-h-[44px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 text-white px-4 py-2 font-sans text-xs font-semibold cursor-pointer"
                  >
                    {isBusy ? 'Syncing...' : 'Sync Garage to Cloud D1 Now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => garage.signOutCloudGarage()}
                    className="min-h-[44px] rounded-xl border border-border dark:border-zinc-700 px-3.5 py-2 font-sans text-xs font-semibold text-muted hover:text-ink cursor-pointer"
                  >
                    Disconnect Cloud Session
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRequestMagicLinkSubmit} className="space-y-4">
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="magic-website-honeypot">Leave empty</label>
                  <input
                    id="magic-website-honeypot"
                    name="website_honeypot"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                <div>
                  <label
                    htmlFor="garage-magic-email"
                    className="mb-1.5 block font-sans text-xs font-semibold text-ink dark:text-zinc-200"
                  >
                    Email address for Magic Sync Link
                  </label>
                  <input
                    id="garage-magic-email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    spellCheck={false}
                    enterKeyHint="done"
                    required
                    autoFocus
                    placeholder="you@example.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-border-strong bg-surface-subtle dark:bg-zinc-900 px-3.5 py-2 text-base font-sans text-ink dark:text-zinc-100"
                  />
                </div>

                <ul className="rounded-xl bg-surface-subtle/80 dark:bg-zinc-900/70 p-3.5 space-y-1.5 text-xs font-sans text-body dark:text-zinc-300">
                  <li className="flex items-center gap-2">
                    <Bell aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400 shrink-0" />
                    <span>30-day advance MOT / Technical Inspection &amp; Insurance reminders</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Mail aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400 shrink-0" />
                    <span>Zero passwords, zero marketing newsletters — strictly deduplicated alerts</span>
                  </li>
                </ul>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full min-h-[46px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2.5 font-sans text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  {isBusy ? 'Sending Magic Link...' : 'Send Magic Sync Link'}
                </button>
              </form>
            )}

            {authStatus && (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-sans ${
                  authStatus.tone === 'error'
                    ? 'border-rose-300 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                    : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                {authStatus.text}
              </div>
            )}

            {previewMagicToken && (
              <button
                type="button"
                data-testid="garage-instant-verify-btn"
                onClick={handleInstantPreviewVerify}
                className="w-full min-h-[44px] rounded-xl border-2 border-[#183D22] dark:border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 text-[#183D22] dark:text-emerald-300 font-sans text-xs font-bold cursor-pointer"
              >
                Verify &amp; Sync Instant Preview
              </button>
            )}
          </div>
        </dialog>
      )}
    </section>
  );
}
