import { usePortalTab } from '@/components/shared/portalNavigation';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  LayoutDashboard,
  PackageCheck,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { PortalShell, type SidebarNavGroup } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { API_BASE_URL } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { DROP_LOCATIONS } from '@/lib/constants';
import {
  ActionError,
  itemSummary,
  EmptyState,
  InventoryTable,
  PageTitle,
  QueryContent,
  StepTrack,
} from './OperationsParts';
import {
  label,
  useStaffAction,
  useStaffQuery,
  type Batch,
  type Delivery,
  type StaffDonation,
  type StockRow,
} from './operations-api';

const volunteerTabs = ['Overview', 'Bin Queue', 'Batches', 'Deliveries', 'Inventory'] as const;

export function VolunteerPage() {
  const isAdmin = authProvider.getUserRole() === 'ADMIN';
  const { tab, setTab, params } = usePortalTab(volunteerTabs);
  const locationId = DROP_LOCATIONS.find((point) => point.locationId === params.get('location'))?.locationId
    ?? DROP_LOCATIONS[0].locationId;
  const [selectedIds, setSelection] = useState<string[]>([]);

  const allPending = useStaffQuery<StaffDonation[]>('/volunteers/pending-donations');
  const tasks = useStaffQuery<{ batches: Batch[]; deliveries: Delivery[] }>('/volunteers/tasks');
  const inventory = useStaffQuery<StockRow[]>('/inventory/summary', tab === 'Inventory');
  const create = useStaffAction();

  const pendingDonations = allPending.data ?? [];
  const locationPending = pendingDonations.filter((d) => d.locationId === locationId);
  const selection = selectedIds.filter((id) => locationPending.some((item) => item.donationId === id));
  const batches = tasks.data?.batches ?? [];
  const deliveries = tasks.data?.deliveries ?? [];

  const collectedNeedVerify = batches.filter((b) => b.status === 'COLLECTED');
  const activeBatches = batches.filter((b) => b.status === 'CREATED' || b.status === 'COLLECTED');
  const activeDeliveries = deliveries.filter((d) => d.status === 'ASSIGNED' || d.status === 'PICKED_UP');
  const inTransitDeliveries = deliveries.filter((d) => d.status === 'IN_TRANSIT');
  const openDeliveries = [...activeDeliveries, ...inTransitDeliveries];

  const selectedGarments = locationPending
    .filter((d) => selection.includes(d.donationId))
    .reduce((sum, d) => sum + d.declaredItems.reduce((acc, i) => acc + i.quantity, 0), 0);

  function openLocationQueue(targetLocationId: string) {
    if (tab === 'Bin Queue' && locationId === targetLocationId) return;
    setSelection([]);
    setTab('Bin Queue', { location: targetLocationId });
  }

  const sidebarGroups: SidebarNavGroup[] = [
    {
      label: 'Collection desk',
      items: [
        {
          key: 'Overview',
          label: 'Overview',
          icon: <LayoutDashboard size={16} strokeWidth={1.7} />,
          active: tab === 'Overview',
          onClick: () => setTab('Overview'),
        },
        {
          key: 'Bin Queue',
          label: 'Bin queue',
          icon: <Gift size={16} strokeWidth={1.7} />,
          count: pendingDonations.length,
          alert: pendingDonations.length > 0,
          active: tab === 'Bin Queue',
          onClick: () => setTab('Bin Queue'),
        },
        {
          key: 'Batches',
          label: 'Collection batches',
          icon: <PackageCheck size={16} strokeWidth={1.7} />,
          count: activeBatches.length,
          alert: collectedNeedVerify.length > 0,
          active: tab === 'Batches',
          onClick: () => setTab('Batches'),
        },
      ],
    },
    {
      label: 'Fulfillment',
      items: [
        {
          key: 'Deliveries',
          label: 'Delivery runs',
          icon: <Truck size={16} strokeWidth={1.7} />,
          count: openDeliveries.length,
          alert: activeDeliveries.length > 0,
          active: tab === 'Deliveries',
          onClick: () => setTab('Deliveries'),
        },
        {
          key: 'Inventory',
          label: 'Verified stock',
          icon: <Boxes size={16} strokeWidth={1.7} />,
          active: tab === 'Inventory',
          onClick: () => setTab('Inventory'),
        },
        {
          key: 'notifications',
          label: 'Notifications',
          icon: <Bell size={16} strokeWidth={1.7} />,
          to: '/volunteer/notifications',
          isNotifications: true,
        },
        ...(isAdmin
          ? [
              {
                key: 'admin-command',
                label: 'Admin portal',
                icon: <ShieldCheck size={16} strokeWidth={1.7} />,
                to: '/admin',
              },
            ]
          : []),
      ],
    },
  ];

  const title = sidebarGroups.flatMap((group) => group.items).find((item) => item.active)?.label ?? tab;

  return (
    <PortalShell section="Volunteer portal" signedIn sidebarGroups={sidebarGroups}>
      <div className="space-y-6">
        <PageTitle title={title} />

        {tab === 'Overview' && (
          <>
            <section className="portal-card">
              <h2 className="portal-card-title mb-2">Drop points</h2>
              <QueryContent query={allPending}>
                {(donations) => (
                  <div>
                    {DROP_LOCATIONS.map((point) => {
                      const count = donations.filter((d) => d.locationId === point.locationId).length;
                      return (
                        <button
                          key={point.locationId}
                          type="button"
                          className="portal-list-row"
                          onClick={() => openLocationQueue(point.locationId)}
                        >
                          <span className="flex-1">
                            {point.locationName}
                            <span className="block text-sm font-normal text-[#59716f]">{point.landmark}</span>
                          </span>
                          <span className={count ? 'text-sm font-semibold' : 'text-sm text-[#59716f]'}>
                            {count} waiting
                          </span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </QueryContent>
            </section>

            <QueryContent query={tasks}>
              {() => (
                <div className="grid items-start gap-5 xl:grid-cols-2">
                  <section className="portal-card">
                    <div className="portal-card-head">
                      <h2 className="portal-card-title">Active collections</h2>
                      <Button variant="ghost" size="sm" onClick={() => setTab('Batches')}>
                        All batches <ArrowRight size={14} />
                      </Button>
                    </div>
                    {activeBatches.length === 0 && <EmptyState title="No active collections" />}
                    <div className="space-y-4">
                      {activeBatches.slice(0, 3).map((batch) => (
                        <BatchCard key={batch.id} batch={batch} nested />
                      ))}
                    </div>
                  </section>
                  <section className="portal-card">
                    <div className="portal-card-head">
                      <h2 className="portal-card-title">Assigned deliveries</h2>
                      <Button variant="ghost" size="sm" onClick={() => setTab('Deliveries')}>
                        All deliveries <ArrowRight size={14} />
                      </Button>
                    </div>
                    {openDeliveries.length === 0 && <EmptyState title="No deliveries assigned" />}
                    <div className="space-y-4">
                      {openDeliveries.slice(0, 3).map((delivery) => (
                        <DeliveryTask key={delivery.id} delivery={delivery} nested />
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </QueryContent>
          </>
        )}

        {tab === 'Bin Queue' && (
          <section className="portal-card space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="portal-segment" role="tablist" aria-label="Select campus drop point">
                {DROP_LOCATIONS.map((location) => {
                  const count = pendingDonations.filter((d) => d.locationId === location.locationId).length;
                  return (
                    <button
                      key={location.locationId}
                      type="button"
                      role="tab"
                      aria-selected={location.locationId === locationId}
                      data-active={location.locationId === locationId}
                      onClick={() => openLocationQueue(location.locationId)}
                      className="portal-segment-btn"
                    >
                      <span>{location.locationName}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          location.locationId === locationId
                            ? 'bg-white/20 text-white'
                            : count > 0
                              ? 'bg-[#92533d] text-white'
                              : 'bg-[#e3edf0] text-[#496461]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {locationPending.length > 0 && (
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelection(locationPending.map((d) => d.donationId))}
                  >
                    Select all ({locationPending.length})
                  </Button>
                  {selection.length > 0 && (
                    <Button variant="ghost" size="sm" onClick={() => setSelection([])}>
                      Clear
                    </Button>
                  )}
                </div>
              )}
            </div>

            <QueryContent query={allPending}>
              {() =>
                locationPending.length === 0 ? (
                  <EmptyState
                    title="No donations waiting here"
                    action={
                      <Button variant="secondary" size="sm" onClick={() => setTab('Batches')}>
                        View batches
                      </Button>
                    }
                  />
                ) : (
                  <ul className="divide-y divide-[#ebf2f3] rounded-xl border border-[#dce6e8]">
                    {locationPending.map((donation) => {
                      const checked = selection.includes(donation.donationId);
                      return (
                        <li
                          key={donation.donationId}
                          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                            checked ? 'bg-[#ebf3f0]' : 'hover:bg-[#f7fbfb]'
                          }`}
                        >
                          <label className="flex flex-1 cursor-pointer items-start gap-3">
                            <input
                              className="mt-1 h-4 w-4 accent-[#28584a]"
                              type="checkbox"
                              checked={checked}
                              onChange={(event) =>
                                setSelection(
                                  event.target.checked
                                    ? [...selection, donation.donationId]
                                    : selection.filter((id) => id !== donation.donationId),
                                )
                              }
                            />
                            <span className="min-w-0">
                              <span className="block font-mono text-sm font-semibold text-[#214b43]">
                                {donation.donationId}
                              </span>
                              <span className="mt-0.5 block text-sm text-[#496461]">
                                {itemSummary(donation.declaredItems)}
                              </span>
                            </span>
                          </label>
                          {isAdmin ? (
                            <Photo donationId={donation.donationId} />
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-[#59716f]">
                              <ShieldCheck size={13} aria-hidden="true" /> Photo unlocks after claim
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )
              }
            </QueryContent>

            <ActionError error={create.error} />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ebf2f3] pt-4">
              <p className="text-sm text-[#59716f]">
                {selection.length > 0 ? (
                  <>
                    <strong className="font-mono font-semibold text-[#214b43]">{selection.length}</strong>{' '}
                    selected ({selectedGarments} declared garments)
                  </>
                ) : (
                  'Select one or more donations to create a collection batch.'
                )}
              </p>
              <Button
                variant="pine"
                disabled={!selection.length || create.isPending || allPending.isError}
                onClick={() =>
                  create.mutate(
                    { path: '/collection-batches', body: { locationId, donationIds: selection } },
                    {
                      onSuccess: () => {
                        setSelection([]);
                        setTab('Batches');
                      },
                    },
                  )
                }
              >
                {create.isPending ? 'Creating batch...' : 'Create collection batch'}
                <ArrowRight size={15} aria-hidden="true" />
              </Button>
            </div>
          </section>
        )}

        {tab === 'Batches' && (
          <QueryContent query={tasks}>
            {({ batches: taskBatches }) => (
              <section className="space-y-4">
                {taskBatches.length === 0 ? (
                  <EmptyState
                    title="No collection batches yet"
                    action={
                      <Button variant="pine" size="sm" onClick={() => setTab('Bin Queue')}>
                        Open bin queue
                      </Button>
                    }
                  />
                ) : (
                  taskBatches.map((batch) => <BatchCard key={batch.id} batch={batch} />)
                )}
              </section>
            )}
          </QueryContent>
        )}

        {tab === 'Deliveries' && (
          <QueryContent query={tasks}>
            {({ deliveries: taskDeliveries }) => (
              <section>
                {taskDeliveries.length === 0 ? (
                  <EmptyState title="No delivery runs assigned" />
                ) : (
                  <div className="grid gap-5 lg:grid-cols-2">
                    {taskDeliveries.map((delivery) => (
                      <DeliveryTask key={delivery.id} delivery={delivery} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </QueryContent>
        )}

        {tab === 'Inventory' && (
          <section className="portal-card">
            <QueryContent query={inventory}>{(rows) => <InventoryTable rows={rows} staff />}</QueryContent>
          </section>
        )}
      </div>
    </PortalShell>
  );
}

function Photo({ donationId }: { donationId: string }) {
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
      headers:
        token && ((!token.startsWith('local-demo-') && !token.startsWith('local-session-')) || API_BASE_URL === '/v1')
          ? { Authorization: 'Bearer ' + token }
          : {},
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Photo unavailable.');
        let imageResponse = response;
        if (response.headers.get('content-type')?.includes('json')) {
          const data = await response.json();
          imageResponse = await fetch(data.data.photoUrl, { signal: controller.signal });
        }
        if (!imageResponse.ok || !imageResponse.headers.get('content-type')?.startsWith('image/')) {
          throw new Error('Photo unavailable.');
        }
        const blob = await imageResponse.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Photo unavailable.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [donationId, open]);

  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        size="sm"
        aria-expanded={open}
        onClick={() => {
          setSource('');
          setOpen(!open);
        }}
      >
        {open ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
        {open ? 'Hide photo' : 'View photo'}
      </Button>
      {open && loading && (
        <p role="status" className="text-xs text-[#59716f]">Loading photo...</p>
      )}
      {open && error && (
        <p role="alert" className="text-xs font-medium text-[#8e2e2b]">{error}</p>
      )}
      {open && source && (
        <img
          className="max-h-60 max-w-full rounded-lg border border-[#dce6e8]"
          src={source}
          alt="Donation photo"
        />
      )}
    </div>
  );
}

function BatchCard({ batch, nested = false }: { batch: Batch; nested?: boolean }) {
  const action = useStaffAction();
  const isAdmin = authProvider.getUserRole() === 'ADMIN';
  const [usable, setUsable] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const path = '/collection-batches/' + encodeURIComponent(batch.id);
  const location = DROP_LOCATIONS.find((point) => point.locationId === batch.locationId);
  const stepIndex =
    batch.status === 'VERIFIED' ? 3 : batch.status === 'COLLECTED' ? 2 : batch.assigned ? 1 : 0;

  return (
    <article className={nested ? 'space-y-3.5 border-b border-[#ebf2f3] pb-4 last:border-b-0 last:pb-0' : 'portal-card space-y-4'}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-[#214b43]">
            {location?.locationName ?? batch.locationId} · {batch.donationIds.length}{' '}
            {batch.donationIds.length === 1 ? 'donation' : 'donations'}
          </h3>
          <p className="mt-0.5 break-all font-mono text-xs text-[#59716f]">{batch.id}</p>
        </div>
        <Badge tone={batch.status === 'VERIFIED' ? 'teal' : batch.status === 'COLLECTED' ? 'amber' : 'indigo'}>
          {batch.status === 'CREATED' && batch.assigned ? 'Assigned' : label(batch.status)}
        </Badge>
      </div>

      {!nested && batch.status !== 'CANCELLED' && (
        <StepTrack steps={['Created', 'Assigned', 'Collected', 'Verified']} currentIndex={stepIndex} />
      )}

      <details className="rounded-lg border border-[#dce6e8] bg-[#f4f8f9] px-3.5 py-2.5">
        <summary className="cursor-pointer text-sm font-semibold text-[#214b43]">
          {batch.synthetic ? 'Sample donations' : 'Donations & photos'} ({batch.donations.length})
        </summary>
        <ul className="mt-2 divide-y divide-[#dce6e8]">
          {batch.donations.map((donation) => (
            <li key={donation.donationId} className="space-y-2 py-2.5 first:pt-1 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-xs font-semibold text-[#214b43]">{donation.donationId}</p>
                <p className="text-sm text-[#3f5956]">
                  {itemSummary(donation.declaredItems)}
                </p>
              </div>
              {!batch.synthetic && (batch.assigned || isAdmin ? (
                <Photo donationId={donation.donationId} />
              ) : (
                <p className="text-xs text-[#59716f]">Claim this batch first to view photos.</p>
              ))}
            </li>
          ))}
        </ul>
      </details>

      {batch.status === 'CREATED' &&
        (batch.assigned || !isAdmin ? (
          <Button
            variant={batch.assigned ? 'pine' : 'warm'}
            size="sm"
            disabled={action.isPending}
            onClick={() => action.mutate({ path: path + (batch.assigned ? '/collect' : '/assign') })}
          >
            {action.isPending
              ? 'Updating...'
              : batch.assigned
                ? 'Confirm physical pickup'
                : 'Claim & assign to me'}
            <ArrowRight size={14} aria-hidden="true" />
          </Button>
        ) : (
          <p className="text-sm text-[#59716f]">Assign a volunteer from Admin portal → Collections.</p>
        ))}

      {batch.status === 'COLLECTED' && (
        <form
          className="space-y-3 border-t border-[#ebf2f3] pt-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            const donations = batch.donations.map(({ donationId, declaredItems }) => ({
              donationId,
              items: declaredItems.map(({ category, quantity }) => {
                const key = donationId + ':' + category;
                const accepted = Number(usable[key] ?? quantity);
                return { category, quantity: accepted, rejected: quantity - accepted, reason: reasons[key] };
              }),
            }));
            action.mutate({ path: path + '/verify', body: { donations }, once: true });
          }}
        >
          <h4 className="text-sm font-semibold text-[#214b43]">Physical inspection checklist</h4>
          {batch.donations.map(({ donationId, declaredItems }) => (
            <fieldset key={donationId} className="space-y-2 rounded-lg border border-[#dce6e8] bg-[#f4f8f9] p-3">
              <legend className="px-1 font-mono text-xs font-semibold text-[#214b43]">{donationId}</legend>
              {declaredItems.map(({ category, quantity }) => {
                const key = donationId + ':' + category;
                const rejected = quantity - Number(usable[key] ?? quantity);
                return (
                  <div key={category} className="grid gap-3 rounded-lg bg-white p-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-[#214b43]">
                      <span className="capitalize">{label(category)}</span> usable (of {quantity})
                      <input
                        className="portal-field mt-1 font-mono"
                        type="number"
                        min="0"
                        max={quantity}
                        required
                        value={usable[key] ?? quantity}
                        onChange={(event) => setUsable({ ...usable, [key]: event.target.value })}
                      />
                    </label>
                    {rejected > 0 && (
                      <label className="text-xs font-semibold text-[#8e2e2b]">
                        Reason for rejecting {rejected}
                        <input
                          className="portal-field mt-1 bg-white"
                          maxLength={200}
                          required
                          placeholder="Torn, damp, or soiled"
                          value={reasons[key] ?? ''}
                          onChange={(event) => setReasons({ ...reasons, [key]: event.target.value })}
                        />
                      </label>
                    )}
                  </div>
                );
              })}
            </fieldset>
          ))}
          <Button type="submit" variant="pine" size="sm" disabled={action.isPending}>
            <CheckCircle2 size={15} aria-hidden="true" />
            {action.isPending ? 'Recording...' : 'Verify & credit usable stock'}
          </Button>
        </form>
      )}

      <ActionError error={action.error} />
    </article>
  );
}

function DeliveryTask({ delivery, nested = false }: { delivery: Delivery; nested?: boolean }) {
  const action = useStaffAction();
  const isVolunteer = authProvider.getUserRole() === 'VOLUNTEER';
  const next = isVolunteer
    ? delivery.status === 'ASSIGNED'
      ? 'pickup'
      : delivery.status === 'PICKED_UP'
        ? 'dispatch'
        : undefined
    : undefined;
  const stepIndex =
    delivery.status === 'ASSIGNED' ? 0 : delivery.status === 'PICKED_UP' ? 1 : delivery.status === 'IN_TRANSIT' ? 2 : 3;

  return (
    <article
      className={
        nested
          ? 'space-y-3 border-b border-[#ebf2f3] pb-4 last:border-b-0 last:pb-0'
          : 'portal-card flex flex-col justify-between gap-4'
      }
    >
      <div className="space-y-2.5">
        <h3 className="text-[15px] font-semibold text-[#214b43]">{itemSummary(delivery.items)}</h3>
        {!nested && <p className="break-all font-mono text-xs text-[#59716f]">Request {delivery.requestId}</p>}
        <StepTrack
          steps={['Assigned', 'Picked up', 'In transit', delivery.status === 'DISCREPANCY' ? 'Discrepancy' : 'Delivered']}
          currentIndex={stepIndex}
          issueIndex={delivery.status === 'DISCREPANCY' ? 3 : undefined}
        />
        {delivery.reservedAllocations?.length > 0 && (
          <ul className="space-y-1 border-t border-[#ebf2f3] pt-2 text-xs text-[#496461]">
            {delivery.reservedAllocations.map((row) => {
              const loc = DROP_LOCATIONS.find((point) => point.locationId === row.locationId);
              return (
                <li key={row.locationId + row.category} className="flex items-center justify-between gap-2">
                  <span>{loc?.locationName ?? row.locationId}</span>
                  <span className="font-mono font-semibold text-[#214b43]">
                    {itemSummary([row])}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        {next && (
          <Button
            variant={next === 'pickup' ? 'pine' : 'warm'}
            size="sm"
            className="w-full"
            disabled={action.isPending}
            onClick={() => action.mutate({ path: '/volunteers/deliveries/' + encodeURIComponent(delivery.id) + '/' + next })}
          >
            {action.isPending
              ? 'Updating...'
              : next === 'pickup'
                ? 'Confirm storage pickup'
                : 'Mark dispatched'}
            <ArrowRight size={14} aria-hidden="true" />
          </Button>
        )}
        {delivery.status === 'IN_TRANSIT' && (
          <p className="text-xs font-medium text-[#1e6b5b]">Awaiting partner NGO receipt confirmation.</p>
        )}
        <ActionError error={action.error} />
      </div>
    </article>
  );
}
