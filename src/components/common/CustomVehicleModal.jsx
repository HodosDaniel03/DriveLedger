import React, { useState, useEffect, useRef, useId } from 'react';
import { Car, X, Plus, AlertCircle } from 'lucide-react';
import { useGarage } from '../../context/GarageContext.jsx';
import { useUnits } from '../../context/UnitContext.jsx';

const POWERTRAIN_CHOICES = [
  { value: 'ICE_PETROL', label: 'ICE Petrol' },
  { value: 'ICE_DIESEL', label: 'ICE Diesel' },
  { value: 'HEV', label: 'HEV' },
  { value: 'PHEV', label: 'PHEV' },
  { value: 'EV', label: 'EV' },
];

const BODY_STYLE_CHOICES = [
  { value: 'sedan', label: 'Sedan' },
  { value: 'suv', label: 'SUV' },
  { value: 'hatchback', label: 'Hatchback' },
  { value: 'wagon', label: 'Wagon' },
  { value: 'truck', label: 'Truck' },
  { value: 'coupe', label: 'Coupe' },
];

function isOutsideRect(clientX, clientY, rect) {
  if (!rect || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
    return false;
  }
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

function getDefaultEconomyDisplay(powertrainType, convertMpgUsToRegion) {
  const isEv = powertrainType === 'EV';
  const baseMpg = isEv
    ? 29
    : powertrainType === 'ICE_DIESEL'
      ? 45
      : powertrainType === 'HEV'
        ? 48
        : powertrainType === 'PHEV'
          ? 52
          : 32;
  return String(convertMpgUsToRegion(baseMpg, isEv));
}

export default function CustomVehicleModal({ open, onClose, onCreated }) {
  const garage = useGarage();
  const {
    currencySymbol,
    distanceUnit,
    efficiencyUnit,
    evEfficiencyUnit,
    convertUsdToRegion,
    convertRegionToUsd,
    convertMilesToRegion,
    convertRegionToMiles,
    convertMpgUsToRegion,
    convertRegionToMpgUs,
  } = useUnits();

  const uid = useId().replace(/:/g, '');
  const titleId = `custom-vehicle-title-${uid}`;
  const brandId = `custom-vehicle-brand-${uid}`;
  const modelId = `custom-vehicle-model-${uid}`;
  const yearId = `custom-vehicle-year-${uid}`;
  const powertrainId = `custom-vehicle-powertrain-${uid}`;
  const bodyStyleId = `custom-vehicle-body-${uid}`;
  const priceId = `custom-vehicle-price-${uid}`;
  const odometerId = `custom-vehicle-odometer-${uid}`;
  const economyId = `custom-vehicle-economy-${uid}`;
  const hpId = `custom-vehicle-hp-${uid}`;

  const dialogRef = useRef(null);
  const programmaticCloseCountRef = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [brand, setBrand] = useState('');
  const [modelName, setModelName] = useState('');
  const [year, setYear] = useState('2021');
  const [powertrainType, setPowertrainType] = useState('ICE_PETROL');
  const [bodyStyle, setBodyStyle] = useState('sedan');
  const [purchasePrice, setPurchasePrice] = useState(() =>
    String(Math.round(convertUsdToRegion(24000)))
  );
  const [odometer, setOdometer] = useState(() =>
    String(Math.round(convertMilesToRegion(45000)))
  );
  const [economy, setEconomy] = useState(() =>
    getDefaultEconomyDisplay('ICE_PETROL', convertMpgUsToRegion)
  );
  const [economyEdited, setEconomyEdited] = useState(false);
  const [horsepower, setHorsepower] = useState('180');
  const [formError, setFormError] = useState('');

  // Reset form defaults cleanly each time modal opens
  useEffect(() => {
    if (open) {
      setFormError('');
      setEconomyEdited(false);
      setPurchasePrice(String(Math.round(convertUsdToRegion(24000))));
      setOdometer(String(Math.round(convertMilesToRegion(45000))));
      setEconomy(getDefaultEconomyDisplay(powertrainType, convertMpgUsToRegion));
    }
  }, [open]);

  const closeDialogProgrammatically = (dialogEl) => {
    if (!dialogEl) return;
    if (!dialogEl.isConnected) {
      programmaticCloseCountRef.current = 0;
      try {
        if (typeof dialogEl.close === 'function' && dialogEl.open) {
          dialogEl.close();
        }
      } catch {
        // Safe guard on detached dialog
      }
      return;
    }
    if (typeof dialogEl.close !== 'function' || !dialogEl.open) return;
    const isNativeDialog =
      typeof HTMLDialogElement !== 'undefined' && dialogEl instanceof HTMLDialogElement;
    if (isNativeDialog) {
      programmaticCloseCountRef.current += 1;
    }
    try {
      dialogEl.close();
    } catch {
      if (isNativeDialog && programmaticCloseCountRef.current > 0) {
        programmaticCloseCountRef.current -= 1;
      }
    }
  };

  // Sync open prop with native dialog.showModal() / dialog.close()
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const dialogEl = dialogRef.current;
    if (!dialogEl) return undefined;

    if (open) {
      if (typeof dialogEl.showModal === 'function' && !dialogEl.open) {
        try {
          dialogEl.showModal();
        } catch {
          // Safe guard in mock DOM or already-open state
        }
      }
    } else {
      closeDialogProgrammatically(dialogEl);
    }

    return () => {
      closeDialogProgrammatically(dialogEl);
    };
  }, [open]);

  // Listen for native 'close' event (fired by closedby="any" backdrop click, Esc, or native close)
  useEffect(() => {
    const dialogEl = dialogRef.current;
    if (!dialogEl || typeof dialogEl.addEventListener !== 'function') return undefined;

    const handleNativeClose = () => {
      if (programmaticCloseCountRef.current > 0) {
        programmaticCloseCountRef.current -= 1;
        return;
      }
      if (!openRef.current) return;
      onCloseRef.current?.();
    };

    dialogEl.addEventListener('close', handleNativeClose);
    return () => {
      if (typeof dialogEl.removeEventListener === 'function') {
        dialogEl.removeEventListener('close', handleNativeClose);
      }
    };
  }, []);

  // Coordinate bounding-box light-dismiss fallback ONLY when closedBy is not natively supported
  useEffect(() => {
    if (!open || typeof document === 'undefined' || typeof HTMLDialogElement === 'undefined') {
      return undefined;
    }
    if ('closedBy' in HTMLDialogElement.prototype) {
      return undefined;
    }

    const dialogEl = dialogRef.current;
    if (!dialogEl || typeof dialogEl.addEventListener !== 'function') return undefined;

    let pressedOutside = false;

    const handlePointerDown = (event) => {
      if (event.target !== dialogEl || typeof dialogEl.getBoundingClientRect !== 'function') {
        pressedOutside = false;
        return;
      }
      pressedOutside = isOutsideRect(
        event.clientX,
        event.clientY,
        dialogEl.getBoundingClientRect()
      );
    };

    const handlePointerUp = (event) => {
      if (
        pressedOutside &&
        event.target === dialogEl &&
        typeof dialogEl.getBoundingClientRect === 'function' &&
        isOutsideRect(event.clientX, event.clientY, dialogEl.getBoundingClientRect())
      ) {
        onCloseRef.current?.();
      }
      pressedOutside = false;
    };

    dialogEl.addEventListener('pointerdown', handlePointerDown);
    dialogEl.addEventListener('pointerup', handlePointerUp);
    return () => {
      if (typeof dialogEl.removeEventListener === 'function') {
        dialogEl.removeEventListener('pointerdown', handlePointerDown);
        dialogEl.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [open]);

  const handlePowertrainChange = (nextPt) => {
    setPowertrainType(nextPt);
    if (!economyEdited) {
      setEconomy(getDefaultEconomyDisplay(nextPt, convertMpgUsToRegion));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanBrand = brand.trim();
    const cleanModel = modelName.trim();
    if (!cleanBrand || !cleanModel) {
      setFormError('Please enter both a Brand and a Model Name.');
      return;
    }

    const parsedYear = Math.round(
      Math.min(2035, Math.max(1950, Number(year) || 2021))
    );
    const isEv = powertrainType === 'EV';
    const rawPriceLocal = Math.max(0, Number(String(purchasePrice).replace(/[^0-9.]/g, '')) || 0);
    const purchasePriceUsd = Math.round(convertRegionToUsd(rawPriceLocal));
    const rawOdoLocal = Math.max(0, Number(String(odometer).replace(/[^0-9.]/g, '')) || 0);
    const defaultOdometerMiles = Math.round(convertRegionToMiles(rawOdoLocal));
    const rawEconomyLocal = Math.max(1, Number.parseFloat(economy) || (isEv ? 29 : 32));
    const mpgUs = convertRegionToMpgUs(rawEconomyLocal, isEv);
    const powerHp = Math.round(
      Math.max(20, Math.min(2000, Number(String(horsepower).replace(/[^0-9.]/g, '')) || (isEv ? 240 : 180)))
    );

    const createdVehicle = garage.addCustomVehicle({
      brand: cleanBrand,
      modelName: cleanModel,
      year: parsedYear,
      powertrainType,
      bodyType: bodyStyle,
      isEv,
      purchasePriceUsd,
      defaultOdometerMiles,
      mpgUs,
      powerHp,
    });

    if (createdVehicle) {
      onCreated?.(createdVehicle);
    }

    setBrand('');
    setModelName('');
    setFormError('');
    closeDialogProgrammatically(dialogRef.current);
    onClose?.();
  };

  const isEvSelected = powertrainType === 'EV';
  const economySuffix = isEvSelected ? evEfficiencyUnit : efficiencyUnit;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="m-auto w-[min(94vw,38rem)] max-h-[90dvh] rounded-2xl border border-border dark:border-zinc-800 bg-surface dark:bg-[#121215] p-0 shadow-2xl text-ink dark:text-zinc-100 overflow-y-auto print:hidden"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 bg-surface/95 dark:bg-[#121215]/95 backdrop-blur border-b border-border/80 dark:border-zinc-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F7F7F4] dark:bg-emerald-950/60 border border-border/80 dark:border-emerald-800/50 flex items-center justify-center text-[#183D22] dark:text-emerald-400 shrink-0">
            <Car className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-sans text-base sm:text-lg font-bold tracking-tight text-ink dark:text-zinc-50 truncate"
            >
              Add Custom Vehicle to Garage
            </h2>
            <p className="font-sans text-xs text-muted dark:text-zinc-400 truncate">
              Calibrate quote checks, listing deals, and service sinking funds for any car.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onClose?.()}
          aria-label="Close modal"
          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-muted dark:text-zinc-400 hover:text-ink dark:hover:text-zinc-100 hover:bg-surface-subtle dark:hover:bg-zinc-900 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        {formError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-800/50 bg-rose-50/80 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs font-sans font-medium text-rose-800 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor={brandId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Brand
            </label>
            <input
              id={brandId}
              type="text"
              value={brand}
              onChange={(e) => {
                setBrand(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder="e.g., Volkswagen"
              required
              className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={modelId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Model Name
            </label>
            <input
              id={modelId}
              type="text"
              value={modelName}
              onChange={(e) => {
                setModelName(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder="e.g., Passat Alltrack 2.0 TDI"
              required
              className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={yearId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Model Year
            </label>
            <input
              id={yearId}
              type="text"
              inputMode="numeric"
              value={year}
              onChange={(e) => setYear(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              placeholder="2021"
              className="min-h-[44px] w-full rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-mono text-sm tabular-nums text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={powertrainId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Powertrain Type
            </label>
            <select
              id={powertrainId}
              value={powertrainType}
              onChange={(e) => handlePowertrainChange(e.target.value)}
              className="min-h-[44px] w-full cursor-pointer rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm font-medium text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
            >
              {POWERTRAIN_CHOICES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={bodyStyleId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Body Style
            </label>
            <select
              id={bodyStyleId}
              value={bodyStyle}
              onChange={(e) => setBodyStyle(e.target.value)}
              className="min-h-[44px] w-full cursor-pointer rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3 py-2 font-sans text-sm font-medium text-ink dark:text-zinc-100 focus:border-[#183D22] dark:focus:border-emerald-500 focus:outline-none"
            >
              {BODY_STYLE_CHOICES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={priceId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Purchase Price
            </label>
            <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
              <span className="mr-1.5 font-mono text-sm font-semibold text-muted dark:text-zinc-400">
                {currencySymbol}
              </span>
              <input
                id={priceId}
                type="text"
                inputMode="numeric"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full bg-transparent font-mono text-sm font-medium tabular-nums text-ink dark:text-zinc-100 outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={odometerId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Current Odometer
            </label>
            <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
              <input
                id={odometerId}
                type="text"
                inputMode="numeric"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full bg-transparent font-mono text-sm font-medium tabular-nums text-ink dark:text-zinc-100 outline-none"
              />
              <span className="ml-2 shrink-0 font-sans text-xs text-muted dark:text-zinc-400">
                {distanceUnit}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={economyId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Fuel Economy / Energy
            </label>
            <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
              <input
                id={economyId}
                type="text"
                inputMode="decimal"
                value={economy}
                onChange={(e) => {
                  setEconomyEdited(true);
                  setEconomy(e.target.value.replace(/[^0-9.]/g, ''));
                }}
                className="w-full bg-transparent font-mono text-sm font-medium tabular-nums text-ink dark:text-zinc-100 outline-none"
              />
              <span className="ml-2 shrink-0 font-sans text-xs text-muted dark:text-zinc-400">
                {economySuffix}
              </span>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor={hpId}
              className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400"
            >
              Horsepower
            </label>
            <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-3">
              <input
                id={hpId}
                type="text"
                inputMode="numeric"
                value={horsepower}
                onChange={(e) => setHorsepower(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full bg-transparent font-mono text-sm font-medium tabular-nums text-ink dark:text-zinc-100 outline-none"
              />
              <span className="ml-2 shrink-0 font-sans text-xs text-muted dark:text-zinc-400">
                HP
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-border/80 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => onClose?.()}
            className="min-h-[44px] rounded-xl border border-border-strong bg-surface dark:bg-zinc-900 px-4 py-2 font-sans text-xs sm:text-sm font-medium text-body dark:text-zinc-300 hover:bg-surface-subtle dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#183D22] hover:bg-[#122E19] dark:bg-emerald-700 dark:hover:bg-emerald-600 px-5 py-2 font-sans text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Save Custom Vehicle</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
