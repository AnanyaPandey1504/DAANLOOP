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
} from './OperationsParts';
import { label, useStaffAction, useStaffQuery, type Delivery, type StockRow } from './operations-api';

const formatCategory = (category: string) => label(category === 'WINTER_JACKETS' ? 'jackets' : category);
const toRequestCategory = (category: string) =>
  category === 'jackets' ? 'WINTER_JACKETS' : category.toUpperCase();

export function NgoInventoryPage() {
  const inventory = useStaffQuery<Pick<StockRow, 'category' | 'available'>[]>('/ngos/inventory');

  return (
    <div className="space-y-6">
      <PortalHero
        eyebrow="VERIFIED CAMPUS INVENTORY"
        title="Available winter"
        accent="stock."
        description="Every garment shown below has been physically inspected by campus volunteers and cleared for community distribution."
        glyph="mittens"
        actions={
          <Link to="/ngo/requests/new">
            <Button variant="pine">
              <PlusCircle size={16} aria-hidden="true" /> Create stock request
            </Button>
          </Link>
        }
      />

      <section className="portal-card space-y-5">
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
                      <Button variant="secondary" size="sm">Back to NGO hub</Button>
                    </Link>
                  }
                />
              );
            }

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-[#5d7670]">
                    <strong className="font-mono text-base font-semibold text-[#0f6b5d]">{total}</strong> verified garments ready across{' '}
                    <strong className="text-[#1b423a]">{available.length}</strong> categories
                  </p>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {available.map((row) => (
                    <article
                      key={row.category}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-[#dce8e9] bg-[#f8fbfb] p-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <h2 className="font-display text-lg font-medium capitalize text-[#1b423a]">
                            {formatCategory(row.category)}
                          </h2>
                          <span className="font-display text-2xl font-semibold tabular-nums text-[#0f6b5d]">
                            {row.available}
                          </span>
                        </div>
                        <div className="portal-meter-track">
                          <div
                            className="portal-meter-fill"
                            style={{ width: `${Math.round((row.available / max) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <Link
                        to={`/ngo/requests/new?category=${encodeURIComponent(toRequestCategory(row.category))}`}
                      >
                        <Button variant="secondary" size="sm" className="w-full">
                          Request {formatCategory(row.category)} <ArrowRight size={14} />
                        </Button>
                      </Link>
                    </article>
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

  return (
    <div className="space-y-6">
      <PortalHero
        eyebrow="INCOMING SHIPMENTS & RECEIPTS"
        title="Partner NGO"
        accent="deliveries."
        description="Track every approved shipment from campus storage to handover, confirm received quantities, or record discrepancies."
        glyph="cottage"
        actions={
          <Link to="/ngo/requests">
            <Button variant="secondary">View my requests</Button>
          </Link>
        }
      />

      <QueryContent query={query}>
        {({ data: deliveries, meta }) => (
          <>
            {deliveries.length ? (
              <div className="space-y-4">
                {deliveries.map((delivery) => (
                  <DeliveryCard key={delivery.id} delivery={delivery} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<Truck size={22} />}
                title="No deliveries assigned yet"
                description="Once an administrator approves your stock request and assigns a volunteer, shipment tracking appears here."
                action={
                  <Link to="/ngo/requests/new">
                    <Button variant="pine" size="sm">Create a stock request</Button>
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
                <span className="font-mono text-xs text-[#5d7670]">Page {pages.length}</span>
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
          <h2 className="font-display text-xl font-medium capitalize text-[#1b423a]">{label(delivery.status)}</h2>
          <Link
            className="mt-0.5 block break-all font-mono text-xs font-semibold text-[#0f6b5d] underline"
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
        <details className="rounded-xl border border-[#dce8e9] bg-[#f8fbfb] p-3.5 text-sm">
          <summary className="cursor-pointer font-semibold text-[#1b423a]">Campus pickup breakdown</summary>
          <ul className="mt-2 space-y-1 text-[#3d5a53]">
            {delivery.reservedAllocations.map((row) => {
              const location = DROP_LOCATIONS.find((point) => point.locationId === row.locationId);
              return (
                <li key={row.locationId + row.category} className="flex items-center justify-between gap-2">
                  <span>{location?.locationName ?? row.locationId}</span>
                  <span className="font-mono font-semibold">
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
          className="space-y-4 border-t border-[#e3eeef] pt-4"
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
          <div>
            <h3 className="font-display text-base font-medium text-[#1b423a]">Confirm received quantities</h3>
            <p className="text-xs text-[#5d7670]">
              Match received counts against dispatched items. If any item is missing or damaged, adjust the count and note it below.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {delivery.items.map((row) => (
              <label key={row.category} className="rounded-xl border border-[#dce8e9] bg-[#f7fbfb] p-3 text-xs font-semibold text-[#1b423a]">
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
          <label className="block text-xs font-semibold text-[#1b423a]">
            Discrepancy or condition notes {needsNote ? '(required for shortfall)' : '(optional)'}
            <textarea
              className="portal-field mt-1 bg-white"
              required={needsNote}
              maxLength={500}
              placeholder="Note missing counts or any damaged/wet garments"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <Button variant={needsNote ? 'warm' : 'pine'} type="submit" disabled={action.isPending}>
            <CheckCircle2 size={16} aria-hidden="true" />
            {action.isPending ? 'Recording receipt…' : needsNote ? 'Confirm receipt with discrepancy' : 'Confirm full receipt'}
          </Button>
        </form>
      ) : (
        <p className="text-sm font-medium text-[#3d5a53]">
          <strong>Items:</strong>{' '}
          {(delivery.received ?? delivery.items).map((row) => `${row.quantity} ${formatCategory(row.category)}`).join(', ')}
        </p>
      )}

      {delivery.discrepancy && (
        <p className="rounded-xl border border-[#e7c4c5] bg-[#fceeee] px-3.5 py-2.5 text-sm text-[#8d2327]">
          Reported discrepancy: {delivery.discrepancy}
        </p>
      )}
      <ActionError error={action.error} />
    </article>
  );
}
