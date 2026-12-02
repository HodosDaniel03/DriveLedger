import React, { useState, useEffect } from 'react';
import { FileText, Plus } from 'lucide-react';
import CommunityInvoiceModal, { loadCommunityInvoices } from './CommunityInvoiceModal';
import { RiskBadge } from '../common/OdometerPrimitives';
import { useUnits } from '../../context/UnitContext';

export const REVIEWS = [
  {
    id: 'bench-focus-ecoblue-wetbelt',
    name: 'Independent Ford Specialist · EU Benchmark',
    role: 'Independent Specialist Benchmark',
    vehicle: 'Ford Focus 2.0 EcoBlue',
    assembly: 'Timing Belt / Wet Belt & Water Pump',
    amountPaid: 1080,
    benchmarkAvgUsd: 1380,
    odometerMiles: 68400,
    isBenchmarkSample: true,
    review:
      'Oil-bath timing belt, hydraulic tensioner, water pump, sump removal, oil pickup strainer cleaning, and fresh WSS-M2C950-A 0W-30 oil completed in 5.8 flat-rate hours versus franchise package pricing.',
  },
  {
    id: 'bench-bmw-320d-zf8hp',
    name: 'ZF ProTech Specialist · EU Benchmark',
    role: 'Independent Specialist Benchmark',
    vehicle: 'BMW 320d (B47 G20)',
    assembly: 'ZF 8HP50 Automatic Transmission Fluid & Filter Pan',
    amountPaid: 620,
    benchmarkAvgUsd: 980,
    odometerMiles: 61500,
    isBenchmarkSample: true,
    review:
      'Genuine ZF polymer pan with integrated suction filter, mechatronic sealing sleeve, new aluminum pan bolts, and 7 liters of ZF LifeguardFluid 8 with thermal adaptation fill procedure (2.5 labor hours).',
  },
  {
    id: 'bench-vw-golf-dsg-dmf',
    name: 'VAG Drivetrain Specialist · UK Benchmark',
    role: 'Independent Specialist Benchmark',
    vehicle: 'VW Golf 2.0 TDI',
    assembly: 'Dual-Mass Flywheel & Wet DSG Service',
    amountPaid: 1490,
    benchmarkAvgUsd: 2150,
    odometerMiles: 94200,
    isBenchmarkSample: true,
    review:
      'OE LuK dual-mass flywheel replacement, crankshaft rear main seal inspection, subframe alignment hardware, and 6-liter DQ250/DQ381 wet-clutch transmission fluid and filter service (6.2 labor hours).',
  },
  {
    id: 'bench-audi-a4-walnut-pcv',
    name: 'German Marque Specialist · EU Benchmark',
    role: 'Independent Specialist Benchmark',
    vehicle: 'Audi A4 2.0 TFSI (Petrol)',
    assembly: 'GDI Intake Valve Walnut Blasting & PCV Separator',
    amountPaid: 590,
    benchmarkAvgUsd: 1120,
    odometerMiles: 76000,
    isBenchmarkSample: true,
    review:
      'Intake manifold removal, closed-port walnut shell media blasting on all intake valves to resolve cold-start P0300 misfires, updated OEM oil separator (PCV) assembly, and manifold runner gaskets (3.5 labor hours).',
  },
  {
    id: 'bench-camry-hybrid-inverter-ecvt',
    name: 'Hybrid Powertrain Shop · US Benchmark',
    role: 'Independent Hybrid Benchmark',
    vehicle: 'Toyota Camry Hybrid 2.5L (Hybrid)',
    assembly: 'Inverter Coolant, e-CVT Fluid & Iridium Spark Plugs',
    amountPaid: 490,
    benchmarkAvgUsd: 860,
    odometerMiles: 98500,
    isBenchmarkSample: true,
    review:
      '100,000-mile preventative package covering Toyota WS e-CVT transaxle drain-and-fill, Super Long Life Coolant (SLLC) inverter loop exchange, HV battery fan filter cleaning, and OEM Denso iridium plugs.',
  },
  {
    id: 'bench-tesla-model3-control-arms',
    name: 'EV Chassis & Alignment Center · US Benchmark',
    role: 'Independent EV Benchmark',
    vehicle: 'Tesla Model 3 Long Range AWD (EV)',
    assembly: 'Front Upper Control Arms & 4-Wheel EV Alignment',
    amountPaid: 640,
    benchmarkAvgUsd: 1280,
    odometerMiles: 54200,
    isBenchmarkSample: true,
    review:
      'Pair of revised sealed forged-aluminum front upper control arms to eliminate ball-joint creaking, plus 4-wheel laser camber/toe calibration to prevent inner tire shoulder wear under high curb weight.',
  },
  {
    id: 'bench-f150-ecoboost-cam-phasers',
    name: 'Independent Truck Powertrain Shop · US Benchmark',
    role: 'Independent Specialist Benchmark',
    vehicle: 'Ford F-150 3.5L EcoBoost (Petrol)',
    assembly: 'VCT Cam Phasers, Timing Chains & Water Pump',
    amountPaid: 2450,
    benchmarkAvgUsd: 3900,
    odometerMiles: 88600,
    isBenchmarkSample: true,
    review:
      'Updated HL3Z intake/exhaust VCT cam phaser sprockets, primary timing chains, hydraulic tensioners, internal water pump, valve cover seals, and coolant refill across 10.5 flat-rate labor hours.',
  },
  {
    id: 'bench-vw-id4-heatpump-brakes',
    name: 'EV Thermal & Brake Specialist · UK Benchmark',
    role: 'Independent EV Benchmark',
    vehicle: 'VW ID.4 Pro 77 kWh (EV)',
    assembly: 'Heat Pump Coolant, Reducer Oil & Brake Slide Service',
    amountPaid: 540,
    benchmarkAvgUsd: 1020,
    odometerMiles: 51800,
    isBenchmarkSample: true,
    review:
      'Single-speed reduction gearbox oil flush, low-conductivity thermal loop inspection, front brake caliper slide lubrication, and rotor surface de-glazing caused by heavy regenerative braking use.',
  },
];

