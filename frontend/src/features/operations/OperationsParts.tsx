import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { AlertCircle, Check, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { WinterElement } from '@/features/landing/WinterElement';
import { label, type StockRow } from './operations-api';

export function QueryContent<T>({
  query,
  children,
  skeletonRows = 3,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  skeletonRows?: number;
}) {
  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading workspace data" className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="portal-skeleton h-24" />
          ))}
        </div>
        <div className="space-y-3">
          {Array.from({ length: skeletonRows }).map((_, index) => (
            <div key={index} className="portal-skeleton h-20" />
          ))}
        </div>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5c2c3] bg-[#fceeee] px-5 py-4 text-sm text-[#8d2327]"
        role="alert"
      >
        <span className="inline-flex items-center gap-2 font-medium">
          <AlertCircle size={17} aria-hidden="true" />
          {query.error.message}
        </span>
        <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
          <RefreshCw size={14} aria-hidden="true" /> Retry
        </Button>
      </div>
    );
  }
  return children(query.data);
}

export function ActionError({ error }: { error: Error | null }) {
  return error ? (
    <p
      className="flex items-center gap-2 rounded-xl border border-[#e5c2c3] bg-[#fceeee] px-3.5 py-2.5 text-sm font-medium text-[#8d2327]"
      role="alert"
    >
      <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
      <span>{error.message}</span>
    </p>
  ) : null;
}

export function PageTitle({
  title,
  accent,
  eyebrow,
  children,
  actions,
}: {
  title: string;
  accent?: string;
  eyebrow?: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="portal-hero-eyebrow mb-1">{eyebrow}</p>}
        <h1 className="portal-hero-title">
          {title}
          {accent && <em className="portal-script">{accent}</em>}
        </h1>
        {children && <p className="portal-hero-desc">{children}</p>}
      </div>
      {actions && <div className="portal-hero-actions">{actions}</div>}
    </div>
  );
}

export function PortalHero({
  eyebrow,
  title,
  accent,
  description,
  glyph,
  actions,
}: {
  eyebrow: string;
  title: string;
  accent?: string;
  description: string;
  glyph?: 'mittens' | 'family' | 'children' | 'cottage' | 'village' | 'scarf';
  actions?: ReactNode;
}) {
  return (
    <section className="portal-hero">
      {glyph && <WinterElement character={glyph} className="portal-hero-glyph" />}
      <div className="portal-hero-grid">
        <div>
          <p className="portal-hero-eyebrow">{eyebrow}</p>
          <h1 className="portal-hero-title">
            {title}
            {accent && <em className="portal-script">{accent}</em>}
          </h1>
          <p className="portal-hero-desc">{description}</p>
        </div>
        {actions && <div className="portal-hero-actions">{actions}</div>}
      </div>
    </section>
  );
}

export function KpiCard({
  label: title,
  value,
  hint,
  icon,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon?: ReactNode;
  tone?: 'default' | 'warm' | 'verified';
  onClick?: () => void;
}) {
  const inner = (
    <>
      <div className="flex items-center justify-between gap-2 text-[#5d7670]">
        <span className="text-xs font-semibold tracking-wide text-[#4f6963]">{title}</span>
        {icon && <span className="shrink-0 opacity-85">{icon}</span>}
      </div>
      <div>
        <p className="portal-kpi-value">{value}</p>
        {hint && <p className="mt-1 text-xs text-[#5d7670]">{hint}</p>}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="portal-kpi" data-tone={tone}>
        {inner}
      </button>
    );
  }
  return (
    <div className="portal-kpi" data-tone={tone}>
      {inner}
    </div>
  );
}

export function StepTrack({
  steps,
  currentIndex,
  issueIndex,
}: {
  steps: string[];
  currentIndex: number;
  issueIndex?: number;
}) {
  return (
    <ol className="portal-steps" aria-label="Workflow progress">
      {steps.map((step, index) => {
        const state =
          issueIndex === index
            ? 'issue'
            : index < currentIndex
              ? 'done'
              : index === currentIndex
                ? 'current'
                : 'upcoming';
        return (
          <li key={step} className="portal-step" data-state={state}>
            {state === 'done' && <Check size={12} strokeWidth={2.5} aria-hidden="true" />}
            {step}
          </li>
        );
      })}
    </ol>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#c7dcdd] bg-[#f7fbfb] px-6 py-10 text-center">
      {icon && (
        <div className="mb-3 grid h-11 w-11 place-items-center rounded-xl border border-[#d6e5e4] bg-white text-[#3c6c58]">
          {icon}
        </div>
      )}
      <h3 className="font-display text-lg font-medium text-[#1b423a]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#5d7670]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function InventoryTable({
  rows,
  staff = false,
}: {
  rows: Pick<StockRow, 'category' | 'available'>[];
  staff?: boolean;
}) {
  const maxAvailable = Math.max(1, ...rows.map((r) => r.available));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm">
        <thead className="border-b border-[#d9e7e8] text-xs font-semibold text-[#5d7670]">
          <tr>
            <th className="px-3 py-2.5" scope="col">Category</th>
            <th className="px-3 py-2.5" scope="col">Available</th>
            {staff && (
              <>
                <th className="px-3 py-2.5" scope="col">Reserved</th>
                <th className="px-3 py-2.5" scope="col">Picked up</th>
                <th className="px-3 py-2.5" scope="col">In transit</th>
                <th className="px-3 py-2.5" scope="col">Delivered</th>
                <th className="px-3 py-2.5" scope="col">Missing</th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#e6f0f0]">
          {rows.map((row) => {
            const counts = row as StockRow;
            const total = staff
              ? counts.available + counts.reserved + counts.pickedUp + counts.inTransit + counts.delivered + counts.missing
              : row.available;
            return (
              <tr key={row.category} className={`transition-colors hover:bg-[#f5fafa] ${total === 0 ? 'opacity-60' : ''}`}>
                <th scope="row" className="px-3 py-3 font-semibold capitalize text-[#1b423a]">
                  {label(row.category)}
                </th>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 font-mono font-semibold tabular-nums text-[#0f6b5d]">{row.available}</span>
                    <div className="portal-meter-track hidden w-24 sm:block">
                      <div
                        className="portal-meter-fill"
                        style={{ width: `${Math.round((row.available / maxAvailable) * 100)}%` }}
                      />
                    </div>
                  </div>
                </td>
                {staff && (
                  <>
                    <td className="px-3 py-3 font-mono tabular-nums text-[#3d5a53]">{counts.reserved}</td>
                    <td className="px-3 py-3 font-mono tabular-nums text-[#3d5a53]">{counts.pickedUp}</td>
                    <td className="px-3 py-3 font-mono tabular-nums text-[#9b6a1f]">{counts.inTransit}</td>
                    <td className="px-3 py-3 font-mono tabular-nums text-[#0f6b5d]">{counts.delivered}</td>
                    <td className={`px-3 py-3 font-mono tabular-nums ${counts.missing > 0 ? 'font-semibold text-[#9b2226]' : 'text-[#5d7670]'}`}>
                      {counts.missing}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
