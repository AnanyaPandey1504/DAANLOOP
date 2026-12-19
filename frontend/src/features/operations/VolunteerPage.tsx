import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  Gift,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { PortalShell } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { API_BASE_URL } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { DROP_LOCATIONS } from '@/lib/constants';
import {
  ActionError,
  EmptyState,
  InventoryTable,
  KpiCard,
  PortalHero,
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
type VolunteerTab = (typeof volunteerTabs)[number];

export function VolunteerPage() {
  const isAdmin = authProvider.getUserRole() === 'ADMIN';
  const [tab, setTab] = useState<VolunteerTab>('Overview');
  const [locationId, setLocationId] = useState<string>(DROP_LOCATIONS[0].locationId);
  const [selection, setSelection] = useState<string[]>([]);

  const allPending = useStaffQuery<StaffDonation[]>('/volunteers/pending-donations');
  const tasks = useStaffQuery<{ batches: Batch[]; deliveries: Delivery[] }>('/volunteers/tasks');
  const inventory = useStaffQuery<StockRow[]>('/inventory/summary');
  const create = useStaffAction();

  const pendingDonations = allPending.data ?? [];
  const locationPending = pendingDonations.filter((d) => d.locationId === locationId);
  const batches = tasks.data?.batches ?? [];
  const deliveries = tasks.data?.deliveries ?? [];
  const stockRows = inventory.data ?? [];

  const collectedNeedVerify = batches.filter((b) => b.status === 'COLLECTED');
  const activeBatches = batches.filter((b) => b.status === 'CREATED' || b.status === 'COLLECTED');
  const activeDeliveries = deliveries.filter((d) => d.status === 'ASSIGNED' || d.status === 'PICKED_UP');
  const inTransitDeliveries = deliveries.filter((d) => d.status === 'IN_TRANSIT');
  const totalAvailableStock = stockRows.reduce((sum, r) => sum + r.available, 0);

  const selectedGarments = locationPending
    .filter((d) => selection.includes(d.donationId))
    .reduce((sum, d) => sum + d.declaredItems.reduce((acc, i) => acc + i.quantity, 0), 0);

  function openLocationQueue(targetLocationId: string) {
    setLocationId(targetLocationId);
    setSelection([]);
    setTab('Bin Queue');
  }

  return (
    <PortalShell
      section="Volunteer portal"
      signedIn
      nav={[
        { to: '/volunteer', label: 'Collection desk' },
        ...(isAdmin ? [{ to: '/admin', label: 'Admin command' }] : []),
        { to: '/volunteer/notifications', label: 'Notifications', isNotifications: true },
      ]}
    >
      <div className="space-y-6">
        <PortalHero
          eyebrow="STUDENT VOLUNTEER · FIELD OPERATIONS"
          title="Collection & dispatch"
          accent="desk."
          description="Monitor all three campus drop bins, batch and inspect physical donations into verified stock, and carry approved winter clothing to partner NGOs."
          glyph="mittens"
          actions={
            <>
              {collectedNeedVerify.length > 0 && (
                <Button variant="warm" onClick={() => setTab('Batches')}>
                  <ClipboardList size={16} aria-hidden="true" />
                  Verify {collectedNeedVerify.length} collected {collectedNeedVerify.length === 1 ? 'batch' : 'batches'}
                </Button>
              )}
              <Button variant="pine" onClick={() => setTab('Bin Queue')}>
                <Gift size={16} aria-hidden="true" />
                Collect from bins {pendingDonations.length > 0 ? `(${pendingDonations.length})` : ''}
              </Button>
              {activeDeliveries.length > 0 && (
                <Button variant="warm" onClick={() => setTab('Deliveries')}>
                  <Truck size={16} aria-hidden="true" />
                  Run {activeDeliveries.length} {activeDeliveries.length === 1 ? 'delivery' : 'deliveries'}
                </Button>
              )}
              <Button variant="secondary" onClick={() => setTab('Inventory')}>
                <Boxes size={16} aria-hidden="true" />
                Verified stock
              </Button>
            </>
          }
        />

        {/* Urgent Volunteer Priority Alert */}
        {(collectedNeedVerify.length > 0 || activeDeliveries.length > 0) && tab === 'Overview' && (
          <div className="portal-alert-strip">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#a4654c] text-white">
                {collectedNeedVerify.length > 0 ? <PackageCheck size={18} /> : <Truck size={18} />}
              </span>
              <div>
                <p className="text-sm font-bold text-[#7f4630]">
                  {collectedNeedVerify.length > 0
                    ? `${collectedNeedVerify.length} collected ${collectedNeedVerify.length === 1 ? 'batch is' : 'batches are'} waiting for physical inspection`
                    : `${activeDeliveries.length} assigned ${activeDeliveries.length === 1 ? 'delivery needs' : 'deliveries need'} pickup or dispatch`}
                </p>
                <p className="text-xs text-[#8f5741]">
                  {collectedNeedVerify.length > 0
                    ? 'Count usable vs. damaged garments so NGOs can request verified stock.'
                    : 'Confirm pickup from campus storage and mark in transit once you head out.'}
                </p>
              </div>
            </div>
            <Button
              variant="warm"
              size="sm"
              onClick={() => setTab(collectedNeedVerify.length > 0 ? 'Batches' : 'Deliveries')}
            >
              {collectedNeedVerify.length > 0 ? 'Inspect now' : 'Open delivery run'} <ArrowRight size={15} />
            </Button>
          </div>
        )}

        {/* 4 Clickable Role KPI Tiles */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <KpiCard
            label="Waiting at bins"
            value={allPending.isPending ? '—' : pendingDonations.length}
            hint="Unassigned campus drops"
            icon={<Gift size={18} />}
            tone={pendingDonations.length > 0 ? 'warm' : 'default'}
            onClick={() => setTab('Bin Queue')}
          />
          <KpiCard
            label="Active batches"
            value={tasks.isPending ? '—' : activeBatches.length}
            hint={
              collectedNeedVerify.length > 0
                ? `${collectedNeedVerify.length} ready to verify`
                : `${batches.filter((b) => b.status === 'VERIFIED').length} verified total`
            }
            icon={<PackageCheck size={18} />}
            tone={collectedNeedVerify.length > 0 ? 'warm' : 'default'}
            onClick={() => setTab('Batches')}
          />
          <KpiCard
            label="Delivery tasks"
            value={tasks.isPending ? '—' : activeDeliveries.length + inTransitDeliveries.length}
            hint={
              activeDeliveries.length > 0
                ? `${activeDeliveries.length} awaiting pickup/dispatch`
                : `${inTransitDeliveries.length} in transit`
            }
            icon={<Truck size={18} />}
            tone={activeDeliveries.length > 0 ? 'warm' : 'default'}
            onClick={() => setTab('Deliveries')}
          />
          <KpiCard
            label="Verified stock ready"
            value={inventory.isPending ? '—' : totalAvailableStock}
            hint="Usable garments on campus"
            icon={<Boxes size={18} />}
            tone="verified"
            onClick={() => setTab('Inventory')}
          />
        </div>

        {/* Segmented Workspace Tabs */}
        <nav aria-label="Volunteer sections" className="portal-tabs-bar">
          {volunteerTabs.map((name) => {
            const count =
              name === 'Bin Queue'
                ? pendingDonations.length
                : name === 'Batches'
                  ? activeBatches.length
                  : name === 'Deliveries'
                    ? activeDeliveries.length + inTransitDeliveries.length
                    : 0;
            const alert =
              (name === 'Batches' && collectedNeedVerify.length > 0) ||
              (name === 'Deliveries' && activeDeliveries.length > 0) ||
              (name === 'Bin Queue' && pendingDonations.length > 0);
            return (
              <button
                key={name}
                type="button"
                className="portal-tab"
                data-active={name === tab}
                aria-pressed={name === tab}
                onClick={() => setTab(name)}
              >
                {name}
                {count > 0 && (
                  <span className="portal-tab-count" data-alert={alert}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* OVERVIEW TAB */}
        {tab === 'Overview' && (
          <div className="space-y-6">
            {/* 3 Campus Drop Points Bin Radar */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-medium text-[#1b423a]">Campus drop-point bins</h2>
                  <p className="text-sm text-[#5d7670]">Pick a drop point with waiting donations to start a collection run.</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setTab('Bin Queue')}>
                  Open bin queue <ArrowRight size={14} />
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {DROP_LOCATIONS.map((point) => {
                  const drops = pendingDonations.filter((d) => d.locationId === point.locationId);
                  const garmentCount = drops.reduce(
                    (sum, d) => sum + d.declaredItems.reduce((acc, item) => acc + item.quantity, 0),
                    0,
                  );
                  return (
                    <article key={point.locationId} className="portal-card flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#5d7670]">{point.locationId}</span>
                          <Badge tone={drops.length > 0 ? 'amber' : 'neutral'}>
                            {drops.length} {drops.length === 1 ? 'drop waiting' : 'drops waiting'}
                          </Badge>
                        </div>
                        <h3 className="font-display text-xl font-medium text-[#1b423a]">{point.locationName}</h3>
                        <p className="flex items-center gap-1.5 text-xs text-[#5d7670]">
                          <MapPin size={13} className="shrink-0" aria-hidden="true" />
                          {point.landmark}
                        </p>
                        {garmentCount > 0 && (
                          <p className="text-xs font-semibold text-[#0f6b5d]">
                            ~{garmentCount} declared garments ready for pickup
                          </p>
                        )}
                      </div>
                      <Button
                        variant={drops.length > 0 ? 'pine' : 'secondary'}
                        size="sm"
                        className="w-full"
                        onClick={() => openLocationQueue(point.locationId)}
                      >
                        {drops.length > 0 ? 'Batch from this bin' : 'Inspect bin queue'}{' '}
                        <ArrowRight size={14} aria-hidden="true" />
                      </Button>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Two-column Active Work Summary */}
            <QueryContent query={tasks}>
              {({ batches: taskBatches, deliveries: taskDeliveries }) => {
                const openBatches = taskBatches.filter((b) => b.status === 'CREATED' || b.status === 'COLLECTED');
                const openDeliveries = taskDeliveries.filter((d) =>
                  ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(d.status),
                );
                return (
                  <div className="grid gap-6 lg:grid-cols-2">
                    <section className="portal-card space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-xl font-medium text-[#1b423a]">Active collection batches</h2>
                        <Button variant="ghost" size="sm" onClick={() => setTab('Batches')}>
                          All ({taskBatches.length}) <ArrowRight size={14} />
                        </Button>
                      </div>
                      {openBatches.length === 0 ? (
                        <EmptyState
                          icon={<PackageCheck size={20} />}
                          title="No active collection batches"
                          description="Select donations at any campus drop point to create a collection batch."
                          action={
                            <Button variant="pine" size="sm" onClick={() => setTab('Bin Queue')}>
                              Go to bin queue
                            </Button>
                          }
                        />
                      ) : (
                        <div className="space-y-3">
                          {openBatches.slice(0, 3).map((batch) => (
                            <BatchCard key={batch.id} batch={batch} />
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="portal-card space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-xl font-medium text-[#1b423a]">Assigned delivery runs</h2>
                        <Button variant="ghost" size="sm" onClick={() => setTab('Deliveries')}>
                          All ({taskDeliveries.length}) <ArrowRight size={14} />
                        </Button>
                      </div>
                      {openDeliveries.length === 0 ? (
                        <EmptyState
                          icon={<Truck size={20} />}
                          title="No active deliveries assigned"
                          description="When an administrator assigns an NGO clothing shipment to you, pickup locations and dispatch actions appear here."
                        />
                      ) : (
                        <div className="space-y-3">
                          {openDeliveries.slice(0, 3).map((delivery) => (
                            <DeliveryTask key={delivery.id} delivery={delivery} />
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                );
              }}
            </QueryContent>
          </div>
        )}

        {/* BIN QUEUE TAB */}
        {tab === 'Bin Queue' && (
          <section className="portal-card space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-medium text-[#1b423a]">Pending donations by drop point</h2>
                <p className="mt-1 text-sm text-[#5d7670]">
                  Select unassigned donations from one location to bundle them into a collection batch.
                </p>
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

            {/* Drop-point pill selector */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              {DROP_LOCATIONS.map((location) => {
                const count = pendingDonations.filter((d) => d.locationId === location.locationId).length;
                const active = location.locationId === locationId;
                return (
                  <button
                    key={location.locationId}
                    type="button"
                    onClick={() => {
                      setLocationId(location.locationId);
                      setSelection([]);
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left transition-all ${
                      active
                        ? 'border-[#245245] bg-[#e8f3ee] text-[#1b423a] shadow-[inset_0_0_0_1px_#245245]'
                        : 'border-[#d6e4e6] bg-[#f8fbfb] text-[#3d5a53] hover:bg-white'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold">{location.locationName}</p>
                      <p className="font-mono text-[11px] text-[#5d7670]">{location.locationId}</p>
                    </div>
                    <Badge tone={count > 0 ? 'amber' : 'neutral'}>{count}</Badge>
                  </button>
                );
              })}
            </div>

            <QueryContent query={allPending}>
              {() =>
                locationPending.length === 0 ? (
                  <EmptyState
                    icon={<CheckCircle2 size={22} />}
                    title="This drop bin is clear"
                    description="No unassigned donations are waiting at this drop point. Check another bin or your active batches."
                    action={
                      <Button variant="secondary" size="sm" onClick={() => setTab('Batches')}>
                        View collection batches
                      </Button>
                    }
                  />
                ) : (
                  <ul className="divide-y divide-[#e6f0f0] rounded-2xl border border-[#dce8e9] bg-[#fbfdfd]">
                    {locationPending.map((donation) => {
                      const checked = selection.includes(donation.donationId);
                      return (
                        <li
                          key={donation.donationId}
                          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                            checked ? 'bg-[#ecf5f1]' : 'hover:bg-[#f4f9fa]'
                          }`}
                        >
                          <label className="flex flex-1 cursor-pointer items-start gap-3">
                            <input
                              className="mt-1 h-4 w-4 accent-[#245245]"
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
                              <span className="block font-mono text-sm font-semibold text-[#1b423a]">
                                {donation.donationId}
                              </span>
                              <span className="mt-0.5 block text-sm text-[#3d5a53]">
                                {donation.declaredItems.map((item) => `${item.quantity} ${label(item.category)}`).join(', ')}
                              </span>
                            </span>
                          </label>
                          {isAdmin ? (
                            <Photo donationId={donation.donationId} />
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-[#5d7670]">
                              <ShieldCheck size={13} aria-hidden="true" /> Photo unlocks after batch claim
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

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e3eeef] pt-4">
              <p className="text-sm text-[#5d7670]">
                {selection.length > 0 ? (
                  <>
                    <strong className="font-semibold text-[#1b423a]">{selection.length}</strong>{' '}
                    {selection.length === 1 ? 'donation' : 'donations'} selected ({selectedGarments} declared garments)
                  </>
                ) : (
                  'Check one or more donations above to form a collection batch.'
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
                {create.isPending ? 'Creating batch…' : 'Create collection batch'}
                <ArrowRight size={15} aria-hidden="true" />
              </Button>
            </div>
          </section>
        )}

        {/* BATCHES TAB */}
        {tab === 'Batches' && (
          <QueryContent query={tasks}>
            {({ batches: taskBatches }) => (
              <section className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-medium text-[#1b423a]">Collection batches</h2>
                  <p className="text-sm text-[#5d7670]">
                    Claim an open batch, confirm physical collection at the bin, then verify usable vs. damaged clothing.
                  </p>
                </div>
                {taskBatches.length === 0 ? (
                  <EmptyState
                    icon={<PackageCheck size={22} />}
                    title="No collection batches yet"
                    description="Create your first collection batch from the campus bin queue."
                    action={
                      <Button variant="pine" size="sm" onClick={() => setTab('Bin Queue')}>
                        Open bin queue
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-4">
                    {taskBatches.map((batch) => (
                      <BatchCard key={batch.id} batch={batch} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </QueryContent>
        )}

        {/* DELIVERIES TAB */}
        {tab === 'Deliveries' && (
          <QueryContent query={tasks}>
            {({ deliveries: taskDeliveries }) => (
              <section className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-medium text-[#1b423a]">Assigned delivery runs</h2>
                  <p className="text-sm text-[#5d7670]">
                    Pick up reserved clothing from the listed campus storage points and mark the shipment dispatched.
                  </p>
                </div>
                {taskDeliveries.length === 0 ? (
                  <EmptyState
                    icon={<Truck size={22} />}
                    title="No delivery runs assigned"
                    description="Approved NGO shipments assigned to you by a campus administrator will appear here."
                  />
                ) : (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {taskDeliveries.map((delivery) => (
                      <DeliveryTask key={delivery.id} delivery={delivery} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </QueryContent>
        )}

        {/* INVENTORY TAB */}
        {tab === 'Inventory' && (
          <section className="portal-card space-y-4">
            <div>
              <h2 className="font-display text-2xl font-medium text-[#1b423a]">Verified campus stock</h2>
              <p className="text-sm text-[#5d7670]">
                Live garment totals across all drop points. Only inspected, usable clothing enters available stock.
              </p>
            </div>
            <QueryContent query={inventory}>
              {(rows) => <InventoryTable rows={rows} staff />}
            </QueryContent>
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
        {open ? 'Hide photo' : 'View sanitized photo'}
      </Button>
      {open && loading && (
        <p role="status" className="text-xs text-[#5d7670]">
          Loading sanitized photo…
        </p>
      )}
      {open && error && (
        <p role="alert" className="text-xs font-medium text-[#9b2226]">
          {error}
        </p>
      )}
      {open && source && (
        <img
          className="max-h-60 max-w-full rounded-xl border border-[#d4e3e5] shadow-sm"
          src={source}
          alt="Sanitized clothing donation photo"
        />
      )}
    </div>
  );
}

function BatchCard({ batch }: { batch: Batch }) {
  const action = useStaffAction();
  const isAdmin = authProvider.getUserRole() === 'ADMIN';
  const [usable, setUsable] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const path = '/collection-batches/' + encodeURIComponent(batch.id);
  const location = DROP_LOCATIONS.find((point) => point.locationId === batch.locationId);

  const stepIndex =
    batch.status === 'VERIFIED'
      ? 3
      : batch.status === 'COLLECTED'
        ? 2
        : batch.assigned
          ? 1
          : 0;

  return (
    <article className="portal-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-xl font-medium text-[#1b423a]">
            {location?.locationName ?? batch.locationId} · {batch.donationIds.length}{' '}
            {batch.donationIds.length === 1 ? 'donation' : 'donations'}
          </h3>
          <p className="mt-0.5 break-all font-mono text-xs text-[#5d7670]">{batch.id}</p>
        </div>
        <Badge tone={batch.status === 'VERIFIED' ? 'teal' : batch.status === 'COLLECTED' ? 'amber' : 'indigo'}>
          {batch.status === 'CREATED' && batch.assigned ? 'Assigned' : label(batch.status)}
        </Badge>
      </div>

      {batch.status !== 'CANCELLED' && (
        <StepTrack steps={['Created', 'Assigned', 'Collected', 'Verified']} currentIndex={stepIndex} />
      )}

      <details className="rounded-xl border border-[#dce8e9] bg-[#f8fbfb] p-3.5">
        <summary className="cursor-pointer text-sm font-semibold text-[#1b423a]">
          Donation items & sanitized photographs ({batch.donations.length})
        </summary>
        <ul className="mt-2 divide-y divide-[#e3eeef]">
          {batch.donations.map((donation) => (
            <li key={donation.donationId} className="space-y-2 py-3 first:pt-1 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-xs font-semibold text-[#1b423a]">{donation.donationId}</p>
                <p className="text-sm text-[#3d5a53]">
                  {donation.declaredItems.map((row) => `${row.quantity} ${label(row.category)}`).join(', ')}
                </p>
              </div>
              {(batch.assigned || isAdmin) ? (
                <Photo donationId={donation.donationId} />
              ) : (
                <p className="text-xs text-[#5d7670]">Claim this batch first to unlock donation photographs.</p>
              )}
            </li>
          ))}
        </ul>
      </details>

      {batch.status === 'CREATED' &&
        (batch.assigned || !isAdmin ? (
          <Button
            variant={batch.assigned ? 'pine' : 'warm'}
            disabled={action.isPending}
            onClick={() => action.mutate({ path: path + (batch.assigned ? '/collect' : '/assign') })}
          >
            {action.isPending
              ? 'Updating…'
              : batch.assigned
                ? 'Confirm physical pickup'
                : 'Claim & assign to me'}
            <ArrowRight size={15} aria-hidden="true" />
          </Button>
        ) : (
          <p className="text-sm text-[#5d7670]">Assign a volunteer from the Admin portal → Collections tab.</p>
        ))}

      {batch.status === 'COLLECTED' && (
        <form
          className="space-y-4 border-t border-[#e3eeef] pt-4"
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
          <div>
            <h4 className="font-display text-base font-medium text-[#1b423a]">Physical inspection checklist</h4>
            <p className="text-xs text-[#5d7670]">
              Enter usable quantities for each declared item. Only usable garments enter verified inventory.
            </p>
          </div>
          {batch.donations.map(({ donationId, declaredItems }) => (
            <fieldset key={donationId} className="space-y-2.5 rounded-xl border border-[#dce8e9] bg-[#f7fbfb] p-3.5">
              <legend className="px-1.5 font-mono text-xs font-semibold text-[#1b423a]">{donationId}</legend>
              {declaredItems.map(({ category, quantity }) => {
                const key = donationId + ':' + category;
                const rejected = quantity - Number(usable[key] ?? quantity);
                return (
                  <div key={category} className="grid gap-3 rounded-xl bg-white p-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-[#1b423a]">
                      <span className="capitalize">{label(category)}</span> usable (of {quantity} declared)
                      <input
                        className="portal-field mt-1 bg-[#f8fbfb] font-mono"
                        type="number"
                        min="0"
                        max={quantity}
                        required
                        value={usable[key] ?? quantity}
                        onChange={(event) => setUsable({ ...usable, [key]: event.target.value })}
                      />
                    </label>
                    {rejected > 0 && (
                      <label className="text-xs font-semibold text-[#8d2327]">
                        Reason for rejecting {rejected}
                        <input
                          className="portal-field mt-1 bg-white"
                          maxLength={200}
                          required
                          placeholder="e.g. Torn, damp, or soiled"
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
          <Button type="submit" variant="pine" disabled={action.isPending}>
            <CheckCircle2 size={16} aria-hidden="true" />
            {action.isPending ? 'Recording verification…' : 'Verify & add usable stock to inventory'}
          </Button>
        </form>
      )}

      {batch.status === 'VERIFIED' && <StatusBadge status="VERIFIED" />}
      <ActionError error={action.error} />
    </article>
  );
}

function DeliveryTask({ delivery }: { delivery: Delivery }) {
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
    delivery.status === 'ASSIGNED'
      ? 0
      : delivery.status === 'PICKED_UP'
        ? 1
        : delivery.status === 'IN_TRANSIT'
          ? 2
          : 3;

  return (
    <article className="portal-card flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-medium capitalize text-[#1b423a]">
            {label(delivery.status)}
          </h3>
          <Badge tone={delivery.status === 'DELIVERED' ? 'teal' : delivery.status === 'DISCREPANCY' ? 'red' : 'amber'}>
            {label(delivery.status)}
          </Badge>
        </div>

        <p className="break-all font-mono text-xs text-[#5d7670]">Request {delivery.requestId}</p>

        <StepTrack
          steps={['Assigned', 'Picked up', 'In transit', delivery.status === 'DISCREPANCY' ? 'Discrepancy' : 'Delivered']}
          currentIndex={stepIndex}
          issueIndex={delivery.status === 'DISCREPANCY' ? 3 : undefined}
        />

        <p className="text-sm font-medium text-[#1b423a]">
          {delivery.items.map((row) => `${row.quantity} ${label(row.category)}`).join(', ')}
        </p>

        {delivery.reservedAllocations?.length > 0 && (
          <div className="rounded-xl border border-[#e3eeef] bg-[#f7fbfb] p-3 text-xs text-[#3d5a53]">
            <p className="font-semibold text-[#1b423a]">Pickup breakdown by drop point</p>
            <ul className="mt-1 space-y-1">
              {delivery.reservedAllocations.map((row) => {
                const loc = DROP_LOCATIONS.find((point) => point.locationId === row.locationId);
                return (
                  <li key={row.locationId + row.category} className="flex items-center justify-between gap-2">
                    <span>{loc?.locationName ?? row.locationId}</span>
                    <span className="font-mono font-semibold">
                      {row.quantity} {label(row.category === 'WINTER_JACKETS' ? 'jackets' : row.category)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-[#e8f1f1] pt-3">
        {next && (
          <Button
            variant={next === 'pickup' ? 'pine' : 'warm'}
            className="w-full"
            disabled={action.isPending}
            onClick={() => action.mutate({ path: '/volunteers/deliveries/' + encodeURIComponent(delivery.id) + '/' + next })}
          >
            {action.isPending
              ? 'Updating…'
              : next === 'pickup'
                ? 'Confirm storage pickup'
                : 'Mark dispatched (in transit)'}
            <ArrowRight size={15} aria-hidden="true" />
          </Button>
        )}
        {delivery.status === 'IN_TRANSIT' && (
          <p className="text-xs font-medium text-[#0f6b5d]">
            Dispatched — waiting for partner NGO to confirm receipt.
          </p>
        )}
        <ActionError error={action.error} />
      </div>
    </article>
  );
}
