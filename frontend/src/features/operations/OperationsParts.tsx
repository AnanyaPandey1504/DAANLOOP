import { useRef, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { AlertCircle, Check, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { label, type StockRow } from './operations-api';

gsap.registerPlugin(useGSAP);

/**
 * Subtle staggered GSAP cascade reveal for classic dashboard panels.
 * Animates exclusively transform (y) and opacity, and respects prefers-reduced-motion.
 */
export function usePortalReveal(deps: readonly unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const targets = ref.current?.querySelectorAll('[data-reveal]');
        if (!targets?.length) return;
        gsap.fromTo(
          targets,
          { y: 12, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.42,
            stagger: 0.04,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          },
        );
      });
      return () => mm.revert();
    },
    { scope: ref, dependencies: [...deps] },
  );
  return ref;
}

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
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="portal-skeleton h-28" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="portal-skeleton h-56 lg:col-span-8" />
          <div className="portal-skeleton h-56 lg:col-span-4" />
        </div>
        <div className="space-y-3">
          {Array.from({ length: skeletonRows }).map((_, index) => (
            <div key={index} className="portal-skeleton h-16" />
          ))}
        </div>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6c6c4] bg-[#f9eceb] px-5 py-4 text-sm text-[#8e2e2b]"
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
      className="flex items-center gap-2 rounded-lg border border-[#e6c6c4] bg-[#f9eceb] px-3.5 py-2.5 text-sm font-medium text-[#8e2e2b]"
      role="alert"
    >
      <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
      <span>{error.message}</span>
    </p>
  ) : null;
}

export function PageTitle({
  title,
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
    <header className="portal-workspace-head" data-reveal>
      <div className="min-w-0 max-w-5xl">
        <h1 className="portal-workspace-title">{title}</h1>
        {children && <p className="portal-workspace-desc">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/**
 * Clean architectural v4 dashboard header (replaces legacy watermark hero cards).
 * Kept exported as PortalHero for clean compatibility across portal routes.
 */
export function PortalHero({
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  accent?: string;
  description: string;
  glyph?: 'mittens' | 'family' | 'children' | 'cottage' | 'village' | 'scarf';
  actions?: ReactNode;
}) {
  return (
    <header className="portal-workspace-head" data-reveal>
      <div className="min-w-0 max-w-5xl">
        <h1 className="portal-workspace-title">{title}</h1>
        <p className="portal-workspace-desc">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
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
      <div className="flex items-center justify-between gap-2">
        <span className="portal-kpi-label">{title}</span>
        {icon && (
          <span
            className={
              tone === 'warm'
                ? 'text-[#92533d]'
                : tone === 'verified'
                  ? 'text-[#28584a]'
                  : 'text-[#59716f]'
            }
          >
            {icon}
          </span>
        )}
      </div>
      <div>
        <p className="portal-kpi-value">{value}</p>
        {hint && <p className="mt-1.5 text-xs text-[#59716f]">{hint}</p>}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="portal-kpi" data-tone={tone} data-reveal>
        {inner}
      </button>
    );
  }
  return (
    <div className="portal-kpi" data-tone={tone} data-reveal>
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
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#c8d9dc] bg-[#f7fbfb] px-6 py-9 text-center">
      {icon && (
        <div className="mb-3 grid h-10 w-10 place-items-center rounded-lg border border-[#dce6e8] bg-white text-[#28584a]">
          {icon}
        </div>
      )}
      <h3 className="text-[15px] font-semibold text-[#214b43]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#59716f]">{description}</p>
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
        <thead className="border-y border-[#dce6e8] bg-[#f4f8f9] text-xs font-semibold text-[#59716f]">
          <tr>
            <th className="px-3.5 py-2.5" scope="col">Category</th>
            <th className="px-3.5 py-2.5" scope="col">Available</th>
            {staff && (
              <>
                <th className="px-3.5 py-2.5 text-right" scope="col">Reserved</th>
                <th className="px-3.5 py-2.5 text-right" scope="col">Picked up</th>
                <th className="px-3.5 py-2.5 text-right" scope="col">In transit</th>
                <th className="px-3.5 py-2.5 text-right" scope="col">Delivered</th>
                <th className="px-3.5 py-2.5 text-right" scope="col">Missing</th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#e8f0f2]">
          {rows.map((row) => {
            const counts = row as StockRow;
            const total = staff
              ? counts.available + counts.reserved + counts.pickedUp + counts.inTransit + counts.delivered + counts.missing
              : row.available;
            return (
              <tr key={row.category} className={`transition-colors hover:bg-[#f7fbfb] ${total === 0 ? 'opacity-55' : ''}`}>
                <th scope="row" className="px-3.5 py-3 font-medium capitalize text-[#214b43]">
                  {label(row.category)}
                </th>
                <td className="px-3.5 py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 font-mono font-semibold tabular-nums text-[#28584a]">{row.available}</span>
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
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums text-[#3f5956]">{counts.reserved}</td>
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums text-[#3f5956]">{counts.pickedUp}</td>
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums text-[#92533d]">{counts.inTransit}</td>
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums text-[#1e6b5b]">{counts.delivered}</td>
                    <td className={`px-3.5 py-3 text-right font-mono tabular-nums ${counts.missing > 0 ? 'font-semibold text-[#8e2e2b]' : 'text-[#59716f]'}`}>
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