export default function ReviewsSection({
  communityInvoices: externalInvoices,
  onOpenInvoiceModal,
  onInvoiceSubmitted,
  embedded = false,
}) {
  const { formatCurrency, formatDistance } = useUnits();
  const [localInvoices, setLocalInvoices] = useState(() => loadCommunityInvoices());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setLocalInvoices(loadCommunityInvoices());
  }, [externalInvoices]);

  const activeCommunityInvoices = externalInvoices !== undefined ? externalInvoices : localInvoices;
  const allReviews = [...activeCommunityInvoices, ...REVIEWS];
  const visibleReviews = embedded && !showAll ? allReviews.slice(0, 4) : allReviews;

  const handleOpenModal = () => {
    if (onOpenInvoiceModal) {
      onOpenInvoiceModal();
    } else {
      setIsModalOpen(true);
    }
  };

  const handleLocalInvoiceSubmitted = (newEntry) => {
    const refreshed = loadCommunityInvoices();
    setLocalInvoices(refreshed);
    if (onInvoiceSubmitted) {
      onInvoiceSubmitted(newEntry);
    }
  };

  return (
    <section className={embedded ? '' : 'mb-10'}>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
        <div>
          <h3 className="text-h3 font-sans font-semibold tracking-tight text-ink dark:text-zinc-50">
            Independent vs. Dealership Repair Cost Case Studies
          </h3>
          <p className="text-xs sm:text-sm font-sans text-muted dark:text-zinc-400 mt-1">
            Itemized flat-rate labor hours and OE parts benchmarks comparing specialist workshops against franchised service desks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {activeCommunityInvoices.length > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/40 text-[11px] font-sans font-medium">
              <span className="font-mono tabular-nums">{activeCommunityInvoices.length}</span> saved locally
            </span>
          )}
          <button
            type="button"
            onClick={handleOpenModal}
            className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-sans font-semibold bg-surface-subtle dark:bg-zinc-800 hover:bg-canvas dark:hover:bg-zinc-700 text-[#183D22] dark:text-emerald-300 border border-border dark:border-zinc-700 transition-colors"
          >
            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Compare Workshop Quote</span>
          </button>
        </div>
      </div>

      {allReviews.length === 0 ? (
        <div className="p-8 rounded-xl bg-surface-subtle/60 dark:bg-zinc-900/50 border border-border/80 dark:border-zinc-800 text-center max-w-2xl mx-auto">
          <div className="w-10 h-10 rounded-xl bg-surface dark:bg-zinc-800 border border-border dark:border-zinc-700 flex items-center justify-center text-primary-600 dark:text-emerald-400 mx-auto mb-3">
            <FileText aria-hidden="true" className="w-5 h-5" />
          </div>
          <h4 className="text-base font-semibold text-ink dark:text-zinc-100 mb-1.5">
            Compare a workshop quote against regional benchmarks
          </h4>
          <p className="text-xs sm:text-sm text-body dark:text-zinc-300 leading-relaxed mb-5">
            Evaluate parts and labor quotes locally in your browser with zero sign-up required.
          </p>
          <button
            type="button"
            onClick={handleOpenModal}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-sans font-semibold bg-[#183D22] hover:bg-[#122E19] text-white transition-colors"
          >
            <Plus aria-hidden="true" className="w-4 h-4" />
            <span>Compare &amp; Save a Repair Quote</span>
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleReviews.map((rev) => (
              <article
                key={rev.id}
                className="cq-card p-5 rounded-xl bg-surface-subtle/70 dark:bg-zinc-900/60 border border-border/80 dark:border-zinc-800 flex flex-col justify-between min-w-0"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-sans font-semibold text-emerald-700 dark:text-emerald-400">
                      {rev.benchmarkAvgUsd && rev.amountPaid
                        ? `Saves ${formatCurrency(Math.max(0, rev.benchmarkAvgUsd - rev.amountPaid))} vs ${formatCurrency(rev.benchmarkAvgUsd)} dealer avg`
                        : rev.savingsText}
                    </span>
                    {rev.isCommunitySubmission || rev.isBenchmarkSample ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface dark:bg-zinc-800 text-ink dark:text-zinc-200 border border-border/80 dark:border-zinc-700 text-[11px] font-mono tabular-nums font-semibold shrink-0">
                        {formatCurrency(Number(rev.amountPaid || 0))} specialist est.
                      </span>
                    ) : (
                      <RiskBadge level="low" label="Saved Note" />
                    )}
                  </div>

                  {rev.assembly && (
                    <div className="mb-2 text-xs font-sans font-semibold text-ink dark:text-zinc-100 truncate">
                      {rev.assembly}
                    </div>
                  )}

                  <p className="text-xs font-sans text-body dark:text-zinc-300 leading-relaxed mb-4">
                    {rev.review}
                  </p>
                </div>

                <div className="pt-3 border-t border-border/70 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs font-sans min-w-0">
                  <div className="min-w-0 truncate">
                    <span className="font-semibold text-ink dark:text-zinc-200">{rev.vehicle}</span>
                    <span className="text-muted dark:text-zinc-400"> · {rev.name.split('·')[0].trim()}</span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-muted dark:text-zinc-400 shrink-0">
                    {rev.odometerMiles ? formatDistance(rev.odometerMiles) : rev.verifiedOdometer}
                  </span>
                </div>
              </article>
            ))}
          </div>

          {embedded && allReviews.length > 4 && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg text-xs font-sans font-semibold text-primary-600 dark:text-emerald-400 hover:underline transition-colors"
              >
                {showAll ? 'Show Fewer Case Studies' : `View All ${allReviews.length} Repair Benchmarks`}
              </button>
            </div>
          )}
        </>
      )}

      {!onOpenInvoiceModal && (
        <CommunityInvoiceModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onInvoiceSubmitted={handleLocalInvoiceSubmitted}
        />
      )}
    </section>
  );
}
