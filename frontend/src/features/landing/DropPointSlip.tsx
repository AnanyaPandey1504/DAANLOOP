import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Camera, MapPin, QrCode, ShieldCheck } from 'lucide-react';
import { DROP_LOCATIONS } from '@/lib/constants';
import { Badge } from '@/components/ui/Badge';
import type { LocationId } from '@/types/donation';

const BIN_SNAPSHOT: Record<
  LocationId,
  { pendingDrops: number; nextPickup: string; items: { label: string; count: number }[] }
> = {
  'LOC-01': {
    pendingDrops: 7,
    nextPickup: 'Today, 18:30',
    items: [
      { label: 'Sweaters', count: 9 },
      { label: 'Jeans', count: 12 },
      { label: 'Blankets', count: 4 },
    ],
  },
  'LOC-02': {
    pendingDrops: 5,
    nextPickup: 'Today, 19:00',
    items: [
      { label: 'Jackets', count: 6 },
      { label: 'Shirts', count: 11 },
      { label: 'Trousers', count: 5 },
    ],
  },
  'LOC-03': {
    pendingDrops: 4,
    nextPickup: 'Tomorrow, 09:00',
    items: [
      { label: 'Blankets', count: 7 },
      { label: 'Shawls', count: 5 },
      { label: "Kids' Wear", count: 8 },
    ],
  },
};

export function DropPointSlip() {
  const [selectedId, setSelectedId] = useState<LocationId>('LOC-01');
  const location = DROP_LOCATIONS.find((l) => l.locationId === selectedId) ?? DROP_LOCATIONS[0];
  const snapshot = BIN_SNAPSHOT[selectedId];

  return (
    <div className="rounded-2xl border border-frost bg-surface shadow-frost overflow-hidden">
      {/* Classic alpine spruce woven tag header */}
      <div className="border-b border-dashed border-white/20 bg-pine px-5 py-4 text-white">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300" aria-hidden="true" />
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/80">
              Winter Drop-Point Tag
            </span>
          </div>
          <span className="rounded-md bg-white/10 px-2.5 py-0.5 font-mono text-xs font-medium text-amber-200">
            {location.locationId}
          </span>
        </div>

        {/* Interactive location switch */}
        <div
          className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-black/25 p-1"
          role="tablist"
          aria-label="Campus drop locations"
        >
          {DROP_LOCATIONS.map((loc) => {
            const active = loc.locationId === selectedId;
            return (
              <button
                key={loc.locationId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedId(loc.locationId)}
                className={`rounded-lg px-2.5 py-2 text-left transition-all ${
                  active
                    ? 'bg-surface text-pine shadow-sm'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div className="font-mono text-[10px] opacity-70">{loc.locationId}</div>
                <div className="truncate text-xs font-semibold">{loc.locationName}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tag interior with subtle wool-weave backdrop */}
      <div className="bg-wool-weave p-5">
        <div className="rounded-xl border border-frost bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-pine">
                {location.locationName}
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-pine-body">
                <MapPin className="h-4 w-4 shrink-0 text-berry" />
                {location.landmark}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-frost bg-snow text-pine">
              <QrCode className="h-7 w-7" />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-y border-frost py-3">
            <Badge tone="amber">{snapshot.pendingDrops} drops awaiting batch</Badge>
            <Badge tone="neutral">Next pickup: {snapshot.nextPickup}</Badge>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-frost-muted">
              <span className="font-medium text-pine-body">Declared in current bin</span>
              <span className="font-mono text-[11px]">Unverified until pickup</span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2.5">
              {snapshot.items.map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-frost bg-snow px-3 py-2.5"
                >
                  <div className="font-mono text-lg font-semibold text-pine">{item.count}</div>
                  <div className="text-xs font-medium text-pine-body">{item.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-pine-soft/80 px-3.5 py-2.5 text-xs text-pine">
            <span className="flex items-center gap-1.5 font-medium">
              <Camera className="h-3.5 w-3.5 shrink-0" />
              Photo required · EXIF stripped
            </span>
            <span className="flex items-center gap-1 font-semibold text-verified">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              Zero PII
            </span>
          </div>

          <Link
            to={`/donate/${location.qrReference}`}
            className="mt-4 flex w-full items-center justify-between rounded-xl bg-berry px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-berry-hover"
          >
            <span>Start anonymous drop at {location.locationId}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
