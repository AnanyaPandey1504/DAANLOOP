import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { AlertCircle, Check, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CLOTHING_CATEGORIES } from '@/lib/constants';
import { label, type StockRow } from './operations-api';

export function categoryName(category: string) {
  const key = category === 'WINTER_JACKETS' ? 'jackets' : category.toLowerCase();
  return CLOTHING_CATEGORIES.find((item) => item.value === key)?.label ?? label(category);
}

export function itemSummary(items: { category: string; quantity: number }[]) {
  return items.map((item) => `${categoryName(item.category)} × ${item.quantity}`).join(', ');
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
      <div role="status" aria-label="Loading" className="space-y-3">
        {Array.from({ length: skeletonRows }, (_, index) => (
          <div key={index} className="portal-skeleton h-12" />
        ))}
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

export function PageTitle({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className="portal-workspace-head">
      <h1 className="portal-workspace-title">{title}</h1>
      {actions}
    </header>
  );
}

export function KpiCard({ label, value, warning }: { label: string; value: number; warning?: boolean }) {
  return (
    <div className="portal-kpi" data-tone={warning ? 'warm' : undefined}>
      <span className="portal-kpi-label">{label}</span>
      <p className="portal-kpi-value">{value}</p>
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

export function EmptyState({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm text-[#59716f]">
      <p>{title}</p>
      {action}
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
        <caption className="pb-3 text-left font-semibold text-[#214b43]">
          Total available: {rows.reduce((sum, row) => sum + row.available, 0)}
        </caption>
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
