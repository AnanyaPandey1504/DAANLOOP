import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Gift,
  LayoutDashboard,
  MapPin,
  Package,
  QrCode,
  ShieldCheck,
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
import { RegistrationCard, RegistrationReview } from './RegistrationReview';
import { DropPointQr } from './DropPointQr';
import {
  ActionError,
  EmptyState,
  InventoryTable,
  KpiCard,
  PortalHero,
  QueryContent,
  StepTrack,
  usePortalReveal,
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

type AdminTab =
  | 'Overview'
  | 'Registrations'
  | 'Requests'
  | 'Donations'
  | 'Collections'
  | 'Inventory'
  | 'Deliveries'
  | 'Directory'
  | 'Analytics'
  | 'Activity';

const tabTitles: Record<AdminTab, { title: string; desc: string }> = {
  Overview: {
    title: 'Operations command',
    desc: 'Approve volunteer and NGO requests, allocate verified clothing, and monitor campus drop points.',
  },
  Registrations: {
    title: 'Account registrations',
    desc: 'Verify volunteer and partner NGO applications and activate their portal credentials.',
  },
  Requests: {
    title: 'NGO stock requests',
    desc: 'Approve or partially approve incoming requests with atomic location-level stock reservations.',
  },
  Donations: {
    title: 'Submitted donations',
    desc: 'Anonymous campus clothing drops across all three bins with zero donor identity stored.',
  },
  Collections: {
    title: 'Collection batches',
    desc: 'Assign student volunteers to open batches or cancel uncollected runs to release donations.',
  },
  Inventory: {
    title: 'Campus inventory',
    desc: 'Track verified garments across statuses and record audited location adjustments.',
  },
  Deliveries: {
    title: 'Deliveries & dispatch',
    desc: 'Follow approved shipments from volunteer assignment through NGO confirmation.',
  },
  Directory: {
    title: 'People & drop points',
    desc: 'Manage active volunteer and NGO accounts, print QR codes, and set storage notes.',
  },
  Analytics: {
    title: 'Distribution analytics',
    desc: 'Review inspection throughput, completed handovers, and current stock distribution.',
  },
  Activity: {
    title: 'Audit log',
    desc: 'Chronological ledger of account reviews, verifications, reservations, and stock changes.',
  },
};

export function AdminPage() {
  const dashboard = useStaffQuery<Dashboard>('/admin/dashboard');
  const registrationQuery = useStaffQuery<RegistrationRecord[]>('/admin/registration-requests');
  const [tab, setTab] = useState<AdminTab>('Overview');
  const revealRef = usePortalReveal([tab, dashboard.isSuccess]);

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
      label: 'Command',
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

  const primaryAction =
    pendingRegistrations.length > 0 && tab !== 'Registrations' ? (
      <Button variant="warm" size="sm" onClick={() => setTab('Registrations')}>
        <UserPlus size={15} aria-hidden="true" />
        Review {pendingRegistrations.length} account {pendingRegistrations.length === 1 ? 'request' : 'requests'}
      </Button>
    ) : (
      <Button variant="pine" size="sm" onClick={() => setTab('Requests')}>
        <ClipboardCheck size={15} aria-hidden="true" />
        Stock requests
      </Button>
    );

  return (
    <PortalShell section="Admin portal" signedIn sidebarGroups={sidebarGroups} headerAction={primaryAction}>
      <div ref={revealRef} className="space-y-6">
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
            const totalAvailable = loaded.inventory.reduce((sum, row) => sum + row.available, 0);
            const totalReserved = loaded.inventory.reduce((sum, row) => sum + row.reserved, 0);
            const totalInTransit = loaded.inventory.reduce((sum, row) => sum + row.pickedUp + row.inTransit, 0);
            const totalDelivered = loaded.inventory.reduce((sum, row) => sum + row.delivered, 0);
            const totalMissing = loaded.inventory.reduce((sum, row) => sum + row.missing, 0);
            const pipelineMax = Math.max(1, totalAvailable, totalReserved, totalInTransit, totalDelivered);

            return (
              <>
                <PortalHero
                  title={tabTitles[tab].title}
                  description={tabTitles[tab].desc}
                  actions={
                    tab === 'Overview' ? (
                      <>
                        <Button variant="secondary" size="sm" onClick={() => setTab('Directory')}>
                          <QrCode size={15} aria-hidden="true" /> Drop-point QRs
                        </Button>
                        <Button variant="pine" size="sm" onClick={() => setTab('Inventory')}>
                          <Boxes size={15} aria-hidden="true" /> Adjust stock
                        </Button>
                      </>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => setTab('Overview')}>
                        <LayoutDashboard size={15} aria-hidden="true" /> Back to overview
                      </Button>
                    )
                  }
                />

                {pendingRegistrations.length > 0 && tab === 'Overview' && (
                  <div className="portal-alert-strip" role="region" aria-label="Pending account requests" data-reveal>
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#92533d] text-white">
                        <UserPlus size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[#6d3a28]">
                          {pendingRegistrations.length}{' '}
                          {pendingRegistrations.length === 1
                            ? 'account request awaiting approval'
                            : 'account requests awaiting approval'}
                        </p>
                        <p className="text-xs text-[#7f4935]">
                          {pendingRegistrations
                            .slice(0, 3)
                            .map((r) => `${r.role === 'NGO' ? r.affiliation : r.name} (${r.role})`)
                            .join(', ')}
                          {pendingRegistrations.length > 3 ? ` and ${pendingRegistrations.length - 3} more` : ''}
                        </p>
                      </div>
                    </div>
                    <Button variant="warm" size="sm" onClick={() => setTab('Registrations')}>
                      Open queue <ArrowRight size={14} aria-hidden="true" />
                    </Button>
                  </div>
                )}

                {tab === 'Overview' && (
                  <>
                    {/* 4-column balanced KPI ledger */}
                    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                      <KpiCard
                        label="Account requests"
                        value={pendingRegistrations.length}
                        hint={
                          pendingRegistrations.length > 0
                            ? `${pendingRegistrations.filter((r) => r.role === 'VOLUNTEER').length} volunteer, ${pendingRegistrations.filter((r) => r.role === 'NGO').length} NGO pending`
                            : 'All applications reviewed'
                        }
                        icon={<UserPlus size={17} />}
                        tone={pendingRegistrations.length > 0 ? 'warm' : 'default'}
                        onClick={() => setTab('Registrations')}
                      />
                      <KpiCard
                        label="Pending stock requests"
                        value={pendingRequests.length}
                        hint={
                          urgentPendingRequests.length > 0
                            ? `${urgentPendingRequests.length} marked urgent`
                            : `${approvedUnassignedRequests.length} awaiting dispatch`
                        }
                        icon={<ClipboardCheck size={17} />}
                        tone={pendingRequests.length > 0 ? 'warm' : 'default'}
                        onClick={() => setTab('Requests')}
                      />
                      <KpiCard
                        label="Verified stock ready"
                        value={totalAvailable}
                        hint={`${totalReserved} reserved, ${totalDelivered} delivered`}
                        icon={<Boxes size={17} />}
                        tone="verified"
                        onClick={() => setTab('Inventory')}
                      />
                      <KpiCard
                        label="Active deliveries"
                        value={activeDeliveries.length}
                        hint={
                          discrepancyDeliveries.length > 0
                            ? `${discrepancyDeliveries.length} discrepancy reported`
                            : `${pendingDonations.length} drops waiting at bins`
                        }
                        icon={<Truck size={17} />}
                        tone={discrepancyDeliveries.length > 0 ? 'warm' : 'default'}
                        onClick={() => setTab('Deliveries')}
                      />
                    </div>

                    {/* Gapless 12-column Bento Grid: 8+4, 7+5, 4+4+4 */}
                    <div className="grid grid-flow-dense grid-cols-1 gap-5 lg:grid-cols-12">
                      {/* Row 1: Account requests (8) + Stock pipeline (4) */}
                      <section className="portal-card lg:col-span-8" data-reveal>
                        <div className="portal-card-head">
                          <h2 className="portal-card-title">Pending account requests</h2>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Registrations')}>
                            All requests ({registrations.length}) <ArrowRight size={14} aria-hidden="true" />
                          </Button>
                        </div>
                        {pendingRegistrations.length === 0 ? (
                          <EmptyState
                            icon={<UserPlus size={20} />}
                            title="All applicants reviewed"
                            description="New volunteer and partner NGO signup requests will show up right here for one-click activation."
                            action={
                              <Button variant="secondary" size="sm" onClick={() => setTab('Directory')}>
                                Manage directory
                              </Button>
                            }
                          />
                        ) : (
                          <ul className="divide-y divide-[#ebf2f3]">
                            {pendingRegistrations.slice(0, 3).map((reg) => (
                              <RegistrationCard key={reg.requestId} request={reg} compact />
                            ))}
                          </ul>
                        )}
                      </section>

                      <section className="portal-card flex flex-col justify-between lg:col-span-4" data-reveal>
                        <div>
                          <div className="portal-card-head">
                            <h2 className="portal-card-title">Clothing stock flow</h2>
                            <Button variant="ghost" size="sm" onClick={() => setTab('Inventory')}>
                              Manage <ArrowRight size={14} />
                            </Button>
                          </div>
                          <div className="space-y-4">
                            {[
                              { name: 'Available for NGOs', count: totalAvailable, tone: 'default' },
                              { name: 'Reserved for requests', count: totalReserved, tone: 'default' },
                              { name: 'Picked up & in transit', count: totalInTransit, tone: 'warm' },
                              { name: 'Delivered to NGOs', count: totalDelivered, tone: 'default' },
                            ].map((stage) => (
                              <div key={stage.name} className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-medium text-[#3f5956]">{stage.name}</span>
                                  <span className="font-mono font-semibold tabular-nums text-[#214b43]">
                                    {stage.count}
                                  </span>
                                </div>
                                <div className="portal-meter-track">
                                  <div
                                    className="portal-meter-fill"
                                    data-tone={stage.tone}
                                    style={{ width: `${Math.round((stage.count / pipelineMax) * 100)}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="mt-5 flex items-center justify-between border-t border-[#ebf2f3] pt-3 text-xs text-[#59716f]">
                          <span>Missing reconciled</span>
                          <span className={`font-mono font-semibold tabular-nums ${totalMissing > 0 ? 'text-[#8e2e2b]' : 'text-[#214b43]'}`}>
                            {totalMissing}
                          </span>
                        </div>
                      </section>

                      {/* Row 2: NGO requests needing review (7) + Drop points ledger (5) */}
                      <section className="portal-card lg:col-span-7" data-reveal>
                        <div className="portal-card-head">
                          <h2 className="portal-card-title">NGO stock requests needing review</h2>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Requests')}>
                            View all ({loaded.requests.length}) <ArrowRight size={14} />
                          </Button>
                        </div>
                        {pendingRequests.length === 0 && approvedUnassignedRequests.length === 0 ? (
                          <EmptyState
                            icon={<ClipboardCheck size={20} />}
                            title="Stock request queue is clear"
                            description="Incoming NGO clothing requests and approved requests ready for delivery appear here."
                          />
                        ) : (
                          <ul className="divide-y divide-[#ebf2f3]">
                            {[...pendingRequests, ...approvedUnassignedRequests].slice(0, 5).map((req) => {
                              const ngoAccount = loaded.ngos.find((n) => n.id === req.ngoId);
                              return (
                                <li
                                  key={req.requestId}
                                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-[#214b43]">
                                        {ngoAccount?.name ?? req.ngoId}
                                      </span>
                                      {req.urgent && <Badge tone="red">Urgent</Badge>}
                                      <NgoRequestStatusBadge status={req.status} />
                                    </div>
                                    <p className="text-sm text-[#496461]">
                                      {req.requestedItems.map((i) => `${i.quantity} ${label(i.category)}`).join(', ')}
                                    </p>
                                    <p className="font-mono text-[11px] text-[#59716f]">
                                      {req.requestId}
                                    </p>
                                  </div>
                                  <Button variant="pine" size="sm" onClick={() => setTab('Requests')}>
                                    {req.status === 'PENDING' ? 'Review' : 'Assign delivery'}
                                  </Button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </section>

                      <section className="portal-card lg:col-span-5" data-reveal>
                        <div className="portal-card-head">
                          <h2 className="portal-card-title">Campus drop points</h2>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Directory')}>
                            Manage QRs <ArrowRight size={14} />
                          </Button>
                        </div>
                        <ul className="divide-y divide-[#ebf2f3]">
                          {loaded.locations.map((loc) => {
                            const waiting = pendingDonations.filter((d) => d.locationId === loc.locationId).length;
                            const locStock = loaded.inventoryByLocation
                              .filter((row) => row.locationId === loc.locationId)
                              .reduce((sum, row) => sum + row.available, 0);
                            return (
                              <li
                                key={loc.locationId}
                                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <MapPin size={14} className="shrink-0 text-[#28584a]" aria-hidden="true" />
                                    <span className="truncate font-semibold text-[#214b43]">{loc.locationName}</span>
                                    <Badge tone={loc.active ? 'teal' : 'neutral'}>
                                      {loc.active ? 'Active' : 'Paused'}
                                    </Badge>
                                  </div>
                                  <p className="mt-0.5 pl-5 font-mono text-[11px] text-[#59716f]">
                                    {loc.locationId} · {waiting} waiting · {locStock} ready
                                  </p>
                                </div>
                                <Button variant="secondary" size="sm" onClick={() => setTab('Directory')}>
                                  QR
                                </Button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>

                      {/* Row 3: Gapless 4+4+4 footer triad */}
                      <section className="portal-card flex flex-col justify-between lg:col-span-4" data-reveal>
                        <div>
                          <div className="portal-card-head">
                            <h2 className="portal-card-title">Active network</h2>
                            <Button variant="ghost" size="sm" onClick={() => setTab('Directory')}>
                              Directory <ArrowRight size={14} />
                            </Button>
                          </div>
                          <dl className="divide-y divide-[#ebf2f3] text-sm">
                            <div className="flex items-center justify-between py-2.5 first:pt-0">
                              <dt className="text-[#59716f]">Active volunteers</dt>
                              <dd className="font-mono font-semibold tabular-nums text-[#214b43]">
                                {loaded.volunteers.filter((v) => v.active).length} / {loaded.volunteers.length}
                              </dd>
                            </div>
                            <div className="flex items-center justify-between py-2.5">
                              <dt className="text-[#59716f]">Active partner NGOs</dt>
                              <dd className="font-mono font-semibold tabular-nums text-[#214b43]">
                                {loaded.ngos.filter((n) => n.active).length} / {loaded.ngos.length}
                              </dd>
                            </div>
                            <div className="flex items-center justify-between py-2.5 last:pb-0">
                              <dt className="text-[#59716f]">Submitted donations</dt>
                              <dd className="font-mono font-semibold tabular-nums text-[#214b43]">
                                {loaded.donations.length}
                              </dd>
                            </div>
                          </dl>
                        </div>
                      </section>

                      <section className="portal-card flex flex-col justify-between lg:col-span-4" data-reveal>
                        <div>
                          <div className="portal-card-head">
                            <h2 className="portal-card-title">Dispatch health</h2>
                            {discrepancyDeliveries.length > 0 ? (
                              <Badge tone="red">Attention</Badge>
                            ) : unassignedBatches.length > 0 || unassignedDeliveries.length > 0 ? (
                              <Badge tone="amber">Action</Badge>
                            ) : (
                              <Badge tone="teal">Clear</Badge>
                            )}
                          </div>
                          {unassignedBatches.length === 0 &&
                          unassignedDeliveries.length === 0 &&
                          discrepancyDeliveries.length === 0 ? (
                            <div className="flex items-start gap-2.5 text-sm text-[#496461]">
                              <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#1e6b5b]" aria-hidden="true" />
                              <p>No unassigned collection batches, pending dispatch assignments, or delivery discrepancies.</p>
                            </div>
                          ) : (
                            <ul className="space-y-2.5 text-sm">
                              {unassignedBatches.length > 0 && (
                                <li className="flex items-center justify-between gap-2">
                                  <span className="text-[#496461]">Unassigned batches</span>
                                  <Button variant="secondary" size="sm" onClick={() => setTab('Collections')}>
                                    Assign ({unassignedBatches.length})
                                  </Button>
                                </li>
                              )}
                              {unassignedDeliveries.length > 0 && (
                                <li className="flex items-center justify-between gap-2">
                                  <span className="text-[#496461]">Unassigned deliveries</span>
                                  <Button variant="secondary" size="sm" onClick={() => setTab('Deliveries')}>
                                    Assign ({unassignedDeliveries.length})
                                  </Button>
                                </li>
                              )}
                              {discrepancyDeliveries.length > 0 && (
                                <li className="flex items-center justify-between gap-2 text-[#8e2e2b]">
                                  <span className="inline-flex items-center gap-1.5 font-medium">
                                    <AlertTriangle size={14} /> Discrepancies
                                  </span>
                                  <Button variant="danger" size="sm" onClick={() => setTab('Deliveries')}>
                                    Inspect ({discrepancyDeliveries.length})
                                  </Button>
                                </li>
                              )}
                            </ul>
                          )}
                        </div>
                      </section>

                      <section className="portal-card lg:col-span-4" data-reveal>
                        <div className="portal-card-head">
                          <h2 className="portal-card-title">Recent activity</h2>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Activity')}>
                            Full log <ArrowRight size={14} />
                          </Button>
                        </div>
                        {loaded.audits.length === 0 ? (
                          <p className="text-sm text-[#59716f]">Operational events will appear here automatically.</p>
                        ) : (
                          <ol className="divide-y divide-[#ebf2f3] text-xs">
                            {loaded.audits.slice(0, 4).map((event, index) => (
                              <li key={event.auditId ?? event.at + index} className="py-2 first:pt-0 last:pb-0">
                                <p className="font-semibold capitalize text-[#214b43]">{label(event.action)}</p>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-[#59716f]">
                                  {event.role} · {new Date(event.at).toLocaleString()}
                                </p>
                              </li>
                            ))}
                          </ol>
                        )}
                      </section>
                    </div>
                  </>
                )}

                {tab === 'Registrations' && <RegistrationReview initialRows={registrations} />}

                {tab === 'Requests' && (
                  <section className="space-y-4" aria-label="Stock requests" data-reveal>
                    {loaded.requests.length === 0 ? (
                      <EmptyState
                        icon={<ClipboardCheck size={22} />}
                        title="No NGO stock requests yet"
                        description="Once partner NGOs request verified inventory, their submissions appear here for approval."
                      />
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
                  <section className="portal-card space-y-4" data-reveal>
                    <div className="portal-card-head mb-0">
                      <h2 className="portal-card-title text-lg">Submitted anonymous donations</h2>
                      <Link to="/volunteer">
                        <Button variant="secondary" size="sm">
                          Volunteer collection desk <ArrowRight size={14} />
                        </Button>
                      </Link>
                    </div>
                    {loaded.donations.length === 0 ? (
                      <EmptyState
                        icon={<Gift size={22} />}
                        title="No donations submitted yet"
                        description="Anonymous donations dropped via campus QR codes will appear here."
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
                                {row.declaredItems.map((item) => `${item.quantity} ${label(item.category)}`).join(', ')}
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
                  <section className="space-y-4" data-reveal>
                    {loaded.batches.length === 0 ? (
                      <EmptyState
                        icon={<Package size={22} />}
                        title="No collection batches yet"
                        description="Volunteers group pending drop-point donations into collection batches before pickup and inspection."
                      />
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
                  <section className="space-y-5" data-reveal>
                    <div className="portal-card space-y-5">
                      <div className="portal-card-head mb-0">
                        <div>
                          <h2 className="portal-card-title text-lg">Verified stock ledger</h2>
                          <p className="text-xs text-[#59716f]">
                            Only physically inspected garments enter available stock.
                          </p>
                        </div>
                      </div>
                      <InventoryTable rows={loaded.inventory} staff />
                      <StockAdjustment rows={loaded.inventory} locations={loaded.locations} />
                    </div>
                    <div className="portal-card space-y-4">
                      <h2 className="portal-card-title text-lg">Stock by collection location</h2>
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
                  <section className="portal-card space-y-4" data-reveal>
                    {loaded.deliveries.length === 0 ? (
                      <EmptyState
                        icon={<Truck size={22} />}
                        title="No deliveries created yet"
                        description="Approve an NGO stock request and assign a volunteer to create a delivery run."
                        action={
                          <Button variant="secondary" size="sm" onClick={() => setTab('Requests')}>
                            Go to stock requests
                          </Button>
                        }
                      />
                    ) : (
                      <ul className="divide-y divide-[#ebf2f3]">
                        {loaded.deliveries.map((row) => {
                          const stepIndex =
                            row.status === 'PENDING_ASSIGNMENT'
                              ? 0
                              : row.status === 'ASSIGNED'
                                ? 1
                                : row.status === 'PICKED_UP'
                                  ? 2
                                  : row.status === 'IN_TRANSIT'
                                    ? 3
                                    : 4;
                          const ngoAccount = loaded.ngos.find((account) => account.id === row.ngoId);
                          const volAccount = loaded.volunteers.find((account) => account.id === row.assignedVolunteerId);
                          return (
                            <li key={row.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-[#214b43]">{ngoAccount?.name ?? row.ngoId}</p>
                                  <p className="break-all font-mono text-xs text-[#59716f]">
                                    Request {row.requestId} · Delivery {row.id}
                                  </p>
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
                              <StepTrack
                                steps={['Created', 'Assigned', 'Picked up', 'In transit', row.status === 'DISCREPANCY' ? 'Discrepancy' : 'Delivered']}
                                currentIndex={stepIndex}
                                issueIndex={row.status === 'DISCREPANCY' ? 4 : undefined}
                              />
                              <p className="text-sm text-[#3f5956]">
                                <strong>Items:</strong>{' '}
                                {row.items.map((item) => `${item.quantity} ${label(item.category)}`).join(', ')}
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
                  <section className="grid grid-flow-dense gap-5 lg:grid-cols-12" data-reveal>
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
                          <p className="text-xs text-[#59716f]">Print, rotate, or pause campus QR tags.</p>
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
                  <section className="space-y-5" data-reveal>
                    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                      <KpiCard
                        label="Inspected donations"
                        value={
                          loaded.donations.filter((row) =>
                            ['VERIFIED', 'PARTIALLY_VERIFIED', 'REJECTED', 'COMPLETED'].includes(row.status),
                          ).length
                        }
                        icon={<CheckCircle2 size={17} />}
                      />
                      <KpiCard
                        label="Completed deliveries"
                        value={loaded.deliveries.filter((row) => ['DELIVERED', 'DISCREPANCY'].includes(row.status)).length}
                        icon={<Truck size={17} />}
                      />
                      <KpiCard label="Items delivered" value={totalDelivered} tone="verified" icon={<Boxes size={17} />} />
                      <KpiCard
                        label="Items missing"
                        value={totalMissing}
                        tone={totalMissing > 0 ? 'warm' : 'default'}
                        icon={<AlertTriangle size={17} />}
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
                  <section className="portal-card" data-reveal>
                    {loaded.audits.length === 0 ? (
                      <EmptyState
                        icon={<ShieldCheck size={22} />}
                        title="No audit activity yet"
                        description="Operational actions across all portals are logged here automatically."
                      />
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
        <p className="text-sm text-[#59716f]">No {group === 'ngos' ? 'partner NGOs' : 'volunteers'} provisioned yet.</p>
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
          {(request.approvedItems ?? request.requestedItems)
            .map((row) => `${row.quantity} ${label(row.category)}`)
            .join(', ')}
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
