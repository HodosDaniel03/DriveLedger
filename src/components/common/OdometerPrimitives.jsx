import React, { useState, useEffect, useRef, useId } from 'react';
import { ArrowRight, ChevronDown, Info, X } from 'lucide-react';

export function Card({ className = '', interactive = false, children, ...props }) {
  const isInteractive = Boolean(interactive || props.onClick);
  return (
    <section
      data-interactive={isInteractive ? 'true' : undefined}
      className={`cq-card w-full max-w-full min-w-0 rounded-2xl border border-border/80 bg-surface p-5 sm:p-6 shadow-card dark:bg-[#121215] dark:border-zinc-800/90 dark:shadow-none ${
        isInteractive
          ? 'cursor-pointer transition-[transform,box-shadow,border-color] duration-200 ease-out motion-reduce:transition-none sm:hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 sm:hover:shadow-card-hover hover:border-border-strong dark:hover:border-zinc-700'
          : ''
      } ${className}`}
      {...props}
    >
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, className = '', as: HeadingTag = 'h1' }) {
  return (
    <header className={`mb-6 max-w-2xl ${className}`}>
      <HeadingTag className="font-sans text-balance text-h1 font-bold tracking-tight text-ink dark:text-zinc-50">
        {title}
      </HeadingTag>
      {subtitle && (
        <p className="mt-2 max-w-[62ch] font-sans text-pretty text-sm sm:text-base leading-relaxed text-body dark:text-zinc-400">
          {subtitle}
        </p>
      )}
    </header>
  );
}

const PILL_STYLES = {
  good: 'bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/40',
  warn: 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-400 border border-amber-200/80 dark:border-amber-800/40',
  risk: 'bg-rose-50/80 dark:bg-rose-950/30 text-rose-800 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800/40',
  neutral: 'bg-surface-subtle dark:bg-zinc-800/70 text-body dark:text-zinc-300 border border-border/80 dark:border-zinc-700/60',
  brand: 'bg-primary-600 text-white border border-primary-700 dark:bg-emerald-700 dark:border-emerald-600 dark:text-white',
};

function extractNodeText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join('');
  if (node && typeof node === 'object' && node.props) {
    return extractNodeText(node.props.children);
  }
  return '';
}

export function Pill({ tone = 'neutral', children, className = '' }) {
  const normalizedText = extractNodeText(children)
    .replace(/^[●•\s]+/, '')
    .trim()
    .toLowerCase();
  // TODO(M2): Remove once M2 guards ObdEstimator.jsx:1299 with liveVerdict.tone !== 'good'
  if (normalizedText === 'normal / sensor fault likely') {
    return null;
  }
  return (
    <span
      className={`inline-flex min-h-[22px] shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] leading-snug font-sans font-medium whitespace-nowrap transition-colors duration-150 ${PILL_STYLES[tone] || PILL_STYLES.neutral} ${className}`}
    >
      {children}
    </span>
  );
}

export function RangeSlider({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
  minLabel,
  maxLabel,
  className = '',
}) {
  const clamped = Math.min(max, Math.max(min, Number(value) || min));
  const fill = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="font-sans text-xs sm:text-sm font-medium text-body dark:text-zinc-300">
          {label}
        </label>
        <span className="font-mono text-sm sm:text-base font-semibold text-ink dark:text-zinc-50 tabular-nums">
          {display}
        </span>
      </div>
      <div className="flex min-h-[36px] items-center">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          onChange={(e) => onChange(Number(e.target.value))}
          className="odo-range telemetry-slider"
          style={{ '--fill': `${fill}%` }}
        />
      </div>
      {(minLabel || maxLabel) && (
        <div className="mt-0.5 flex justify-between text-xs tabular-nums text-faint font-sans">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}
    </div>
  );
}

