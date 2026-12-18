import React, { useState } from 'react';
import {
  Search,
  ShieldAlert,
  CheckCircle2,
  Gauge,
  Car,
  AlertTriangle,
} from 'lucide-react';
import { useUnits } from '../../../context/UnitContext';
import { classifyVehicleIdentifier } from '../../../data/govRegulatoryBaselines';
import { decodeVinOfflineAndMatch } from '../../../data/smartToolsEngine';
import { getPresetById } from '../../../data/vehiclePresets';

export default function PpiLiveGovLookupBar({
  onApplyOdometerMiles,
  onSelectMatchedPreset,
}) {
  const { region, formatDistance } = useUnits();
  const [queryInput, setQueryInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState(null);

  const handleLookupSubmit = async (e) => {
    e.preventDefault();
    const trimmed = queryInput.trim();
    const classified = classifyVehicleIdentifier(trimmed);

    if (classified.type === 'EMPTY' || classified.type === 'INVALID') {
      setLookupResult(null);
      setLookupError(
        'Enter a valid UK Registration Plate (e.g. HJ18 OYW) or 17-character VIN (letters I, O, Q excluded).'
      );
      return;
    }

    setLookupError(null);
    setIsLoading(true);

    let resolvedData = null;
    if (typeof fetch === 'function') {
      try {
        const params = new URLSearchParams({
          q: trimmed,
          region: region || 'UK',
        });
        const res = await fetch(`/api/gov/lookup?${params.toString()}`, {
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.ok) {
            resolvedData = json;
          }
        }
      } catch {
        // Offline dealership basement fallback below
      }
    }

    if (!resolvedData) {
      if (classified.type === 'VIN') {
        const offline = decodeVinOfflineAndMatch(classified.normalized);
        resolvedData = {
          ok: true,
          identifierType: 'VIN',
          vin: classified.normalized,
          checkDigitValid: classified.checkDigitValid,
          authority: 'Offline ISO 3779 VIN Decoder (No Signal Mode)',
          make: offline?.manufacturer || '',
          model: offline?.matchedPresetName || '',
          modelYear: offline?.modelYear || null,
          matchedPresetId: offline?.matchedPresetId || null,
          recallsCount: 0,
          recalls: [],
        };
      } else {
        const estYear = classified.estimatedYear || 2019;
        const estMiles = Math.max(3, 2026 - estYear) * 9200;
        resolvedData = {
          ok: true,
          identifierType: 'UK_REG',
          liveApiConfigured: false,
          authority: 'Offline UK Plate Year & Mileage Estimator',
          registration: classified.formattedPlate,
          estimatedYear: estYear,
          latestOdometerMiles: estMiles,
          mileageRollbackDetected: false,
          advisories: [
            {
              type: 'ADVISORY',
              text: 'Inspect suspension bushes, inner brake disc faces, and cold-start timing noise on-site.',
            },
          ],
        };
      }
    }

    setLookupResult(resolvedData);
    setIsLoading(false);
  };

  const matchedPreset = lookupResult?.matchedPresetId
    ? getPresetById(lookupResult.matchedPresetId)
    : null;

  return (
    <div
      data-testid="ppi-live-gov-lookup-bar"
      className="rounded-2xl border border-border/80 dark:border-zinc-800 bg-surface dark:bg-[#121215] p-4 sm:p-5 shadow-card space-y-3 print:hidden"
    >
      <search>
        <form onSubmit={handleLookupSubmit} className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label
              htmlFor="ppi-gov-lookup-input"
              className="font-sans text-xs sm:text-sm font-bold text-ink dark:text-zinc-100"
            >
              Auto-Fill from UK Registration (DVSA MOT) or 17-Char US VIN (NHTSA)
            </label>
            <span className="font-sans text-[11px] text-muted dark:text-zinc-400">
              Works online &amp; offline on dealership lots
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="ppi-gov-lookup-input"
              data-testid="ppi-gov-lookup-input"
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="off"
              maxLength={20}
              placeholder={
                region === 'UK'
                  ? 'Enter UK Reg (e.g. HJ18 OYW) or 17-char VIN'
                  : 'Enter 17-char VIN (e.g. WVWZZZAUZJW000123) or UK Reg'
              }
              className="min-h-[48px] flex-1 rounded-xl border border-border dark:border-zinc-700 bg-surface-subtle dark:bg-zinc-900 px-3.5 py-2 text-base font-mono uppercase tracking-wider text-ink dark:text-zinc-100 placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-xs placeholder:text-muted focus:border-[#183D22] dark:focus:border-emerald-500 outline-none"
            />
            <button
              type="submit"
              data-testid="ppi-gov-lookup-submit"
              disabled={isLoading}
              className="min-h-[48px] shrink-0 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 font-sans text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Search aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>{isLoading ? 'Checking Records...' : 'Fetch MOT / Recall Data'}</span>
            </button>
          </div>
        </form>
      </search>

      {lookupError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-800/60 bg-rose-50/80 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs font-sans text-rose-900 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0" />
          <span>{lookupError}</span>
        </div>
      )}

      {lookupResult && (
        <div
          data-testid="ppi-gov-lookup-result"
          className="rounded-xl border border-emerald-200/90 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <span className="font-mono text-[11px] font-semibold text-[#183D22] dark:text-emerald-400 block">
                {lookupResult.authority}
              </span>
              <p className="font-sans text-sm font-bold text-ink dark:text-zinc-100">
                {lookupResult.identifierType === 'UK_REG'
                  ? `Plate ${lookupResult.registration}${
                      lookupResult.make ? ` · ${lookupResult.make} ${lookupResult.model || ''}` : ` · Est. ${lookupResult.estimatedYear || ''} Reg`
                    }`
                  : `VIN ${lookupResult.vin}${
                      lookupResult.make ? ` · ${lookupResult.modelYear || ''} ${lookupResult.make} ${lookupResult.model || ''}` : ''
                    }`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {Number(lookupResult.latestOdometerMiles) > 0 &&
                typeof onApplyOdometerMiles === 'function' && (
                  <button
                    type="button"
                    data-testid="ppi-apply-fetched-mileage-btn"
                    onClick={() => onApplyOdometerMiles(lookupResult.latestOdometerMiles)}
                    className="min-h-[38px] rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-3 py-1.5 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Gauge aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>
                      Apply {formatDistance(lookupResult.latestOdometerMiles)} to Checklist
                    </span>
                  </button>
                )}

              {matchedPreset && typeof onSelectMatchedPreset === 'function' && (
                <button
                  type="button"
                  data-testid="ppi-load-matched-preset-btn"
                  onClick={() => onSelectMatchedPreset(matchedPreset.id)}
                  className="min-h-[38px] rounded-xl border border-border dark:border-zinc-700 bg-surface dark:bg-zinc-900 hover:bg-surface-subtle dark:hover:bg-zinc-800 text-ink dark:text-zinc-100 px-3 py-1.5 font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Car aria-hidden="true" className="w-3.5 h-3.5 text-[#183D22] dark:text-emerald-400" />
                  <span>Load {matchedPreset.shortName || matchedPreset.name}</span>
                </button>
              )}
            </div>
          </div>

          {lookupResult.mileageRollbackDetected && (
            <div
              role="alert"
              className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-100/80 dark:bg-rose-950/50 px-3 py-2 text-xs font-sans font-semibold text-rose-900 dark:text-rose-200 flex items-center gap-2"
            >
              <ShieldAlert aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>
                CRITICAL ODOMETER ANOMALY: Recorded MOT mileage decreased between consecutive annual tests. Verify cluster tamper &amp; full VIN history immediately.
              </span>
            </div>
          )}

          {Array.isArray(lookupResult.advisories) && lookupResult.advisories.length > 0 && (
            <ul className="space-y-1 text-xs font-sans text-body dark:text-zinc-300">
              {lookupResult.advisories.slice(0, 3).map((adv, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <AlertTriangle
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                  />
                  <span>
                    <strong>{adv.type}:</strong> {adv.text}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {lookupResult.identifierType === 'VIN' && (
            <div className="text-xs font-sans text-body dark:text-zinc-300 flex items-center gap-2">
              {lookupResult.recallsCount > 0 ? (
                <>
                  <AlertTriangle
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                  />
                  <span>
                    <strong>{lookupResult.recallsCount} NHTSA safety recall campaign(s)</strong>{' '}
                    recorded for this model year ({lookupResult.recalls[0]?.component || 'Verify remedy with dealer'}).
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0"
                  />
                  <span>
                    ISO 3779 VIN decoded ({lookupResult.checkDigitValid ? 'Check digit valid' : 'EU/ROW format'}). Ask seller for written proof of any recall remedies.
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
