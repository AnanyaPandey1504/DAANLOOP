import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { label, type StockRow } from './operations-api';

export function QueryContent<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.isPending) return <p role="status">Loading…</p>;
  if (query.isError) return <div className="portal-error" role="alert">{query.error.message} <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>Retry</Button></div>;
  return children(query.data);
}

export function ActionError({ error }: { error: Error | null }) {
  return error ? <p className="portal-error" role="alert">{error.message}</p> : null;
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return <div><h1 className="portal-title">{title}</h1>{children && <p className="mt-2 text-pine-body">{children}</p>}</div>;
}

export function InventoryTable({ rows, staff = false }: { rows: Pick<StockRow, 'category' | 'available'>[]; staff?: boolean }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-max text-left text-sm">
    <thead className="border-b border-frost text-frost-muted"><tr>
      <th className="p-2" scope="col">Category</th><th className="p-2" scope="col">Available</th>
      {staff && <><th className="p-2" scope="col">Reserved</th><th className="p-2" scope="col">Picked up</th><th className="p-2" scope="col">In transit</th><th className="p-2" scope="col">Delivered</th><th className="p-2" scope="col">Missing</th></>}
    </tr></thead>
    <tbody className="divide-y divide-frost">{rows.map((row) => {
      const counts = row as StockRow;
      return <tr key={row.category}><th scope="row" className="p-2 font-semibold capitalize">{label(row.category)}</th><td className="p-2 font-mono">{row.available}</td>
        {staff && <><td className="p-2 font-mono">{counts.reserved}</td><td className="p-2 font-mono">{counts.pickedUp}</td><td className="p-2 font-mono">{counts.inTransit}</td><td className="p-2 font-mono">{counts.delivered}</td><td className="p-2 font-mono">{counts.missing}</td></>}
      </tr>;
    })}</tbody>
  </table></div>;
}
