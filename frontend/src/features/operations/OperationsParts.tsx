import { useEffect, useState, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { API_BASE_URL } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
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

export function formatRelativeAge(iso?: string): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function DonationPhoto({ donationId }: { donationId: string }) {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let objectUrl = '';
    const token = authProvider.getAccessToken();
    setLoading(true);
    setError('');
    void fetch(API_BASE_URL + '/volunteers/donations/' + encodeURIComponent(donationId) + '/photo', {
      signal: controller.signal,
      headers: token && ((!token.startsWith('local-demo-') && !token.startsWith('local-session-')) || API_BASE_URL === '/v1') ? { Authorization: 'Bearer ' + token } : {},
    }).then(async (response) => {
      if (!response.ok) throw new Error('Photo unavailable.');
      let imageResponse = response;
      if (response.headers.get('content-type')?.includes('json')) {
        const data = await response.json();
        imageResponse = await fetch(data.data.photoUrl, { signal: controller.signal });
      }
      if (!imageResponse.ok || !imageResponse.headers.get('content-type')?.startsWith('image/')) throw new Error('Photo unavailable.');
      const blob = await imageResponse.blob();
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setSource(objectUrl);
    }).catch(() => { if (!controller.signal.aborted) setError('Photo unavailable.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [donationId, open]);

  return <div className="space-y-2">
    <Button variant="secondary" size="sm" aria-expanded={open} onClick={() => { setSource(''); setOpen(!open); }}>{open ? 'Hide photo' : 'View photo'}</Button>
    {open && loading && <p role="status">Loading photo…</p>}
    {open && error && <p role="alert" className="text-berry">{error}</p>}
    {open && source && <img className="max-h-56 max-w-full rounded-lg" src={source} alt="Clothing in this donation" />}
  </div>;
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
