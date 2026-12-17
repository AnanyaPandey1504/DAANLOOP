import { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Package,
  ShieldCheck,
  Truck,
} from 'lucide-react';

const STAGES = [
  {
    step: '01',
    title: 'Scan & drop',
    actor: 'Anonymous Donor',
    icon: Camera,
    summary: 'Scan the bin QR code, pick garment counts, and take one photograph.',
    detail:
      'Your location locks automatically from the physical bin QR code. No account, name, or phone number is collected—you receive a Donation ID and a one-time private tracking token.',
    statusPill: 'PENDING_COLLECTION',
    boundary: false,
  },
  {
    step: '02',
    title: 'Batch collect',
    actor: 'Campus Volunteer',
    icon: Package,
    summary: 'Volunteers group waiting drops by hostel bin and collect in one trip.',
    detail:
      'Instead of handling isolated trips, volunteers review aggregated category totals and photos per drop point, claim a location batch, and confirm physical pickup.',
    statusPill: 'COLLECTED',
    boundary: false,
  },
  {
    step: '03',
    title: 'Physical verify',
    actor: 'Campus Volunteer',
    icon: ClipboardCheck,
    summary: 'Volunteers inspect actual garments—only usable pieces enter live stock.',
    detail:
      'Declared counts are compared against physically usable items. Damaged or unsuitable clothing is excluded and recorded in the audit log, ensuring NGOs never see inflated inventory.',
    statusPill: 'VERIFIED',
    boundary: true,
  },
  {
    step: '04',
    title: 'Atomic reserve',
    actor: 'Partner NGO → Admin',
    icon: ShieldCheck,
    summary: 'NGOs request verified items; admin approval reserves stock atomically.',
    detail:
      'Transactional database checks prevent two NGOs from claiming the same garments simultaneously. Cancelled requests release reserved items cleanly back to available stock.',
    statusPill: 'RESERVED',
    boundary: false,
  },
  {
    step: '05',
    title: 'Deliver & confirm',
    actor: 'Volunteer → Partner NGO',
    icon: Truck,
    summary: 'Volunteer dispatches bundles and the NGO confirms physical receipt.',
    detail:
      'Delivery confirmation deducts in-transit stock exactly once, completes the NGO request, and closes the chain of custody with a timestamped staff audit entry.',
    statusPill: 'DELIVERED',
    boundary: false,
  },
];

export function LifecycleStepper() {
  const [activeIndex, setActiveIndex] = useState(2); // Highlight Physical Verification boundary by default
  const current = STAGES[activeIndex];
  const ActiveIcon = current.icon;

  return (
    <div className="mt-10">
      {/* Interactive step rail */}
      <div
        className="grid gap-3 md:grid-cols-5"
        role="tablist"
        aria-label="Donation chain of custody stages"
      >
        {STAGES.map((stage, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={stage.step}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveIndex(idx)}
              className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                isActive
                  ? 'border-pine bg-pine text-white shadow-frost'
                  : 'border-frost bg-snow text-pine hover:border-pine/40 hover:bg-surface'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span
                    className={`font-mono text-xs font-semibold ${
                      isActive ? 'text-amber-200' : 'text-berry'
                    }`}
                  >
                    {stage.step}
                  </span>
                  {stage.boundary && (
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                        isActive
                          ? 'bg-white/15 text-amber-200'
                          : 'bg-verified-soft text-verified'
                      }`}
                    >
                      Trust Gate
                    </span>
                  )}
                </div>
                <h3 className="mt-2.5 font-display text-lg font-semibold leading-snug">
                  {stage.title}
                </h3>
                <p
                  className={`mt-1.5 text-sm leading-relaxed ${
                    isActive ? 'text-white/80' : 'text-pine-body'
                  }`}
                >
                  {stage.summary}
                </p>
              </div>
              <p
                className={`mt-4 border-t pt-2.5 font-mono text-[11px] ${
                  isActive
                    ? 'border-white/15 text-white/70'
                    : 'border-frost text-frost-muted'
                }`}
              >
                {stage.actor}
              </p>
            </button>
          );
        })}
      </div>

      {/* Focused detail reader panel for effortless readability */}
      <div className="mt-5 rounded-2xl border border-frost bg-snow p-6 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-pine text-amber-200">
              <ActiveIcon className="h-5 w-5" />
            </div>
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-berry">
                  STEP {current.step}
                </span>
                <span className="text-frost">·</span>
                <span className="text-sm font-medium text-frost-muted">{current.actor}</span>
              </div>
              <h3 className="mt-1 font-display text-2xl font-semibold text-pine">
                {current.title}
              </h3>
              <p className="mt-2 text-base leading-relaxed text-pine-body">{current.detail}</p>
            </div>
          </div>

          <div className="shrink-0 sm:text-right">
            <span className="block font-mono text-[11px] uppercase tracking-wider text-frost-muted">
              System State
            </span>
            <span className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-frost bg-surface px-3 py-1 font-mono text-xs font-semibold text-pine">
              <CheckCircle2 className="h-3.5 w-3.5 text-verified" />
              {current.statusPill}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
