import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Package, PlusCircle, Truck } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { DROP_LOCATIONS } from '@/lib/constants';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import {
  ActionError,
  EmptyState,
  PortalHero,
  QueryContent,
  StepTrack,
  usePortalReveal,
} from './OperationsParts';
import { label, useStaffAction, useStaffQuery, type Delivery, type StockRow } from './operations-api';

const formatCategory = (category: string) => label(category === 'WINTER_JACKETS' ? 'jackets' : category);
const toRequestCategory = (category: string) =>
  category === 'jackets' ? 'WINTER_JACKETS' : category.toUpperCase();

export function NgoInventoryPage() {
  const inventory = useStaffQuery<Pick<StockRow, 'category' | 'available'>[]>('/ngos/inventory');
  const revealRef = usePortalReveal([inventory.isSuccess]);

  return (
    <div ref={revealRef} className="space-y-6">
      <PortalHero
        title="Available verified stock"
        description="Every garment shown below has been physically inspected by campus volunteers and cleared for NGO distribution."
        actions={
          <Link to="/ngo/requests/new">
            <Button variant="pine" size="sm">
              <PlusCircle size={15} aria-hidden="true" /> New stock request
            </Button>
          </Link>
        }
      />

      <section className="portal-card space-y-5" data-reveal>
        <QueryContent query={inventory}>
          {(rows) => {
            const available = rows.filter((row) => row.available > 0);
            const total = available.reduce((sum, r) => sum + r.available, 0);
            const max = Math.max(1, ...available.map((r) => r.available));

            if (!available.length) {
              return (
                <EmptyState
                  icon={<Package size={22} />}
                  title="No verified stock available right now"
                  description="As soon as volunteers collect and verify campus donations, usable quantities appear here."
                  action={
                    <Link to="/ngo">
                      <Button variant="secondary" size="sm">Back to overview</Button>
                    </Link>
                  }
                />
              );
            }

            return (
              <>
                <p className="text-sm text-[#59716f]">
                  <strong className="font-mono text-base font-semibold text-[#28584a]">{total}</strong> verified garments ready across{' '}
                  <strong className="text-[#214b43]">{available.length}</strong> categories
                </p>
                <div className="divide-y divide-[#ebf2f3] rounded-xl border border-[#dce6e8]">
                  {available.map((row) => (
                    <div
                      key={row.category}
                      className="grid items-center gap-4 px-4 py-3.5 sm:grid-cols-[12rem_1fr_auto]"
                    >
                      <span className="font-semibold capitalize text-[#214b43]">
                        {formatCategory(row.category)}
                      </span>
                      <div className="flex items-center gap-3">
                        <div className="portal-meter-track h-2.5">
                          <div
                            className="portal-meter-fill"
                            style={{ width: `${Math.round((row.available / max) * 100)}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-mono font-semibold tabular-nums text-[#28584a]">
                          {row.available}
                        </span>
                      </div>
                      <Link
                        to={`/ngo/requests/new?category=${encodeURIComponent(toRequestCategory(row.category))}`}
                      >
                        <Button variant="secondary" size="sm">
                          Request <ArrowRight size={14} />
                        </Button>
                      </Link>
                    </div>
                  ))}
                </div>
              </>
            );
          }}
        </QueryContent>
      </section>
    </div>
  );
}

export function NgoDeliveriesPage() {
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  const cursor = pages[pages.length - 1];
  const query = useQuery({
    queryKey: ['operations', '/ngos/deliveries', cursor],
    queryFn: ({ signal }) =>
      apiFetch<{ data: Delivery[]; meta?: { nextToken?: string } }>(
        '/ngos/deliveries?limit=20' + (cursor ? '&nextToken=' + encodeURIComponent(cursor) : ''),
        { signal, token: authProvider.getAccessToken(), envelope: true },
      ),
    retry: false,
    refetchOnMount: 'always',
  });
  const revealRef = usePortalReveal([query.isSuccess, cursor]);

  return (
    <div ref={revealRef} className="space-y-6">
      <PortalHero
        title="Partner deliveries"
        description="Track every approved shipment from campus storage to handover, confirm received quantities, or record discrepancies."
        actions={
          <Link to="/ngo/requests">
            <Button variant="secondary" size="sm">View my requests</Button>
          </Link>
        }
      />

      <QueryContent query={query}>
        {({ data: deliveries, meta }) => (
          <>
            {deliveries.length ? (
              <div className="space-y-4" data-reveal>
                {deliveries.map((delivery) => (
                  <DeliveryCard key={delivery.id} delivery={delivery} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<Truck size={22} />}
                title="No deliveries assigned yet"
                description="Once an admin approves your stock request and assigns a volunteer, shipment tracking appears here."
                action={
                  <Link to="/ngo/requests/new">
                    <Button variant="pine" size="sm">Create stock request</Button>
                  </Link>
                }
              />
            )}
            {(pages.length > 1 || meta?.nextToken) && (
              <div className="flex items-center justify-between">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={pages.length === 1}
                  onClick={() => setPages(pages.slice(0, -1))}
                >
                  Previous
                </Button>
                <span className="font-mono text-xs text-[#59716f]">Page {pages.length}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!meta?.nextToken}
                  onClick={() => setPages([...pages, meta?.nextToken])}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </QueryContent>
    </div>
  );
}

function DeliveryCard({ delivery }: { delivery: Delivery }) {
  const action = useStaffAction();
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const needsNote = delivery.items.some((row) => Number(counts[row.category] ?? row.quantity) < row.quantity);

  const stepIndex =
    delivery.status === 'PENDING_ASSIGNMENT'
      ? 0
      : delivery.status === 'ASSIGNED'
        ? 1
        : delivery.status === 'PICKED_UP'
          ? 2
          : delivery.status === 'IN_TRANSIT'
            ? 3
            : 4;

  return (
    <article className="portal-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold capitalize text-[#214b43]">{label(delivery.status)}</h2>
          <Link
            className="mt-0.5 block break-all font-mono text-xs font-medium text-[#28584a] underline"
            to={'/ngo/requests/' + encodeURIComponent(delivery.requestId)}
          >
            Request {delivery.requestId}
          </Link>
        </div>
        <Badge
          tone={
            delivery.status === 'DELIVERED'
              ? 'teal'
              : delivery.status === 'DISCREPANCY'
                ? 'red'
                : delivery.status === 'IN_TRANSIT'
                  ? 'amber'
                  : 'indigo'
          }
        >
          {label(delivery.status)}
        </Badge>
      </div>

      <StepTrack
        steps={['Created', 'Assigned', 'Picked up', 'In transit', delivery.status === 'DISCREPANCY' ? 'Discrepancy' : 'Delivered']}
        currentIndex={stepIndex}
        issueIndex={delivery.status === 'DISCREPANCY' ? 4 : undefined}
      />

      {delivery.reservedAllocations?.length > 0 && (
        <details className="rounded-lg border border-[#dce6e8] bg-[#f4f8f9] p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-[#214b43]">Campus pickup breakdown</summary>
          <ul className="mt-2 space-y-1 text-[#3f5956]">
            {delivery.reservedAllocations.map((row) => {
              const location = DROP_LOCATIONS.find((point) => point.locationId === row.locationId);
              return (
                <li key={row.locationId + row.category} className="flex items-center justify-between gap-2">
                  <span>{location?.locationName ?? row.locationId}</span>
                  <span className="font-mono font-semibold text-[#214b43]">
                    {row.quantity} {formatCategory(row.category)}
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {delivery.status === 'IN_TRANSIT' ? (
        <form
          className="space-y-4 border-t border-[#ebf2f3] pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            action.mutate({
              path: '/ngos/deliveries/' + encodeURIComponent(delivery.id) + '/confirm',
              once: true,
              body: {
                quantities: delivery.items.map((row) => Number(counts[row.category] ?? row.quantity)),
                discrepancy: note,
              },
            });
          }}
        >
          <h3 className="text-sm font-semibold text-[#214b43]">Confirm received quantities</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {delivery.items.map((row) => (
              <label key={row.category} className="portal-card-subtle text-xs font-semibold text-[#214b43]">
                <span className="capitalize">{formatCategory(row.category)}</span> received (of {row.quantity})
                <input
                  className="portal-field mt-1.5 bg-white font-mono"
                  type="number"
                  required
                  min="0"
                  max={row.quantity}
                  value={counts[row.category] ?? row.quantity}
                  onChange={(event) => setCounts({ ...counts, [row.category]: event.target.value })}
                />
              </label>
            ))}
          </div>
          <label className="block text-xs font-semibold text-[#214b43]">
            Discrepancy or condition notes {needsNote ? '(required for shortfall)' : '(optional)'}
            <textarea
              className="portal-field mt-1 bg-white"
              required={needsNote}
              maxLength={500}
              placeholder="Note missing counts or damaged items"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <Button variant={needsNote ? 'warm' : 'pine'} type="submit" disabled={action.isPending}>
            <CheckCircle2 size={15} aria-hidden="true" />
            {action.isPending ? 'Recording receipt...' : needsNote ? 'Confirm with discrepancy' : 'Confirm full receipt'}
          </Button>
        </form>
      ) : (
        <p className="text-sm font-medium text-[#3f5956]">
          <strong>Items:</strong>{' '}
          {(delivery.received ?? delivery.items).map((row) => `${row.quantity} ${formatCategory(row.category)}`).join(', ')}
        </p>
      )}

      {delivery.discrepancy && (
        <p className="rounded-lg border border-[#e6c6c4] bg-[#f9eceb] px-3.5 py-2.5 text-sm text-[#8e2e2b]">
          Reported discrepancy: {delivery.discrepancy}
        </p>
      )}
      <ActionError error={action.error} />
    </article>
  );
}