export function Segmented({ label, value, options, onChange, className = '' }) {
  return (
    <fieldset className={`w-full max-w-full min-w-0 [min-inline-size:0] ${className}`}>
      {label && <legend className="mb-2 font-sans text-xs sm:text-sm font-medium text-body dark:text-zinc-300">{label}</legend>}
      <div
        className="w-full min-w-0 grid gap-1 rounded-xl bg-surface-subtle dark:bg-zinc-900 p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={`min-h-[44px] min-w-0 flex flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center font-sans text-xs sm:text-sm leading-tight font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:focus-visible:outline-emerald-400 ${
                active
                  ? 'bg-surface text-ink font-semibold shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <span className="max-w-full leading-snug">{o.label}</span>
              {o.hint && (
                <span
                  className={`mt-0.5 text-[10px] sm:text-[11px] font-normal tabular-nums font-sans max-w-full leading-tight ${
                    active ? 'text-primary-700 dark:text-emerald-400 font-medium' : 'text-faint'
                  }`}
                >
                  {o.hint}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SelectField({ label, value, options, onChange, id, disabled = false, className = '' }) {
  return (
    <div className={`min-w-0 w-full ${className}`}>
      {label && (
        <label htmlFor={id} className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-[44px] w-full cursor-pointer truncate rounded-xl border border-border-strong bg-surface py-2 px-3 font-sans text-base sm:text-sm font-medium text-ink transition-colors duration-150 hover:border-ink/40 focus-visible:border-primary-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600 dark:bg-zinc-900 dark:border-border-strong dark:text-zinc-100 dark:hover:border-zinc-500 dark:focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} className="dark:bg-zinc-900 dark:text-zinc-100">
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function FormattedNumericInput({
  id,
  value,
  min = 0,
  max,
  onChangeValue,
  prefix = '',
  unitLabel = '',
  className = '',
  inputClassName = 'w-24 text-right bg-transparent outline-none font-mono font-semibold tabular-nums text-ink dark:text-zinc-50',
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const numericValue = Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0;
  const formattedValue = numericValue.toLocaleString('en-US');

  return (
    <div
      className={`dl-focus-group inline-flex min-h-[38px] items-center gap-1.5 bg-surface-subtle dark:bg-zinc-900 px-2.5 py-1 rounded-lg border border-border-strong dark:border-border-strong focus-within:border-[#183D22] focus-within:ring-2 focus-within:ring-[#183D22]/15 dark:focus-within:border-emerald-500 transition-colors ${className}`}
    >
      {prefix && (
        <span className="font-mono text-sm sm:text-base font-semibold text-muted dark:text-zinc-400 select-none">
          {prefix}
        </span>
      )}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        value={focused ? draft : formattedValue}
        onFocus={() => {
          setFocused(true);
          setDraft(String(numericValue));
        }}
        onBlur={() => {
          setFocused(false);
          setDraft('');
        }}
        onChange={(e) => {
          const raw = e.target.value;
          const cleaned = raw.replace(/[^0-9]/g, '');
          setDraft(raw);
          if (cleaned === '') return;
          let parsed = Math.max(min, Number(cleaned) || 0);
          if (typeof max === 'number') {
            parsed = Math.min(max, parsed);
          }
          onChangeValue(parsed);
        }}
        className={inputClassName}
      />
      {unitLabel && (
        <span className="font-sans text-[11px] font-medium text-muted dark:text-zinc-400 select-none shrink-0">
          {unitLabel}
        </span>
      )}
    </div>
  );
}

export function NumberField({ label, value, decimals = 0, suffix = '', onCommit, min = 0, id, className = '' }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? (Number.isFinite(value) ? (decimals > 0 ? value.toFixed(decimals) : String(Math.round(value))) : '');
  return (
    <div className={`min-w-0 w-full ${className}`}>
      {label && (
        <label htmlFor={id} className="mb-1.5 block font-sans text-xs font-medium text-muted dark:text-zinc-400">
          {label}
        </label>
      )}
      <div className="dl-focus-group flex min-h-[44px] items-center rounded-xl border border-border-strong bg-surface px-3 transition-colors duration-150 focus-within:border-primary-600 focus-within:ring-2 focus-within:ring-primary-600/10 dark:bg-zinc-900 dark:border-border-strong dark:focus-within:border-emerald-500">
        <input
          id={id}
          inputMode="decimal"
          value={shown}
          onFocus={() => setDraft(decimals > 0 ? value.toFixed(decimals) : String(Math.round(value)))}
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const n = Number.parseFloat(text);
            if (Number.isFinite(n) && n >= min) onCommit(n);
          }}
          className="w-full min-w-0 bg-transparent text-base sm:text-sm font-medium tabular-nums font-mono text-ink dark:text-zinc-100 outline-none"
        />
        {suffix && <span className="ml-2 shrink-0 font-sans text-xs text-muted dark:text-zinc-400">{suffix}</span>}
      </div>
    </div>
  );
}

export function Collapse({ open, id, children, className = '', searchable = false, onBeforeMatch }) {
  const containerRef = useRef(null);
  const supportsUntilFound =
    typeof HTMLElement !== 'undefined' && 'onbeforematch' in HTMLElement.prototype;
  const useUntilFound = Boolean(searchable && !open && supportsUntilFound);

  useEffect(() => {
    const el =
      containerRef.current ||
      (id && typeof document !== 'undefined' && typeof document.getElementById === 'function'
        ? document.getElementById(id)
        : null);
    if (!searchable || !el || typeof el.addEventListener !== 'function') return undefined;
    if (!supportsUntilFound) {
      if (el.hasAttribute && el.hasAttribute('hidden')) {
        el.removeAttribute('hidden');
      }
      return undefined;
    }
    const handleBeforeMatch = () => {
      if (typeof onBeforeMatch === 'function') {
        onBeforeMatch();
      }
    };
    el.addEventListener('beforematch', handleBeforeMatch);
    return () => {
      if (typeof el.removeEventListener === 'function') {
        el.removeEventListener('beforematch', handleBeforeMatch);
      }
    };
  }, [id, searchable, supportsUntilFound, onBeforeMatch]);

  return (
    <div
      ref={containerRef}
      id={id}
      {...(useUntilFound ? { hidden: 'until-found' } : {})}
      className={`transition-[max-height,opacity] duration-200 ease-out motion-reduce:transition-none overflow-hidden ${
        searchable && !supportsUntilFound
          ? 'max-h-none opacity-100'
          : open
            ? 'max-h-[1600px] opacity-100'
            : useUntilFound
              ? ''
              : 'max-h-0 opacity-0 pointer-events-none'
      } ${className}`}
    >
      <div className="pt-2">{children}</div>
    </div>
  );
}

function isOutsidePanelRect(clientX, clientY, panelEl) {
  if (!panelEl || typeof panelEl.getBoundingClientRect !== 'function' || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
    return true;
  }
  const rect = panelEl.getBoundingClientRect();
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

export function Drawer({
  open = false,
  onClose,
  id,
  title,
  ariaLabel,
  placement = 'right',
  keepMounted = false,
  className = '',
  children,
}) {
  const generatedId = useId();
  const dialogId = id || `drawer-${generatedId.replace(/:/g, '')}`;
  const titleId = `${dialogId}-title`;
  const dialogRef = useRef(null);
  const panelRef = useRef(null);
  const programmaticCloseCountRef = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;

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

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const dialogEl =
      dialogRef.current ||
      (typeof document.getElementById === 'function' ? document.getElementById(dialogId) : null);
    if (!dialogEl) return undefined;

    if (open) {
      if (typeof dialogEl.showModal === 'function' && !dialogEl.open) {
        try {
          dialogEl.showModal();
        } catch {
          // Safe guard if already open or in headless environment
        }
      }
    } else {
      closeDialogProgrammatically(dialogEl);
    }
    return () => {
      closeDialogProgrammatically(dialogEl);
    };
  }, [open, dialogId]);

  // Light-dismiss for full-viewport <dialog> overlays (supplements closedby="any" Esc/back-gesture)
  useEffect(() => {
    if (!open || typeof document === 'undefined' || typeof HTMLDialogElement === 'undefined') {
      return undefined;
    }

    const dialogEl =
      dialogRef.current ||
      (typeof document.getElementById === 'function' ? document.getElementById(dialogId) : null);
    if (!dialogEl || typeof dialogEl.addEventListener !== 'function') return undefined;

    let pressedOutside = false;
    let suppressNextClick = false;

    const handlePointerDown = (event) => {
      pressedOutside =
        event.target === dialogEl &&
        isOutsidePanelRect(event.clientX, event.clientY, panelRef.current);
      suppressNextClick = !pressedOutside;
    };

    const handlePointerUp = (event) => {
      if (
        pressedOutside &&
        event.target === dialogEl &&
        isOutsidePanelRect(event.clientX, event.clientY, panelRef.current)
      ) {
        suppressNextClick = true;
        if (typeof onClose === 'function') onClose();
      }
      pressedOutside = false;
    };

    const handleDialogClick = (event) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      if (
        event.target === dialogEl &&
        !Number.isFinite(event.clientX) &&
        typeof onClose === 'function'
      ) {
        onClose();
      }
    };

    dialogEl.addEventListener('pointerdown', handlePointerDown);
    dialogEl.addEventListener('pointerup', handlePointerUp);
    dialogEl.addEventListener('click', handleDialogClick);
    return () => {
      if (typeof dialogEl.removeEventListener === 'function') {
        dialogEl.removeEventListener('pointerdown', handlePointerDown);
        dialogEl.removeEventListener('pointerup', handlePointerUp);
        dialogEl.removeEventListener('click', handleDialogClick);
      }
    };
  }, [open, dialogId, onClose]);

  if (!open && !keepMounted) {
    programmaticCloseCountRef.current = 0;
    return null;
  }

  const isBottom = placement === 'bottom';

  return (
    <dialog
      ref={dialogRef}
      id={dialogId}
      closedby="any"
      aria-labelledby={title ? titleId : undefined}
      aria-label={!title ? ariaLabel || 'Drawer panel' : undefined}
      onClose={() => {
        if (programmaticCloseCountRef.current > 0) {
          programmaticCloseCountRef.current -= 1;
          return;
        }
        if (!openRef.current) return;
        if (typeof onClose === 'function') onClose();
      }}
      className={`${isBottom ? 'dl-bottom-sheet-dialog' : 'dl-drawer-dialog'} ${className}`}
    >
      <div
        ref={panelRef}
        className={
          isBottom
            ? 'w-full max-w-2xl max-h-[88dvh] rounded-t-2xl bg-surface dark:bg-[#121215] border-t border-x border-border dark:border-zinc-800 shadow-xl overflow-y-auto p-5 safe-area-bottom'
            : 'ml-auto w-[min(23rem,88dvw)] h-[100dvh] bg-surface dark:bg-[#121215] border-l border-border dark:border-zinc-800 shadow-xl overflow-y-auto p-4 sm:p-5 safe-area-bottom'
        }
      >
        {title && (
          <div className="flex items-center justify-between gap-3 pb-3.5 mb-4 border-b border-border dark:border-zinc-800">
            <h2 id={titleId} className="font-sans text-base font-semibold tracking-tight text-ink dark:text-zinc-50">
              {title}
            </h2>
            <button
              type="button"
              onClick={() => onClose && onClose()}
              aria-label="Close panel"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-surface-subtle dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors"
            >
              <X aria-hidden="true" className="w-4 h-4" />
            </button>
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}

export function BottomSheet(props) {
  return <Drawer placement="bottom" {...props} />;
}

export function PartnerCard({ text, cta, href, badge = 'Partner link', className = '' }) {
  const cleanCta = typeof cta === 'string' ? cta.replace(/\s*→\s*$/, '').trim() : cta;
  return (
    <aside className={`rounded-xl border border-border bg-surface-subtle p-4 dark:bg-zinc-900 dark:border-zinc-800 ${className}`}>
      <span className="bg-surface dark:bg-zinc-800 text-muted dark:text-zinc-300 border border-border dark:border-zinc-700/60 px-2 py-0.5 text-[11px] font-sans font-medium rounded-md inline-block mb-2">
        {badge}
      </span>
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center font-sans font-bold text-xs text-muted dark:bg-zinc-800 dark:text-zinc-400 shrink-0">
          PL
        </div>
        <p className="font-sans text-ink text-xs font-medium leading-relaxed dark:text-zinc-200">
          {text}
        </p>
      </div>
      <a
        href={href}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="w-full min-h-[40px] text-center mt-3 py-2 bg-surface shadow-sm rounded-lg font-sans text-xs font-semibold text-ink hover:bg-surface-subtle border border-border-strong transition-colors duration-150 inline-flex items-center justify-center gap-1.5 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:border-zinc-700"
      >
        <span>{cleanCta}</span>
        <ArrowRight aria-hidden="true" className="w-4 h-4 text-primary-600 dark:text-emerald-400" />
      </a>
    </aside>
  );
}

export function RadialScoreGauge({
  score = 72,
  size = 144,
  inverted = false,
  variant = 'reliability',
  className = '',
}) {
  const clamped = Math.min(100, Math.max(0, Math.round(score)));
  const isValueVariant = variant === 'value';
  const goodMin = isValueVariant ? 75 : 72;
  const fairMin = isValueVariant ? 60 : 48;
  const tone = clamped >= goodMin ? 'good' : clamped >= fairMin ? 'fair' : 'poor';
  const color = tone === 'good' ? '#10B981' : tone === 'fair' ? '#F59E0B' : '#F04438';
  const trackColor = inverted
    ? 'rgba(255, 255, 255, 0.14)'
    : tone === 'good'
    ? '#E8F7EE'
    : tone === 'fair'
    ? '#FFF3C4'
    : '#FDE3E1';
  const toneLabel = isValueVariant
    ? tone === 'good'
      ? 'Good Value'
      : tone === 'fair'
      ? 'Fair Value'
      : 'Needs Attention'
    : tone === 'good'
    ? 'Strong Health'
    : tone === 'fair'
    ? 'Service Soon'
    : 'High Risk';
  const toneBg = inverted
    ? tone === 'good'
      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
      : tone === 'fair'
      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
      : 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
    : tone === 'good'
    ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40'
    : tone === 'fair'
    ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40'
    : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/40';

  const strokeWidth = 11;
  const radius = (120 - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className={`relative flex items-center justify-center shrink-0 ${className}`} style={{ width: size, height: size }}>
      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={radius} fill="none" stroke={trackColor} className={inverted ? '' : 'dark:stroke-zinc-800'} strokeWidth={strokeWidth} />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="flex items-baseline">
          <span className={`text-metric-l font-bold font-mono tracking-tight tabular-nums ${inverted ? 'text-white' : 'text-ink dark:text-zinc-50'}`}>{clamped}</span>
          <span className={`text-small font-medium font-mono tabular-nums ${inverted ? 'text-white/65' : 'text-muted dark:text-zinc-400'}`}>/100</span>
        </div>
        <span className={`${toneBg} px-2 py-0.5 text-[11px] font-sans font-medium rounded-md mt-0.5 whitespace-nowrap`}>
          {toneLabel}
        </span>
      </div>
    </div>
  );
}

export function SeverityGauge({ severity = 'MODERATE', size = 144, className = '' }) {
  const str = String(severity || 'MODERATE').toUpperCase();
  const isCritical = str.includes('CRITICAL');
  const isModerate = str.includes('MODERATE') || str.includes('HIGH');
  const tier = isCritical ? 'critical' : isModerate ? 'moderate' : 'low';

  const label = isCritical ? 'Critical' : isModerate ? 'Moderate' : 'Low';
  const badgeClass =
    isCritical
      ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/40'
      : isModerate
      ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40'
      : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40';

  return (
    <div className={`relative flex items-center justify-center shrink-0 ${className}`} style={{ width: size, height: size }}>
      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 120 120">
        <circle
          cx="60" cy="60" r="48" fill="none"
          stroke={tier === 'low' ? '#12A150' : '#E4E8EE'}
          className={tier === 'low' ? '' : 'dark:stroke-zinc-800'}
          strokeWidth="11"
          strokeDasharray="80 220"
          strokeDashoffset="0"
          strokeLinecap="round"
        />
        <circle
          cx="60" cy="60" r="48" fill="none"
          stroke={tier === 'moderate' ? '#F2B705' : '#E4E8EE'}
          className={tier === 'moderate' ? '' : 'dark:stroke-zinc-800'}
          strokeWidth="11"
          strokeDasharray="80 220"
          strokeDashoffset="-100"
          strokeLinecap="round"
        />
        <circle
          cx="60" cy="60" r="48" fill="none"
          stroke={tier === 'critical' ? '#F04438' : '#E4E8EE'}
          className={tier === 'critical' ? '' : 'dark:stroke-zinc-800'}
          strokeWidth="11"
          strokeDasharray="80 220"
          strokeDashoffset="-200"
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-sans text-metric-l font-bold text-ink dark:text-zinc-50 tracking-tight capitalize leading-none">{label}</span>
        <span className={`${badgeClass} px-2 py-0.5 text-[11px] font-sans font-medium rounded-md mt-1.5`}>
          Severity
        </span>
      </div>
    </div>
  );
}

export function RiskBadge({ level = 'low', label, className = '' }) {
  const normalized = String(level).toLowerCase();
  const isCritical = normalized.includes('crit');
  const isModerate = normalized.includes('mod') || normalized.includes('warn') || normalized.includes('med');
  const isNeutral = normalized.includes('neutral');

  const toneClass = isCritical
    ? 'bg-rose-50/80 dark:bg-rose-950/30 text-rose-800 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800/40'
    : isModerate
    ? 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-400 border border-amber-200/80 dark:border-amber-800/40'
    : isNeutral
    ? 'bg-surface-subtle dark:bg-zinc-800/80 text-body dark:text-zinc-300 border border-border/80 dark:border-zinc-700/60'
    : 'bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/40';

  const defaultText = isCritical
    ? 'Critical'
    : isModerate
    ? 'Moderate'
    : 'Low';

  return (
    <span
      className={`inline-flex min-h-[22px] shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] leading-snug font-sans font-medium tracking-tight ${toneClass} ${className}`}
    >
      <span>{label || defaultText}</span>
    </span>
  );
}

export function TldrVerdictBox({
  title = 'TL;DR Verdict',
  subtitle = 'Key telemetry signals at a glance (zero fluff)',
  badge = 'Quick Verdict',
  facts = [],
  className = '',
}) {
  return (
    <div
      data-testid="tldr-verdict-box"
      className={`cq-card rounded-2xl border border-border/80 bg-surface dark:bg-[#121215] dark:border-zinc-800 p-4 sm:p-5 shadow-card ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/70 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <h3 className="font-sans text-xs sm:text-sm font-semibold tracking-tight text-ink dark:text-zinc-50">
            {title}
          </h3>
          {badge && (
            <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/40 px-2 py-0.5 text-[11px] font-sans font-medium">
              {badge}
            </span>
          )}
        </div>
        <span className="text-xs font-sans text-muted dark:text-zinc-400">
          {subtitle}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border/70 dark:divide-zinc-800 pt-3">
        {facts.map((fact, idx) => (
          <div
            key={idx}
            className="min-w-0 py-3 first:pt-0 last:pb-0 md:py-0 md:px-4 md:first:pl-0 md:last:pr-0 flex flex-col justify-between"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1 min-w-0">
                <span className="text-xs font-sans text-muted dark:text-zinc-400 font-medium truncate">
                  {fact.label}
                </span>
                {fact.badge}
              </div>
              <div className="font-sans text-base sm:text-lg font-bold tabular-nums text-ink dark:text-zinc-50 leading-snug truncate">
                {fact.value}
              </div>
            </div>
            {fact.subtext && (
              <p className="mt-1.5 text-xs text-muted dark:text-zinc-400 leading-relaxed font-sans line-clamp-2">
                {fact.subtext}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function InfoTooltip({ term, explanation, label, content, className = '' }) {
  const [open, setOpen] = useState(false);
  const resolvedTitle = term || label;
  const resolvedBody = explanation || content;
  return (
    <span className={`relative inline-flex items-center align-middle ${className}`}>
      <button
        type="button"
        aria-label={`Explanation for ${resolvedTitle || 'metric'}`}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex items-center justify-center w-5 h-5 rounded-full text-muted hover:text-ink dark:text-zinc-400 dark:hover:text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:focus-visible:outline-emerald-400 transition-colors cursor-help"
      >
        <Info aria-hidden="true" className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="fixed left-4 right-4 bottom-20 sm:absolute sm:inset-auto sm:bottom-full sm:left-1/2 sm:-translate-x-1/2 sm:mb-2 sm:w-72 p-3 rounded-xl bg-zinc-900 dark:bg-zinc-800 text-white text-xs font-sans font-normal leading-relaxed shadow-xl border border-zinc-700 z-50 pointer-events-none whitespace-normal text-left"
        >
          {resolvedTitle && <strong className="block font-semibold text-emerald-400 mb-1">{resolvedTitle}</strong>}
          <span className="text-zinc-200">{resolvedBody}</span>
        </span>
      )}
    </span>
  );
}

export function MobileStickySummaryBar({
  primaryLabel,
  label,
  primaryValue,
  secondaryText,
  secondaryValue,
  actionLabel = 'Details ↑',
  onAction,
  badge,
  badgeText,
}) {
  const resolvedLabel = primaryLabel || label;
  const resolvedSecondary = secondaryText || secondaryValue;
  return (
    <div
      data-testid="mobile-sticky-summary-bar"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-border dark:border-zinc-800 bg-surface/95 dark:bg-zinc-950/95 backdrop-blur-md px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] shadow-lg flex items-center justify-between gap-3 safe-area-x"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-sans text-muted dark:text-zinc-400 font-medium truncate">
            {resolvedLabel}
          </span>
          {badge || (badgeText && (
            <span className="rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/50 px-1.5 py-0.5 text-[10px] font-sans font-semibold shrink-0">
              {badgeText}
            </span>
          ))}
        </div>
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="font-mono text-base font-bold tabular-nums text-ink dark:text-zinc-50 truncate">
            {primaryValue}
          </span>
          {resolvedSecondary && (
            <span className="font-sans text-xs text-muted dark:text-zinc-400 truncate">
              {resolvedSecondary}
            </span>
          )}
        </div>
      </div>
      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="min-h-[44px] shrink-0 rounded-xl bg-[#183D22] hover:bg-primary-700 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white px-4 py-2 font-sans text-xs font-semibold transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
