import { usePortalTab } from '@/components/shared/portalNavigation';
import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ClipboardCheck,
  Gift,
  LayoutDashboard,
  Package,
  QrCode,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react';
import { PortalShell, type SidebarNavGroup } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { NgoRequestStatusBadge } from '@/features/ngo/components/NgoRequestStatusBadge';
import type { NgoRequestRecord } from '@/features/ngo/types/ngo-request.types';
import { RegistrationReview } from './RegistrationReview';
import { DropPointQr } from './DropPointQr';
import {
  ActionError,
  itemSummary,
  EmptyState,
  InventoryTable,
  KpiCard,
  PageTitle,
  QueryContent,
  StepTrack,
} from './OperationsParts';
import {
  label,
  useStaffAction,
  useStaffQuery,
  type Batch,
  type Dashboard,
  type RegistrationRecord,
  type StaffAccount,
  type StockRow,
} from './operations-api';

const adminTabs = [
  'Overview', 'Registrations', 'Requests', 'Donations', 'Collections',
  'Inventory', 'Deliveries', 'Directory', 'Analytics', 'Activity',
] as const;
type AdminTab = typeof adminTabs[number];

export function AdminPage() {
  const dashboard = useStaffQuery<Dashboard>('/admin/dashboard');
  const registrationQuery = useStaffQuery<RegistrationRecord[]>('/admin/registration-requests');
  const { tab, setTab } = usePortalTab(adminTabs);

  const data = dashboard.data;
  const registrations = registrationQuery.data ?? data?.registrations ?? [];
  const pendingRegistrations = registrations.filter((r) => r.status === 'PENDING' || r.status === 'APPROVING');
  const pendingRequests = data?.requests.filter((r) => r.status === 'PENDING') ?? [];
  const activeBatches = data?.batches.filter((b) => b.status === 'CREATED' || b.status === 'COLLECTED') ?? [];
  const activeDeliveries =
    data?.deliveries.filter((d) => ['PENDING_ASSIGNMENT', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(d.status)) ?? [];
  const discrepancyDeliveries = data?.deliveries.filter((d) => d.status === 'DISCREPANCY') ?? [];

  const sidebarGroups: SidebarNavGroup[] = [
    {
      label: 'Review',
      items: [
        {
          key: 'Overview',
          label: 'Overview',
          icon: <LayoutDashboard size={16} strokeWidth={1.7} />,
          active: tab === 'Overview',
          onClick: () => setTab('Overview'),
        },
        {
          key: 'Registrations',
          label: 'Account requests',
          icon: <UserPlus size={16} strokeWidth={1.7} />,
          count: pendingRegistrations.length,
          alert: pendingRegistrations.length > 0,
          active: tab === 'Registrations',
          onClick: () => setTab('Registrations'),
        },
        {
          key: 'Requests',
          label: 'Stock requests',
          icon: <ClipboardCheck size={16} strokeWidth={1.7} />,
          count: pendingRequests.length,
          alert: pendingRequests.length > 0,
          active: tab === 'Requests',
          onClick: () => setTab('Requests'),
        },
      ],
    },
    {
      label: 'Operations',
      items: [
        {
          key: 'Donations',
          label: 'Donations',
          icon: <Gift size={16} strokeWidth={1.7} />,
          active: tab === 'Donations',
          onClick: () => setTab('Donations'),
        },
        {
          key: 'Collections',
          label: 'Collections',
          icon: <Package size={16} strokeWidth={1.7} />,
          count: activeBatches.length,
          active: tab === 'Collections',
          onClick: () => setTab('Collections'),
        },
        {
          key: 'Inventory',
          label: 'Inventory',
          icon: <Boxes size={16} strokeWidth={1.7} />,
          active: tab === 'Inventory',
          onClick: () => setTab('Inventory'),
        },
        {
          key: 'Deliveries',
          label: 'Deliveries',
          icon: <Truck size={16} strokeWidth={1.7} />,
          count: activeDeliveries.length,
          alert: discrepancyDeliveries.length > 0,
          active: tab === 'Deliveries',
          onClick: () => setTab('Deliveries'),
        },
      ],
    },
    {
      label: 'Directory & Audit',
      items: [
        {
          key: 'Directory',
          label: 'Accounts & QRs',
          icon: <QrCode size={16} strokeWidth={1.7} />,
          active: tab === 'Directory',
          onClick: () => setTab('Directory'),
        },
        {
          key: 'Analytics',
          label: 'Analytics',
          icon: <BarChart3 size={16} strokeWidth={1.7} />,
          active: tab === 'Analytics',
          onClick: () => setTab('Analytics'),
        },
        {
          key: 'Activity',
          label: 'Audit log',
          icon: <Activity size={16} strokeWidth={1.7} />,
          active: tab === 'Activity',
          onClick: () => setTab('Activity'),
        },
        {
          key: 'volunteer-desk',
          label: 'Volunteer view',
          icon: <Users size={16} strokeWidth={1.7} />,
          to: '/volunteer',
        },
        {
          key: 'notifications',
          label: 'Notifications',
          icon: <Bell size={16} strokeWidth={1.7} />,
          to: '/admin/notifications',
          isNotifications: true,
        },
      ],
    },
  ];

  const title = sidebarGroups.flatMap((group) => group.items).find((item) => item.active)?.label ?? tab;

  return (
    <PortalShell section="Admin portal" signedIn sidebarGroups={sidebarGroups}>
      <div className="space-y-6">
        <QueryContent query={dashboard}>
          {(loaded) => {
            const urgentPendingRequests = pendingRequests.filter((r) => r.urgent);
            const approvedUnassignedRequests = loaded.requests.filter(
              (r) =>
                (r.status === 'APPROVED' || r.status === 'PARTIALLY_APPROVED') &&
                !loaded.deliveries.some((d) => d.requestId === r.requestId),
            );
            const pendingDonations = loaded.donations.filter((d) => d.status === 'PENDING_COLLECTION');
            const unassignedBatches = loaded.batches.filter((b) => b.status === 'CREATED' && !b.assigned);
            const unassignedDeliveries = loaded.deliveries.filter((d) => d.status === 'PENDING_ASSIGNMENT');
            const totalDelivered = loaded.inventory.reduce((sum, row) => sum + row.delivered, 0);
            const totalMissing = loaded.inventory.reduce((sum, row) => sum + row.missing, 0);
            const queues: { tab: AdminTab; label: string; count: number; urgent?: number }[] = [
              { tab: 'Registrations', label: 'Account requests', count: pendingRegistrations.length },
              { tab: 'Requests', label: 'Stock requests', count: pendingRequests.length, urgent: urgentPendingRequests.length },
              { tab: 'Requests', label: 'Approved requests without a delivery', count: approvedUnassignedRequests.length },
              { tab: 'Donations', label: 'Donations awaiting pickup', count: pendingDonations.length },
              { tab: 'Collections', label: 'Unassigned collections', count: unassignedBatches.length },
              { tab: 'Deliveries', label: 'Unassigned deliveries', count: unassignedDeliveries.length },
              { tab: 'Deliveries', label: 'Delivery discrepancies', count: discrepancyDeliveries.length },
            ];
            const work = queues.filter((item) => item.count > 0);

            return (
              <>
                <PageTitle title={title} />

                {tab === 'Overview' && (
                  <div className="grid items-start gap-5 xl:grid-cols-2">
                    <section className="portal-card">
                      <h2 className="portal-card-title mb-2">Needs attention</h2>
                      {work.length === 0 && <EmptyState title="No pending work" />}
                      {work.map((item) => (
                        <button
                          type="button"
                          key={item.label}
                          className="portal-list-row"
                          onClick={() => setTab(item.tab)}
                        >
                          <span className="flex-1">{item.label}</span>
                          {Boolean(item.urgent) && (
                            <Badge tone="red">{item.urgent} urgent</Badge>
                          )}
                          <span className="font-semibold">{item.count}</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                      ))}
                    </section>

                    <section className="portal-card">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h2 className="portal-card-title">Drop points</h2>
                        <Button variant="ghost" size="sm" onClick={() => setTab('Directory')}>Manage QRs</Button>
                      </div>
                      <table className="w-full text-left text-sm tabular-nums">
                        <thead className="text-[#59716f]">
                          <tr>
                            <th scope="col" className="font-medium">Location</th>
                            <th scope="col" className="pl-3 text-right font-medium">Waiting</th>
                            <th scope="col" className="pl-3 text-right font-medium">In stock</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ebf2f3]">
                          {loaded.locations.map((point) => {
                            const waiting = pendingDonations.filter((d) => d.locationId === point.locationId);
                            const available = loaded.inventoryByLocation
                              .filter((row) => row.locationId === point.locationId)
                              .reduce((sum, row) => sum + row.available, 0);
                            return (
                              <tr key={point.locationId}>
                                <th scope="row" className="py-4 pr-2 font-medium">
                                  {point.locationName} {!point.active && <Badge tone="neutral">Paused</Badge>}
                                </th>
                                <td className="text-right">{waiting.length}</td>
                                <td className="text-right">{available}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <Button variant="secondary" size="sm" onClick={() => setTab('Inventory')}>
                        View inventory <ArrowRight size={14} />
                      </Button>
                    </section>
                  </div>
                )}

                {tab === 'Registrations' && <RegistrationReview initialRows={registrations} />}

                {tab === 'Requests' && (
                  <section className="space-y-4" aria-label="Stock requests">
                    {loaded.requests.length === 0 ? (
                      <EmptyState title="No NGO stock requests yet" />
                    ) : (
                      [...loaded.requests]
                        .reverse()
                        .map((request) => (
                          <RequestReview
                            key={request.requestId}
                            request={request}
                            assigned={loaded.deliveries.some((delivery) => delivery.requestId === request.requestId)}
                            volunteers={loaded.volunteers}
                            ngos={loaded.ngos}
                            inventory={loaded.inventory}
                          />
                        ))
                    )}
                  </section>
                )}

                {tab === 'Donations' && (
                  <section className="portal-card space-y-4">
                    {loaded.donations.length === 0 ? (
                      <EmptyState
                        title="No donations submitted yet"
                        action={
                          <Button variant="secondary" size="sm" onClick={() => setTab('Directory')}>
                            View drop-point QRs
                          </Button>
                        }
                      />
                    ) : (
                      <ul className="divide-y divide-[#ebf2f3]">
                        {loaded.donations.map((row) => (
                          <li key={row.donationId} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                            <div>
                              <p className="font-mono text-sm font-semibold text-[#214b43]">{row.donationId}</p>
                              <p className="mt-0.5 text-sm text-[#59716f]">
                                <strong className="font-medium text-[#214b43]">{row.locationName}</strong> ·{' '}
                                {itemSummary(row.declaredItems)}
                              </p>
                            </div>
                            <StatusBadge status={row.status} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}

                {tab === 'Collections' && (
                  <section className="space-y-4">
                    {loaded.batches.length === 0 ? (
                      <EmptyState title="No collection batches yet" />
                    ) : (
                      <div className="grid gap-4 lg:grid-cols-2">
                        {loaded.batches.map((batch) => (
                          <CollectionManagement key={batch.id} batch={batch} volunteers={loaded.volunteers} />
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {tab === 'Inventory' && (
                  <section className="space-y-5">
                    <div className="portal-card space-y-5">
                      <InventoryTable rows={loaded.inventory} staff />
                      <StockAdjustment rows={loaded.inventory} locations={loaded.locations} />
                    </div>
                    <div className="portal-card space-y-4">
                      <h2 className="portal-card-title text-lg">Stock by drop point</h2>
                      <div className="space-y-4">
                        {loaded.locations.map((location) => {
                          const rows = loaded.inventoryByLocation.filter(
                            (row) =>
                              row.locationId === location.locationId &&
                              row.available + row.reserved + row.pickedUp + row.inTransit + row.delivered + row.missing > 0,
                          );
                          return (
                            <section key={location.locationId} className="space-y-2 border-t border-[#ebf2f3] pt-4 first:border-t-0 first:pt-0">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-[15px] font-semibold text-[#214b43]">
                                  {location.locationName}{' '}
                                  <span className="font-mono text-xs font-normal text-[#59716f]">{location.locationId}</span>
                                </h3>
                                {location.storageNote && (
                                  <span className="text-xs text-[#59716f]">Storage: {location.storageNote}</span>
                                )}
                              </div>
                              {rows.length === 0 ? (
                                <p className="text-sm text-[#59716f]">No verified stock recorded at this drop point yet.</p>
                              ) : (
                                <InventoryTable rows={rows} staff />
                              )}
                            </section>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                )}

                {tab === 'Deliveries' && (
                  <section className="portal-card space-y-4">
                    {loaded.deliveries.length === 0 ? (
                      <EmptyState
                        title="No deliveries created yet"
                        action={
                          <Button variant="secondary" size="sm" onClick={() => setTab('Requests')}>
                            Go to stock requests
                          </Button>
                        }
                      />
                    ) : (
                      <ul className="divide-y divide-[#ebf2f3]">
                        {loaded.deliveries.map((row) => {
                          const ngoAccount = loaded.ngos.find((account) => account.id === row.ngoId);
                          const volAccount = loaded.volunteers.find((account) => account.id === row.assignedVolunteerId);
                          return (
                            <li key={row.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-[#214b43]">{ngoAccount?.name ?? row.ngoId}</p>
                                  <details className="mt-1 break-all text-xs text-[#59716f]">
                                    <summary className="cursor-pointer">Reference numbers</summary>
                                    <p>Request {row.requestId}</p>
                                    <p>Delivery {row.id}</p>
                                  </details>
                                </div>
                                <Badge
                                  tone={
                                    row.status === 'DELIVERED'
                                      ? 'teal'
                                      : row.status === 'DISCREPANCY'
                                        ? 'red'
                                        : row.status === 'IN_TRANSIT'
                                          ? 'amber'
                                          : 'indigo'
                                  }
                                >
                                  {label(row.status)}
                                </Badge>
                              </div>
                              <p className="text-sm text-[#3f5956]">
                                {itemSummary(row.items)}
                              </p>
                              <p className="text-xs text-[#59716f]">
                                Assigned volunteer: <strong className="text-[#214b43]">{volAccount?.name ?? 'Unassigned'}</strong>
                              </p>
                              {row.status === 'PENDING_ASSIGNMENT' && (
                                <DeliveryAssignment deliveryId={row.id} volunteers={loaded.volunteers} />
                              )}
                              {row.discrepancy && (
                                <p className="rounded-lg border border-[#e6c6c4] bg-[#f9eceb] px-3 py-2 text-sm text-[#8e2e2b]">
                                  Discrepancy: {row.discrepancy}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}

                {tab === 'Directory' && (
                  <section className="grid grid-flow-dense gap-5 lg:grid-cols-12">
                    <div className="portal-card lg:col-span-4">
                      <DirectoryList title="Volunteers" group="volunteers" items={loaded.volunteers} />
                    </div>
                    <div className="portal-card lg:col-span-4">
                      <DirectoryList title="Partner NGOs" group="ngos" items={loaded.ngos} />
                    </div>
                    <div className="portal-card space-y-4 lg:col-span-4">
                      <div className="portal-card-head mb-0">
                        <div>
                          <h2 className="portal-card-title">Drop points & QRs</h2>
                        </div>
                      </div>
                      <ul className="space-y-3.5 text-[#3f5956]">
                        {loaded.locations.map((point) => (
                          <DropPointQr key={point.locationId} point={point} />
                        ))}
                      </ul>
                    </div>
                  </section>
                )}

                {tab === 'Analytics' && (
                  <section className="space-y-5">
                    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#dce6e8] bg-[#dce6e8] xl:grid-cols-4">
                      <KpiCard
                        label="Inspected donations"
                        value={
                          loaded.donations.filter((row) =>
                            ['VERIFIED', 'PARTIALLY_VERIFIED', 'REJECTED', 'COMPLETED'].includes(row.status),
                          ).length
                        }
                      />
                      <KpiCard
                        label="Completed deliveries"
                        value={loaded.deliveries.filter((row) => ['DELIVERED', 'DISCREPANCY'].includes(row.status)).length}
                      />
                      <KpiCard label="Items delivered" value={totalDelivered} />
                      <KpiCard
                        label="Items missing"
                        value={totalMissing}
                        warning={totalMissing > 0}
                      />
                    </div>
                    <div className="portal-card space-y-4">
                      <h2 className="portal-card-title text-lg">Available stock by category</h2>
                      {loaded.inventory.filter((row) => row.available > 0).length === 0 ? (
                        <p className="text-sm text-[#59716f]">Available stock appears after physical verification.</p>
                      ) : (
                        <div className="space-y-3">
                          {loaded.inventory
                            .filter((row) => row.available > 0)
                            .map((row) => {
                              const max = Math.max(1, ...loaded.inventory.map((item) => item.available));
                              return (
                                <div key={row.category} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-3 text-sm">
                                  <span className="font-medium capitalize text-[#214b43]">{label(row.category)}</span>
                                  <div className="portal-meter-track h-2.5">
                                    <div
                                      className="portal-meter-fill"
                                      style={{ width: `${Math.round((row.available / max) * 100)}%` }}
                                    />
                                  </div>
                                  <span className="text-right font-mono font-semibold tabular-nums text-[#28584a]">
                                    {row.available}
                                  </span>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {tab === 'Activity' && (
                  <section className="portal-card">
                    {loaded.audits.length === 0 ? (
                      <EmptyState title="No audit activity yet" />
                    ) : (
                      <ol className="divide-y divide-[#ebf2f3]">
                        {loaded.audits.map((event, index) => (
                          <li key={event.auditId ?? event.at + event.subject + index} className="py-3.5 first:pt-0 last:pb-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold capitalize text-[#214b43]">{label(event.action)}</p>
                              <Badge tone="neutral">{event.role}</Badge>
                            </div>
                            <p className="mt-1 break-all font-mono text-xs text-[#59716f]">
                              {event.subject} · {new Date(event.at).toLocaleString()}
                            </p>
                            {typeof event.metadata?.reason === 'string' && (
                              <p className="mt-1 text-sm text-[#3f5956]">{event.metadata.reason}</p>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                )}
              </>
            );
          }}
        </QueryContent>
      </div>
    </PortalShell>
  );
}

function DirectoryList({
  title,
  group,
  items,
}: {
  title: string;
  group: 'volunteers' | 'ngos';
  items: StaffAccount[];
}) {
  const action = useStaffAction();
  const [adding, setAdding] = useState(false);
  return (
    <div className="min-w-0 space-y-4">
      <div className="portal-card-head mb-0">
        <div className="flex items-center gap-2">
          {group === 'ngos' ? <Building2 size={16} className="text-[#92533d]" /> : <Users size={16} className="text-[#28584a]" />}
          <h2 className="portal-card-title">{title}</h2>
        </div>
        <span className="font-mono text-xs text-[#59716f]">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-[#59716f]">No {group === 'ngos' ? 'partner NGOs' : 'volunteers'} yet.</p>
      ) : (
        <ul className="divide-y divide-[#ebf2f3]">
          {items.map(({ id, name, email, active }) => (
            <li key={id} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-semibold text-[#214b43]">{name}</p>
                <Badge tone={active ? 'teal' : 'neutral'}>{active ? 'Active' : 'Paused'}</Badge>
              </div>
              <p className="break-all font-mono text-xs text-[#59716f]">{email}</p>
              <Button
                variant="secondary"
                size="sm"
                disabled={action.isPending}
                onClick={() =>
                  action.mutate({
                    path: '/admin/' + group + '/' + encodeURIComponent(id),
                    method: 'PATCH',
                    body: { active: !active },
                  })
                }
              >
                {active ? 'Pause account' : 'Resume account'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!adding && (
        <Button variant="pine" size="sm" onClick={() => setAdding(true)}>
          <UserPlus size={14} aria-hidden="true" /> Add {group === 'ngos' ? 'NGO' : 'volunteer'}
        </Button>
      )}
      {adding && (
        <form
          className="space-y-3 rounded-lg border border-[#dce6e8] bg-[#f4f8f9] p-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            action.mutate(
              {
                path: '/admin/' + group,
                body: { name: fields.get('name'), email: fields.get('email'), password: fields.get('password') },
              },
              { onSuccess: () => setAdding(false) },
            );
          }}
        >
          <label className="block text-xs font-semibold text-[#214b43]">
            Name
            <input className="portal-field mt-1 bg-white" name="name" required minLength={2} maxLength={100} />
          </label>
          <label className="block text-xs font-semibold text-[#214b43]">
            Email
            <input className="portal-field mt-1 bg-white" name="email" required type="email" autoComplete="off" />
          </label>
          <label className="block text-xs font-semibold text-[#214b43]">
            Initial password
            <input
              className="portal-field mt-1 bg-white"
              name="password"
              type="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
            />
            <span className="mt-1 block text-[11px] font-normal text-[#59716f]">
              10+ chars with uppercase, lowercase, number, and symbol.
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="pine" disabled={action.isPending}>
              Create account
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      <ActionError error={action.error} />
    </div>
  );
}

function CollectionManagement({ batch, volunteers }: { batch: Batch; volunteers: StaffAccount[] }) {
  const action = useStaffAction();
  const [assigned, setAssigned] = useState('');
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const stepIndex =
    batch.status === 'VERIFIED' ? 3 : batch.status === 'COLLECTED' ? 2 : batch.assigned ? 1 : 0;

  return (
    <article className="portal-card space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-[#214b43]">
          {batch.locationId} · {batch.donationIds.length} {batch.donationIds.length === 1 ? 'donation' : 'donations'}
        </h3>
        <Badge tone={batch.status === 'VERIFIED' ? 'teal' : batch.status === 'CANCELLED' ? 'red' : 'indigo'}>
          {batch.assigned && batch.status === 'CREATED' ? 'Assigned' : label(batch.status)}
        </Badge>
      </div>
      <p className="break-all font-mono text-xs text-[#59716f]">{batch.id}</p>
      {batch.status !== 'CANCELLED' && (
        <StepTrack steps={['Created', 'Assigned', 'Collected', 'Verified']} currentIndex={stepIndex} />
      )}
      {batch.assigned ? (
        <p className="text-sm text-[#496461]">
          Volunteer:{' '}
          <strong className="text-[#214b43]">
            {volunteers.find((actor) => actor.id === batch.assignedVolunteerId)?.name ?? batch.assignedVolunteerId}
          </strong>
        </p>
      ) : batch.status === 'CREATED' ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            action.mutate({ path: '/collection-batches/' + batch.id + '/assign', body: { volunteerId: assigned } });
          }}
        >
          <label className="text-xs font-semibold text-[#214b43]">
            Assign volunteer
            <select
              className="portal-field mt-1 bg-white"
              required
              value={assigned}
              onChange={(event) => setAssigned(event.target.value)}
            >
              <option value="">Select active volunteer</option>
              {volunteers
                .filter((row) => row.active)
                .map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
            </select>
          </label>
          <Button type="submit" variant="pine" size="sm" disabled={!assigned || action.isPending}>
            Assign collection
          </Button>
        </form>
      ) : null}

      {batch.status === 'CREATED' &&
        (!confirmingCancel ? (
          <Button variant="secondary" size="sm" disabled={action.isPending} onClick={() => setConfirmingCancel(true)}>
            Cancel batch
          </Button>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e6c6c4] bg-[#f9eceb] p-3 text-xs text-[#8e2e2b]">
            <span className="font-medium">Cancel batch and release its donations back to the drop bin queue?</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmingCancel(false)}>
                Keep
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={action.isPending}
                onClick={() =>
                  action.mutate(
                    { path: '/collection-batches/' + encodeURIComponent(batch.id) + '/cancel' },
                    { onSuccess: () => setConfirmingCancel(false) },
                  )
                }
              >
                Confirm cancel
              </Button>
            </div>
          </div>
        ))}

      {batch.inspections?.length ? (
        <div className="space-y-2 border-t border-[#ebf2f3] pt-3">
          {batch.inspections.map((inspection) => (
            <div key={inspection.donationId} className="text-xs text-[#496461]">
              <p className="font-mono font-semibold text-[#214b43]">{inspection.donationId}</p>
              {inspection.items.map((item) => (
                <p key={item.category} className="mt-0.5">
                  <span className="font-medium capitalize">{label(item.category)}</span> · {item.quantity} usable,{' '}
                  {item.rejected} rejected {item.reason && `(${item.reason})`}
                </p>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <ActionError error={action.error} />
    </article>
  );
}

function RequestReview({
  request,
  assigned,
  volunteers,
  ngos,
  inventory,
}: {
  request: NgoRequestRecord;
  assigned: boolean;
  volunteers: StaffAccount[];
  ngos: StaffAccount[];
  inventory: StockRow[];
}) {
  const action = useStaffAction();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const activeVolunteers = volunteers.filter((row) => row.active);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState('');
  const volunteerId = activeVolunteers.some((row) => row.id === selectedVolunteerId)
    ? selectedVolunteerId
    : (activeVolunteers[0]?.id ?? '');
  const ngoAccount = ngos.find((row) => row.id === request.ngoId);
  const availableByCategory = new Map(inventory.map((row) => [row.category, row.available]));
  const path = '/admin/requests/' + encodeURIComponent(request.requestId);

  return (
    <article className="portal-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-[#214b43]">
              {ngoAccount ? ngoAccount.name : request.ngoId}
            </h2>
            {request.urgent && <Badge tone="red">Urgent</Badge>}
            <NgoRequestStatusBadge status={request.status} />
          </div>
          <p className="mt-0.5 font-mono text-xs text-[#59716f]">
            {request.requestId}
            {ngoAccount ? ` · ${ngoAccount.email}` : ''} · {new Date(request.requestedAt).toLocaleString()}
          </p>
        </div>
      </div>

      {request.notes && (
        <p className="whitespace-pre-wrap break-words rounded-lg border border-[#ebf2f3] bg-[#f4f8f9] px-3.5 py-2.5 text-sm text-[#3f5956]">
          {request.notes}
        </p>
      )}

      {request.status === 'PENDING' ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            action.mutate({
              path: path + '/approve',
              body: { quantities: request.requestedItems.map((row) => Number(quantities[row.category] ?? row.quantity)) },
              once: true,
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            {request.requestedItems.map((row) => {
              const canonical = row.category === 'WINTER_JACKETS' ? 'jackets' : row.category.toLowerCase();
              const availableCount = availableByCategory.get(canonical);
              return (
                <label key={row.category} className="portal-card-subtle text-xs font-semibold text-[#214b43]">
                  <span className="capitalize">{label(row.category)}</span>
                  <span className="mt-0.5 block font-normal text-[#59716f]">
                    Requested {row.quantity}
                    {availableCount !== undefined ? ` · ${availableCount} available` : ''}
                  </span>
                  <input
                    className="portal-field mt-2 bg-white font-mono"
                    type="number"
                    required
                    min="0"
                    max={row.quantity}
                    value={quantities[row.category] ?? row.quantity}
                    onChange={(event) => setQuantities({ ...quantities, [row.category]: event.target.value })}
                  />
                </label>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="pine" disabled={action.isPending}>
              {action.isPending ? 'Reserving stock...' : 'Approve & reserve stock'}
            </Button>
            <Button variant="secondary" disabled={action.isPending} onClick={() => setRejecting(!rejecting)}>
              Reject request
            </Button>
          </div>
          {rejecting && (
            <div className="space-y-2.5 rounded-lg border border-[#e6c6c4] bg-[#f9eceb] p-3.5">
              <label className="block text-xs font-semibold text-[#8e2e2b]">
                Reason for rejection
                <textarea
                  className="portal-field mt-1 bg-white"
                  value={reason}
                  maxLength={500}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <Button
                size="sm"
                variant="danger"
                disabled={action.isPending || !reason.trim()}
                onClick={() => action.mutate({ path: path + '/reject', body: { reason } })}
              >
                Confirm rejection
              </Button>
            </div>
          )}
        </form>
      ) : (
        <p className="text-sm font-medium text-[#3f5956]">
          {itemSummary(request.approvedItems ?? request.requestedItems)}
        </p>
      )}

      {request.rejectionReason && (
        <p className="rounded-lg bg-[#f9eceb] px-3 py-2 text-sm text-[#8e2e2b]">
          Rejection reason: {request.rejectionReason}
        </p>
      )}

      {(request.status === 'APPROVED' || request.status === 'PARTIALLY_APPROVED') &&
        (assigned ? (
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1e6b5b]">
            <Truck size={15} aria-hidden="true" /> Delivery created — view in Deliveries
          </p>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2.5 border-t border-[#ebf2f3] pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              action.mutate({ path: '/admin/deliveries', body: { requestId: request.requestId, volunteerId }, once: true });
            }}
          >
            <label className="text-xs font-semibold text-[#214b43]">
              Delivery volunteer
              <select
                className="portal-field mt-1 bg-white"
                required
                value={volunteerId}
                onChange={(event) => setSelectedVolunteerId(event.target.value)}
              >
                <option value="">Select volunteer</option>
                {activeVolunteers.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="pine" type="submit" disabled={!volunteerId || action.isPending}>
              Create & assign delivery
            </Button>
          </form>
        ))}
      <ActionError error={action.error} />
    </article>
  );
}

function DeliveryAssignment({ deliveryId, volunteers }: { deliveryId: string; volunteers: StaffAccount[] }) {
  const action = useStaffAction();
  const [volunteerId, setVolunteerId] = useState('');
  return (
    <form
      className="flex flex-wrap items-end gap-2.5 border-t border-[#ebf2f3] pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        action.mutate({ path: '/admin/deliveries/' + deliveryId + '/assign', body: { volunteerId } });
      }}
    >
      <label className="text-xs font-semibold text-[#214b43]">
        Assign volunteer
        <select
          className="portal-field mt-1 bg-white"
          value={volunteerId}
          required
          onChange={(event) => setVolunteerId(event.target.value)}
        >
          <option value="">Select volunteer</option>
          {volunteers
            .filter((row) => row.active)
            .map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
        </select>
      </label>
      <Button type="submit" variant="pine" size="sm" disabled={!volunteerId || action.isPending}>
        Assign delivery
      </Button>
      <ActionError error={action.error} />
    </form>
  );
}

function StockAdjustment({ rows, locations }: { rows: StockRow[]; locations: Dashboard['locations'] }) {
  const action = useStaffAction();
  const [clientError, setClientError] = useState('');
  return (
    <form
      className="grid gap-3 border-t border-[#dce6e8] pt-5 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const delta = Number(fields.get('delta'));
        const reason = String(fields.get('reason') ?? '').trim();
        if (!Number.isInteger(delta) || delta === 0) {
          setClientError('Enter a non-zero whole number.');
          return;
        }
        if (!reason) {
          setClientError('Enter a reason for this adjustment.');
          return;
        }
        setClientError('');
        action.mutate(
          {
            method: 'PATCH',
            path: '/admin/inventory/' + encodeURIComponent(String(fields.get('category'))),
            body: { delta, reason, locationId: fields.get('locationId') },
            once: true,
          },
          { onSuccess: () => form.reset() },
        );
      }}
    >
      <div className="sm:col-span-2 lg:col-span-4">
        <h3 className="text-[15px] font-semibold text-[#214b43]">Audited stock adjustment</h3>
      </div>
      <label className="text-xs font-semibold text-[#214b43]">
        Stock location
        <select className="portal-field mt-1 bg-white" name="locationId">
          {locations.map((row) => (
            <option value={row.locationId} key={row.locationId}>
              {row.locationName}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-semibold text-[#214b43]">
        Category
        <select className="portal-field mt-1 bg-white" name="category">
          {rows.map(({ category }) => (
            <option key={category} value={category}>
              {label(category)}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-semibold text-[#214b43]">
        Quantity change (+ / -)
        <input className="portal-field mt-1 bg-white font-mono" name="delta" type="number" required min="-5000" max="5000" />
      </label>
      <label className="text-xs font-semibold text-[#214b43]">
        Audit reason
        <input className="portal-field mt-1 bg-white" name="reason" required maxLength={200} placeholder="Recount after sorting" />
      </label>
      <div className="space-y-2 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="pine" disabled={action.isPending}>
          {action.isPending ? 'Saving...' : 'Save adjustment'}
        </Button>
        {clientError && (
          <p className="portal-error" role="alert">
            {clientError}
          </p>
        )}
        <ActionError error={action.error} />
        {action.isSuccess && (
          <p role="status" className="text-sm font-medium text-[#1e6b5b]">
            Adjustment saved to inventory and audit log.
          </p>
        )}
      </div>
    </form>
  );
}
