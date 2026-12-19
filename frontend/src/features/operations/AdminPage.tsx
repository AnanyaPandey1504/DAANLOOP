import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  Building2,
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
import { PortalShell } from '@/components/shared/PortalShell';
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

const tabs = [
  'Overview',
  'Registrations',
  'Requests',
  'Donations',
  'Collections',
  'Inventory',
  'Deliveries',
  'Directory',
  'Analytics',
  'Activity',
] as const;

type AdminTab = (typeof tabs)[number];

export function AdminPage() {
  const dashboard = useStaffQuery<Dashboard>('/admin/dashboard');
  const registrationQuery = useStaffQuery<RegistrationRecord[]>('/admin/registration-requests');
  const [tab, setTab] = useState<AdminTab>('Overview');

  return (
    <PortalShell
      section="Admin portal"
      signedIn
      nav={[
        { to: '/admin', label: 'Command desk' },
        { to: '/volunteer', label: 'Volunteer view' },
        { to: '/admin/notifications', label: 'Notifications', isNotifications: true },
      ]}
    >
      <div className="space-y-6">
        <QueryContent query={dashboard}>
          {(data) => {
            const registrations = registrationQuery.data ?? data.registrations ?? [];
            const pendingRegistrations = registrations.filter(
              (r) => r.status === 'PENDING' || r.status === 'APPROVING',
            );
            const pendingRequests = data.requests.filter((r) => r.status === 'PENDING');
            const urgentPendingRequests = pendingRequests.filter((r) => r.urgent);
            const approvedUnassignedRequests = data.requests.filter(
              (r) =>
                (r.status === 'APPROVED' || r.status === 'PARTIALLY_APPROVED') &&
                !data.deliveries.some((d) => d.requestId === r.requestId),
            );
            const pendingDonations = data.donations.filter((d) => d.status === 'PENDING_COLLECTION');
            const unassignedBatches = data.batches.filter((b) => b.status === 'CREATED' && !b.assigned);
            const activeBatches = data.batches.filter((b) => b.status === 'CREATED' || b.status === 'COLLECTED');
            const activeDeliveries = data.deliveries.filter((d) =>
              ['PENDING_ASSIGNMENT', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(d.status),
            );
            const unassignedDeliveries = data.deliveries.filter((d) => d.status === 'PENDING_ASSIGNMENT');
            const discrepancyDeliveries = data.deliveries.filter((d) => d.status === 'DISCREPANCY');

            const totalAvailable = data.inventory.reduce((sum, row) => sum + row.available, 0);
            const totalReserved = data.inventory.reduce((sum, row) => sum + row.reserved, 0);
            const totalInTransit = data.inventory.reduce((sum, row) => sum + row.pickedUp + row.inTransit, 0);
            const totalDelivered = data.inventory.reduce((sum, row) => sum + row.delivered, 0);
            const totalMissing = data.inventory.reduce((sum, row) => sum + row.missing, 0);
            const pipelineMax = Math.max(1, totalAvailable, totalReserved, totalInTransit, totalDelivered);

            const tabBadges: Partial<Record<AdminTab, { count: number; alert?: boolean }>> = {
              Registrations: { count: pendingRegistrations.length, alert: pendingRegistrations.length > 0 },
              Requests: { count: pendingRequests.length, alert: pendingRequests.length > 0 },
              Donations: { count: pendingDonations.length },
              Collections: { count: activeBatches.length },
              Deliveries: { count: activeDeliveries.length, alert: discrepancyDeliveries.length > 0 },
            };

            return (
              <>
                <PortalHero
                  eyebrow="CAMPUS ADMINISTRATOR · WINTER DRIVE 2026"
                  title="Campus operations"
                  accent="command."
                  description="Approve volunteer and NGO account applications, allocate verified inventory, dispatch campus deliveries, and keep all three drop points running cleanly."
                  glyph="village"
                  actions={
                    <>
                      {pendingRegistrations.length > 0 && (
                        <Button variant="warm" onClick={() => setTab('Registrations')}>
                          <UserPlus size={16} aria-hidden="true" />
                          Review {pendingRegistrations.length} account {pendingRegistrations.length === 1 ? 'request' : 'requests'}
                        </Button>
                      )}
                      <Button variant="pine" onClick={() => setTab('Requests')}>
                        <ClipboardCheck size={16} aria-hidden="true" />
                        Stock requests {pendingRequests.length > 0 ? `(${pendingRequests.length})` : ''}
                      </Button>
                      <Button variant="secondary" onClick={() => setTab('Directory')}>
                        <QrCode size={16} aria-hidden="true" />
                        Drop-point QRs
                      </Button>
                      <Button variant="secondary" onClick={() => setTab('Inventory')}>
                        <Boxes size={16} aria-hidden="true" />
                        Adjust stock
                      </Button>
                    </>
                  }
                />

                {/* Priority Warm Lantern Strip — always surfaces pending registrations or urgent blockers immediately */}
                {pendingRegistrations.length > 0 && tab !== 'Registrations' && (
                  <div className="portal-alert-strip" role="region" aria-label="Account requests awaiting approval">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#a4654c] text-white">
                        <UserPlus size={18} aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[#7f4630]">
                          {pendingRegistrations.length}{' '}
                          {pendingRegistrations.length === 1
                            ? 'new account request is waiting for your approval'
                            : 'new account requests are waiting for your approval'}
                        </p>
                        <p className="text-xs text-[#8f5741]">
                          {pendingRegistrations
                            .slice(0, 3)
                            .map((r) => `${r.role === 'NGO' ? r.affiliation : r.name} (${r.role})`)
                            .join(' · ')}
                          {pendingRegistrations.length > 3 ? ` +${pendingRegistrations.length - 3} more` : ''}
                        </p>
                      </div>
                    </div>
                    <Button variant="warm" size="sm" onClick={() => setTab('Registrations')}>
                      Review & approve <ArrowRight size={15} aria-hidden="true" />
                    </Button>
                  </div>
                )}

                {/* 5 Clickable KPI Pulse Tiles */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <KpiCard
                    label="Account requests"
                    value={pendingRegistrations.length}
                    hint={
                      pendingRegistrations.length > 0
                        ? `${pendingRegistrations.filter((r) => r.role === 'VOLUNTEER').length} volunteer · ${pendingRegistrations.filter((r) => r.role === 'NGO').length} NGO`
                        : 'All applicants reviewed'
                    }
                    icon={<UserPlus size={18} />}
                    tone={pendingRegistrations.length > 0 ? 'warm' : 'default'}
                    onClick={() => setTab('Registrations')}
                  />
                  <KpiCard
                    label="Pending NGO requests"
                    value={pendingRequests.length}
                    hint={
                      urgentPendingRequests.length > 0
                        ? `${urgentPendingRequests.length} marked urgent`
                        : `${approvedUnassignedRequests.length} ready for delivery`
                    }
                    icon={<ClipboardCheck size={18} />}
                    tone={pendingRequests.length > 0 ? 'warm' : 'default'}
                    onClick={() => setTab('Requests')}
                  />
                  <KpiCard
                    label="Waiting at drop bins"
                    value={pendingDonations.length}
                    hint={`${data.donations.length} total submitted`}
                    icon={<Gift size={18} />}
                    onClick={() => setTab('Donations')}
                  />
                  <KpiCard
                    label="Verified stock ready"
                    value={totalAvailable}
                    hint={`${totalReserved} reserved · ${totalDelivered} delivered`}
                    icon={<Package size={18} />}
                    tone="verified"
                    onClick={() => setTab('Inventory')}
                  />
                  <KpiCard
                    label="Active deliveries"
                    value={activeDeliveries.length}
                    hint={
                      discrepancyDeliveries.length > 0
                        ? `${discrepancyDeliveries.length} discrepancy reported`
                        : `${unassignedDeliveries.length} awaiting volunteer`
                    }
                    icon={<Truck size={18} />}
                    tone={discrepancyDeliveries.length > 0 ? 'warm' : 'default'}
                    onClick={() => setTab('Deliveries')}
                  />
                </div>

                {/* Segmented Workspace Navigation */}
                <nav aria-label="Management sections" className="portal-tabs-bar">
                  {tabs.map((name) => {
                    const badge = tabBadges[name];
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
                        {badge && badge.count > 0 && (
                          <span className="portal-tab-count" data-alert={Boolean(badge.alert)}>
                            {badge.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                {/* OVERVIEW TAB — Executive Command Dashboard */}
                {tab === 'Overview' && (
                  <div className="grid gap-6 lg:grid-cols-12">
                    {/* Left 7 columns: Actionable Priority Queues */}
                    <div className="space-y-6 lg:col-span-7">
                      {/* 1. Account Registration Requests Spotlight */}
                      <section className="portal-card space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <UserPlus size={19} className="text-[#a4654c]" aria-hidden="true" />
                            <h2 className="font-display text-xl font-medium text-[#1b423a]">
                              Account requests for approval
                            </h2>
                          </div>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Registrations')}>
                            View all ({registrations.length}) <ArrowRight size={14} aria-hidden="true" />
                          </Button>
                        </div>
                        {pendingRegistrations.length === 0 ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#cddfe0] bg-[#f7fbfb] px-4 py-4 text-sm text-[#5d7670]">
                            <span>No pending volunteer or NGO sign-up requests right now.</span>
                            <Button variant="secondary" size="sm" onClick={() => setTab('Directory')}>
                              Provision account directly
                            </Button>
                          </div>
                        ) : (
                          <ul className="space-y-3">
                            {pendingRegistrations.slice(0, 3).map((reg) => (
                              <RegistrationCard key={reg.requestId} request={reg} compact />
                            ))}
                          </ul>
                        )}
                      </section>

                      {/* 2. Pending NGO Stock Requests */}
                      <section className="portal-card space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <ClipboardCheck size={19} className="text-[#245245]" aria-hidden="true" />
                            <h2 className="font-display text-xl font-medium text-[#1b423a]">
                              NGO stock requests needing review
                            </h2>
                          </div>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Requests')}>
                            All requests ({data.requests.length}) <ArrowRight size={14} aria-hidden="true" />
                          </Button>
                        </div>
                        {pendingRequests.length === 0 && approvedUnassignedRequests.length === 0 ? (
                          <EmptyState
                            icon={<ClipboardCheck size={20} />}
                            title="Stock request queue is clear"
                            description="Incoming NGO clothing requests and approved requests waiting for delivery assignment will surface here."
                          />
                        ) : (
                          <ul className="divide-y divide-[#e6f0f0]">
                            {[...pendingRequests, ...approvedUnassignedRequests].slice(0, 5).map((req) => {
                              const ngoAccount = data.ngos.find((n) => n.id === req.ngoId);
                              return (
                                <li key={req.requestId} className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-[#1b423a]">
                                        {ngoAccount?.name ?? req.ngoId}
                                      </span>
                                      {req.urgent && <Badge tone="red">Urgent</Badge>}
                                      <NgoRequestStatusBadge status={req.status} />
                                    </div>
                                    <p className="text-sm text-[#3d5a53]">
                                      {req.requestedItems.map((i) => `${i.quantity} ${label(i.category)}`).join(', ')}
                                    </p>
                                    <p className="font-mono text-[11px] text-[#5d7670]">
                                      {req.requestId} · {new Date(req.requestedAt).toLocaleString()}
                                    </p>
                                  </div>
                                  <Button variant="pine" size="sm" onClick={() => setTab('Requests')}>
                                    {req.status === 'PENDING' ? 'Review & approve' : 'Assign delivery'}
                                  </Button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </section>

                      {/* 3. Operational Attention: Unassigned Collections, Deliveries & Discrepancies */}
                      {(unassignedBatches.length > 0 || unassignedDeliveries.length > 0 || discrepancyDeliveries.length > 0) && (
                        <section className="portal-card space-y-3">
                          <div className="flex items-center gap-2.5">
                            <AlertTriangle size={18} className="text-[#a4654c]" aria-hidden="true" />
                            <h2 className="font-display text-xl font-medium text-[#1b423a]">
                              Dispatch & discrepancy follow-ups
                            </h2>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {unassignedBatches.length > 0 && (
                              <div className="portal-card-subtle flex flex-col justify-between gap-3">
                                <div>
                                  <p className="text-xs font-semibold text-[#5d7670]">Unassigned collection batches</p>
                                  <p className="mt-1 font-display text-2xl font-semibold text-[#1b423a]">
                                    {unassignedBatches.length}
                                  </p>
                                  <p className="text-xs text-[#5d7670]">Assign a student volunteer to pick up these bins.</p>
                                </div>
                                <Button variant="secondary" size="sm" onClick={() => setTab('Collections')}>
                                  Assign batches <ArrowRight size={14} />
                                </Button>
                              </div>
                            )}
                            {unassignedDeliveries.length > 0 && (
                              <div className="portal-card-subtle flex flex-col justify-between gap-3">
                                <div>
                                  <p className="text-xs font-semibold text-[#5d7670]">Unassigned NGO deliveries</p>
                                  <p className="mt-1 font-display text-2xl font-semibold text-[#1b423a]">
                                    {unassignedDeliveries.length}
                                  </p>
                                  <p className="text-xs text-[#5d7670]">Reserved stock waiting for volunteer dispatch.</p>
                                </div>
                                <Button variant="secondary" size="sm" onClick={() => setTab('Deliveries')}>
                                  Assign deliveries <ArrowRight size={14} />
                                </Button>
                              </div>
                            )}
                            {discrepancyDeliveries.length > 0 && (
                              <div className="rounded-2xl border border-[#e7c4c5] bg-[#fceeee] p-4 sm:col-span-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <p className="text-sm font-bold text-[#8d2327]">
                                      {discrepancyDeliveries.length} delivery {discrepancyDeliveries.length === 1 ? 'discrepancy' : 'discrepancies'} logged
                                    </p>
                                    <p className="text-xs text-[#8d2327]/85">
                                      {totalMissing} missing garment(s) reconciled in inventory audit.
                                    </p>
                                  </div>
                                  <Button variant="danger" size="sm" onClick={() => setTab('Deliveries')}>
                                    Inspect deliveries
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        </section>
                      )}
                    </div>

                    {/* Right 5 columns: Live Pipeline, Drop Points, Capacity & Audit */}
                    <div className="space-y-6 lg:col-span-5">
                      {/* Verified Inventory Pipeline */}
                      <section className="portal-card space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <BarChart3 size={18} className="text-[#0f6b5d]" aria-hidden="true" />
                            <h2 className="font-display text-lg font-medium text-[#1b423a]">Clothing stock flow</h2>
                          </div>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Inventory')}>
                            Manage <ArrowRight size={14} />
                          </Button>
                        </div>
                        <div className="space-y-3">
                          {[
                            { name: 'Available for NGOs', count: totalAvailable, tone: 'default' },
                            { name: 'Reserved for requests', count: totalReserved, tone: 'default' },
                            { name: 'Picked up & in transit', count: totalInTransit, tone: 'warm' },
                            { name: 'Delivered to communities', count: totalDelivered, tone: 'default' },
                          ].map((stage) => (
                            <div key={stage.name} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-[#3d5a53]">{stage.name}</span>
                                <span className="font-mono font-semibold tabular-nums text-[#1b423a]">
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
                      </section>

                      {/* Campus Drop Points Health */}
                      <section className="portal-card space-y-3.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <MapPin size={18} className="text-[#245245]" aria-hidden="true" />
                            <h2 className="font-display text-lg font-medium text-[#1b423a]">Campus drop points</h2>
                          </div>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Directory')}>
                            QR codes <ArrowRight size={14} />
                          </Button>
                        </div>
                        <ul className="space-y-2.5">
                          {data.locations.map((loc) => {
                            const waiting = pendingDonations.filter((d) => d.locationId === loc.locationId).length;
                            const locStock = data.inventoryByLocation
                              .filter((row) => row.locationId === loc.locationId)
                              .reduce((sum, row) => sum + row.available, 0);
                            return (
                              <li
                                key={loc.locationId}
                                className="flex items-center justify-between gap-3 rounded-xl border border-[#e3eeef] bg-[#f7fbfb] px-3.5 py-2.5"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-sm text-[#1b423a]">{loc.locationName}</span>
                                    <Badge tone={loc.active ? 'teal' : 'neutral'}>
                                      {loc.active ? 'Active' : 'Paused'}
                                    </Badge>
                                  </div>
                                  <p className="mt-0.5 text-xs text-[#5d7670]">
                                    <span className="font-mono">{loc.locationId}</span> · {waiting} waiting pickup · {locStock} stock ready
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

                      {/* Team Roster Capacity */}
                      <section className="portal-card space-y-3.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Users size={18} className="text-[#245245]" aria-hidden="true" />
                            <h2 className="font-display text-lg font-medium text-[#1b423a]">Active network</h2>
                          </div>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Directory')}>
                            Directory <ArrowRight size={14} />
                          </Button>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="portal-card-subtle">
                            <p className="text-xs font-medium text-[#5d7670]">Volunteers</p>
                            <p className="mt-1 font-display text-2xl font-semibold text-[#1b423a]">
                              {data.volunteers.filter((v) => v.active).length}
                              <span className="ml-1 font-sans text-xs font-normal text-[#5d7670]">
                                / {data.volunteers.length}
                              </span>
                            </p>
                          </div>
                          <div className="portal-card-subtle">
                            <p className="text-xs font-medium text-[#5d7670]">Partner NGOs</p>
                            <p className="mt-1 font-display text-2xl font-semibold text-[#1b423a]">
                              {data.ngos.filter((n) => n.active).length}
                              <span className="ml-1 font-sans text-xs font-normal text-[#5d7670]">
                                / {data.ngos.length}
                              </span>
                            </p>
                          </div>
                        </div>
                      </section>

                      {/* Latest Audit Pulse */}
                      <section className="portal-card space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Activity size={17} className="text-[#5d7670]" aria-hidden="true" />
                            <h2 className="font-display text-lg font-medium text-[#1b423a]">Recent activity</h2>
                          </div>
                          <Button variant="ghost" size="sm" onClick={() => setTab('Activity')}>
                            Full log <ArrowRight size={14} />
                          </Button>
                        </div>
                        {data.audits.length === 0 ? (
                          <p className="text-sm text-[#5d7670]">No audit events recorded yet.</p>
                        ) : (
                          <ol className="divide-y divide-[#e8f1f1] text-xs">
                            {data.audits.slice(0, 5).map((event, index) => (
                              <li key={event.auditId ?? event.at + index} className="py-2.5 first:pt-0 last:pb-0">
                                <p className="font-semibold capitalize text-[#1b423a]">{label(event.action)}</p>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-[#5d7670]">
                                  {event.role} · {new Date(event.at).toLocaleString()}
                                </p>
                              </li>
                            ))}
                          </ol>
                        )}
                      </section>
                    </div>
                  </div>
                )}

                {/* REGISTRATIONS TAB */}
                {tab === 'Registrations' && <RegistrationReview initialRows={registrations} />}

                {/* STOCK REQUESTS TAB */}
                {tab === 'Requests' && (
                  <section className="space-y-4" aria-label="Stock requests">
                    {data.requests.length === 0 ? (
                      <EmptyState
                        icon={<ClipboardCheck size={22} />}
                        title="No NGO stock requests yet"
                        description="Once partner NGOs browse verified campus inventory and submit clothing requests, they will appear here for approval."
                      />
                    ) : (
                      [...data.requests]
                        .reverse()
                        .map((request) => (
                          <RequestReview
                            key={request.requestId}
                            request={request}
                            assigned={data.deliveries.some((delivery) => delivery.requestId === request.requestId)}
                            volunteers={data.volunteers}
                            ngos={data.ngos}
                            inventory={data.inventory}
                          />
                        ))
                    )}
                  </section>
                )}

                {/* DONATIONS TAB */}
                {tab === 'Donations' && (
                  <section className="portal-card space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-display text-2xl font-medium text-[#1b423a]">Submitted donations</h2>
                        <p className="text-sm text-[#5d7670]">
                          Anonymous campus drops across all three bins. Donor identities are never recorded.
                        </p>
                      </div>
                      <Link to="/volunteer">
                        <Button variant="secondary" size="sm">
                          Open volunteer collection desk <ArrowRight size={14} />
                        </Button>
                      </Link>
                    </div>
                    {data.donations.length === 0 ? (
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
                      <ul className="divide-y divide-[#e6f0f0]">
                        {data.donations.map((row) => (
                          <li key={row.donationId} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                            <div>
                              <p className="font-mono text-sm font-semibold text-[#1b423a]">{row.donationId}</p>
                              <p className="mt-0.5 text-sm text-[#5d7670]">
                                <strong className="font-semibold text-[#3d5a53]">{row.locationName}</strong> ·{' '}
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

                {/* COLLECTIONS TAB */}
                {tab === 'Collections' && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-display text-2xl font-medium text-[#1b423a]">Collection batches</h2>
                        <p className="text-sm text-[#5d7670]">
                          Assign student volunteers to open batches or cancel uncollected batches to release donations.
                        </p>
                      </div>
                    </div>
                    {data.batches.length === 0 ? (
                      <EmptyState
                        icon={<LayoutDashboard size={22} />}
                        title="No collection batches yet"
                        description="Volunteers group pending drop-point donations into collection batches before pickup and inspection."
                      />
                    ) : (
                      <div className="grid gap-4 lg:grid-cols-2">
                        {data.batches.map((batch) => (
                          <CollectionManagement key={batch.id} batch={batch} volunteers={data.volunteers} />
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* INVENTORY TAB */}
                {tab === 'Inventory' && (
                  <section className="space-y-6">
                    <div className="portal-card space-y-5">
                      <div>
                        <h2 className="font-display text-2xl font-medium text-[#1b423a]">Verified campus inventory</h2>
                        <p className="text-sm text-[#5d7670]">
                          Only physically inspected usable garments enter available stock. Every manual adjustment is audited.
                        </p>
                      </div>
                      <InventoryTable rows={data.inventory} staff />
                      <StockAdjustment rows={data.inventory} locations={data.locations} />
                    </div>
                    <div className="portal-card space-y-5">
                      <h2 className="font-display text-xl font-medium text-[#1b423a]">Stock by collection location</h2>
                      <div className="space-y-5">
                        {data.locations.map((location) => {
                          const rows = data.inventoryByLocation.filter(
                            (row) =>
                              row.locationId === location.locationId &&
                              row.available + row.reserved + row.pickedUp + row.inTransit + row.delivered + row.missing > 0,
                          );
                          return (
                            <section key={location.locationId} className="space-y-2 rounded-2xl border border-[#e3eeef] bg-[#f8fbfb] p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="font-display text-lg font-medium text-[#1b423a]">
                                  {location.locationName}{' '}
                                  <span className="font-mono text-xs text-[#5d7670]">{location.locationId}</span>
                                </h3>
                                {location.storageNote && (
                                  <span className="text-xs font-medium text-[#5d7670]">Storage: {location.storageNote}</span>
                                )}
                              </div>
                              {rows.length === 0 ? (
                                <p className="text-sm text-[#5d7670]">No verified stock recorded at this drop point yet.</p>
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

                {/* DELIVERIES TAB */}
                {tab === 'Deliveries' && (
                  <section className="portal-card space-y-4">
                    <div>
                      <h2 className="font-display text-2xl font-medium text-[#1b423a]">Deliveries & dispatch</h2>
                      <p className="text-sm text-[#5d7670]">
                        Follow every approved NGO shipment from assignment to verified community handover.
                      </p>
                    </div>
                    {data.deliveries.length === 0 ? (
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
                      <ul className="space-y-3">
                        {data.deliveries.map((row) => {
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
                          const ngoAccount = data.ngos.find((account) => account.id === row.ngoId);
                          const volAccount = data.volunteers.find((account) => account.id === row.assignedVolunteerId);
                          return (
                            <li key={row.id} className="space-y-3 rounded-2xl border border-[#d6e4e6] bg-[#fafdfd] p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-[#1b423a]">
                                    {ngoAccount?.name ?? row.ngoId}
                                  </p>
                                  <p className="break-all font-mono text-xs text-[#5d7670]">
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
                              <p className="text-sm text-[#3d5a53]">
                                <strong>Items:</strong>{' '}
                                {row.items.map((item) => `${item.quantity} ${label(item.category)}`).join(', ')}
                              </p>
                              <p className="text-xs text-[#5d7670]">
                                Volunteer: <strong className="text-[#1b423a]">{volAccount?.name ?? 'Unassigned'}</strong>
                              </p>
                              {row.status === 'PENDING_ASSIGNMENT' && (
                                <DeliveryAssignment deliveryId={row.id} volunteers={data.volunteers} />
                              )}
                              {row.discrepancy && (
                                <p className="rounded-xl border border-[#e7c4c5] bg-[#fceeee] px-3 py-2 text-sm text-[#8d2327]">
                                  Discrepancy reported: {row.discrepancy}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}

                {/* DIRECTORY TAB */}
                {tab === 'Directory' && (
                  <section className="grid gap-6 lg:grid-cols-3">
                    <div className="portal-card">
                      <DirectoryList title="Volunteers" group="volunteers" items={data.volunteers} />
                    </div>
                    <div className="portal-card">
                      <DirectoryList title="Partner NGOs" group="ngos" items={data.ngos} />
                    </div>
                    <div className="portal-card space-y-4">
                      <div>
                        <h2 className="font-display text-xl font-medium text-[#1b423a]">Drop points & QRs</h2>
                        <p className="mt-0.5 text-xs text-[#5d7670]">
                          Print, rotate, or pause QR drop points and record verified storage shelves.
                        </p>
                      </div>
                      <ul className="space-y-4 text-[#3d5a53]">
                        {data.locations.map((point) => (
                          <DropPointQr key={point.locationId} point={point} />
                        ))}
                      </ul>
                    </div>
                  </section>
                )}

                {/* ANALYTICS TAB */}
                {tab === 'Analytics' && (
                  <section className="portal-card space-y-6">
                    <div>
                      <h2 className="font-display text-2xl font-medium text-[#1b423a]">Distribution impact analytics</h2>
                      <p className="text-sm text-[#5d7670]">
                        Verified inspection throughput, completed handovers, and current available stock mix.
                      </p>
                    </div>
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {[
                        [
                          'Inspected donations',
                          data.donations.filter((row) =>
                            ['VERIFIED', 'PARTIALLY_VERIFIED', 'REJECTED', 'COMPLETED'].includes(row.status),
                          ).length,
                        ],
                        [
                          'Completed deliveries',
                          data.deliveries.filter((row) => ['DELIVERED', 'DISCREPANCY'].includes(row.status)).length,
                        ],
                        ['Items delivered', totalDelivered],
                        ['Missing items', totalMissing],
                      ].map(([name, count]) => (
                        <div className="portal-card-subtle" key={name}>
                          <dt className="text-xs font-semibold text-[#5d7670]">{name}</dt>
                          <dd className="mt-1 font-display text-3xl font-semibold tabular-nums text-[#1b423a]">
                            {count}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <div className="space-y-3">
                      <h3 className="font-display text-lg font-medium text-[#1b423a]">Available stock by category</h3>
                      {data.inventory.filter((row) => row.available > 0).length === 0 ? (
                        <p className="text-sm text-[#5d7670]">Available stock will appear here after physical verification.</p>
                      ) : (
                        <div className="space-y-3">
                          {data.inventory
                            .filter((row) => row.available > 0)
                            .map((row) => {
                              const max = Math.max(1, ...data.inventory.map((item) => item.available));
                              return (
                                <div key={row.category} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-3 text-sm">
                                  <span className="font-semibold capitalize text-[#1b423a]">{label(row.category)}</span>
                                  <div className="portal-meter-track h-3">
                                    <div
                                      className="portal-meter-fill"
                                      style={{ width: `${Math.round((row.available / max) * 100)}%` }}
                                    />
                                  </div>
                                  <span className="text-right font-mono font-semibold tabular-nums text-[#0f6b5d]">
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

                {/* ACTIVITY TAB */}
                {tab === 'Activity' && (
                  <section className="portal-card space-y-4">
                    <div>
                      <h2 className="font-display text-2xl font-medium text-[#1b423a]">Immutable audit timeline</h2>
                      <p className="text-sm text-[#5d7670]">
                        Every account review, verification, reservation, dispatch, and stock adjustment is logged.
                      </p>
                    </div>
                    {data.audits.length === 0 ? (
                      <EmptyState
                        icon={<ShieldCheck size={22} />}
                        title="No audit activity yet"
                        description="Operational actions across all portals will appear here chronologically."
                      />
                    ) : (
                      <ol className="divide-y divide-[#e6f0f0]">
                        {data.audits.map((event, index) => (
                          <li key={event.auditId ?? event.at + event.subject + index} className="py-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold capitalize text-[#1b423a]">{label(event.action)}</p>
                              <Badge tone="neutral">{event.role}</Badge>
                            </div>
                            <p className="mt-1 break-all font-mono text-xs text-[#5d7670]">
                              {event.subject} · {new Date(event.at).toLocaleString()}
                            </p>
                            {typeof event.metadata?.reason === 'string' && (
                              <p className="mt-1 text-sm text-[#3d5a53]">{event.metadata.reason}</p>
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
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {group === 'ngos' ? <Building2 size={18} className="text-[#a4654c]" /> : <Users size={18} className="text-[#245245]" />}
          <h2 className="font-display text-xl font-medium text-[#1b423a]">{title}</h2>
        </div>
        <span className="font-mono text-xs text-[#5d7670]">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-[#5d7670]">No {group === 'ngos' ? 'partner NGOs' : 'volunteers'} provisioned yet.</p>
      ) : (
        <ul className="space-y-2.5 text-[#3d5a53]">
          {items.map(({ id, name, email, active }) => (
            <li key={id} className="space-y-2 rounded-xl border border-[#e3eeef] bg-[#f8fbfb] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-semibold text-[#1b423a]">{name}</p>
                <Badge tone={active ? 'teal' : 'neutral'}>{active ? 'Active' : 'Paused'}</Badge>
              </div>
              <p className="break-all font-mono text-xs text-[#5d7670]">{email}</p>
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
          className="space-y-3 rounded-xl border border-[#d4e3e5] bg-[#f5f9fa] p-3.5"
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
          <label className="block text-xs font-semibold text-[#1b423a]">
            Name
            <input className="portal-field mt-1 bg-white" name="name" required minLength={2} maxLength={100} />
          </label>
          <label className="block text-xs font-semibold text-[#1b423a]">
            Email
            <input className="portal-field mt-1 bg-white" name="email" required type="email" autoComplete="off" />
          </label>
          <label className="block text-xs font-semibold text-[#1b423a]">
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
            <span className="mt-1 block text-[11px] font-normal text-[#5d7670]">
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
    batch.status === 'VERIFIED'
      ? 3
      : batch.status === 'COLLECTED'
        ? 2
        : batch.assigned
          ? 1
          : 0;

  return (
    <article className="portal-card space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-medium text-[#1b423a]">
          {batch.locationId} · {batch.donationIds.length} {batch.donationIds.length === 1 ? 'donation' : 'donations'}
        </h3>
        <Badge tone={batch.status === 'VERIFIED' ? 'teal' : batch.status === 'CANCELLED' ? 'red' : 'indigo'}>
          {batch.assigned && batch.status === 'CREATED' ? 'Assigned' : label(batch.status)}
        </Badge>
      </div>
      <p className="break-all font-mono text-xs text-[#5d7670]">{batch.id}</p>
      {batch.status !== 'CANCELLED' && (
        <StepTrack steps={['Created', 'Assigned', 'Collected', 'Verified']} currentIndex={stepIndex} />
      )}
      {batch.assigned ? (
        <p className="text-sm text-[#3d5a53]">
          Volunteer:{' '}
          <strong className="text-[#1b423a]">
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
          <label className="text-xs font-semibold text-[#1b423a]">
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e7c4c5] bg-[#fceeee] p-3 text-xs text-[#8d2327]">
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
        <div className="space-y-2">
          {batch.inspections.map((inspection) => (
            <div key={inspection.donationId} className="rounded-xl bg-[#f5f9fa] p-3 text-xs text-[#3d5a53]">
              <p className="font-mono font-semibold text-[#1b423a]">{inspection.donationId}</p>
              {inspection.items.map((item) => (
                <p key={item.category} className="mt-0.5">
                  <span className="capitalize font-medium">{label(item.category)}</span> · {item.quantity} usable,{' '}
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
            <h2 className="font-display text-lg font-medium text-[#1b423a]">
              {ngoAccount ? ngoAccount.name : request.ngoId}
            </h2>
            {request.urgent && <Badge tone="red">Urgent</Badge>}
            <NgoRequestStatusBadge status={request.status} />
          </div>
          <p className="mt-0.5 font-mono text-xs text-[#5d7670]">
            {request.requestId}
            {ngoAccount ? ` · ${ngoAccount.email}` : ''} · {new Date(request.requestedAt).toLocaleString()}
          </p>
        </div>
      </div>

      {request.notes && (
        <p className="whitespace-pre-wrap break-words rounded-xl bg-[#f5f9fa] px-3.5 py-2.5 text-sm text-[#3d5a53]">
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
                <label key={row.category} className="rounded-xl border border-[#e3eeef] bg-[#f7fbfb] p-3 text-xs font-semibold text-[#1b423a]">
                  <span className="capitalize">{label(row.category)}</span>
                  <span className="mt-0.5 block font-normal text-[#5d7670]">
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
              {action.isPending ? 'Reserving stock…' : 'Approve & reserve stock'}
            </Button>
            <Button variant="secondary" disabled={action.isPending} onClick={() => setRejecting(!rejecting)}>
              Reject request
            </Button>
          </div>
          {rejecting && (
            <div className="space-y-2.5 rounded-xl border border-[#e7c4c5] bg-[#fceeee] p-3.5">
              <label className="block text-xs font-semibold text-[#8d2327]">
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
        <p className="text-sm font-medium text-[#3d5a53]">
          {(request.approvedItems ?? request.requestedItems)
            .map((row) => `${row.quantity} ${label(row.category)}`)
            .join(', ')}
        </p>
      )}

      {request.rejectionReason && (
        <p className="rounded-xl bg-[#fceeee] px-3 py-2 text-sm text-[#8d2327]">
          Rejection reason: {request.rejectionReason}
        </p>
      )}

      {(request.status === 'APPROVED' || request.status === 'PARTIALLY_APPROVED') &&
        (assigned ? (
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0f6b5d]">
            <Truck size={15} aria-hidden="true" /> Delivery created — track progress in Deliveries
          </p>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2.5 border-t border-[#e8f1f1] pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              action.mutate({ path: '/admin/deliveries', body: { requestId: request.requestId, volunteerId }, once: true });
            }}
          >
            <label className="text-xs font-semibold text-[#1b423a]">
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
      className="flex flex-wrap items-end gap-2.5 border-t border-[#e8f1f1] pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        action.mutate({ path: '/admin/deliveries/' + deliveryId + '/assign', body: { volunteerId } });
      }}
    >
      <label className="text-xs font-semibold text-[#1b423a]">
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
      className="grid gap-3 border-t border-[#e3eeef] pt-5 sm:grid-cols-2 lg:grid-cols-4"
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
        <h3 className="font-display text-lg font-medium text-[#1b423a]">Audited stock adjustment</h3>
      </div>
      <label className="text-xs font-semibold text-[#1b423a]">
        Stock location
        <select className="portal-field mt-1 bg-white" name="locationId">
          {locations.map((row) => (
            <option value={row.locationId} key={row.locationId}>
              {row.locationName}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-semibold text-[#1b423a]">
        Category
        <select className="portal-field mt-1 bg-white" name="category">
          {rows.map(({ category }) => (
            <option key={category} value={category}>
              {label(category)}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-semibold text-[#1b423a]">
        Quantity change (+ / -)
        <input className="portal-field mt-1 bg-white font-mono" name="delta" type="number" required min="-5000" max="5000" />
      </label>
      <label className="text-xs font-semibold text-[#1b423a]">
        Audit reason
        <input className="portal-field mt-1 bg-white" name="reason" required maxLength={200} placeholder="e.g. Recount after sorting" />
      </label>
      <div className="space-y-2 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="pine" disabled={action.isPending}>
          {action.isPending ? 'Saving…' : 'Save audited adjustment'}
        </Button>
        {clientError && (
          <p className="portal-error" role="alert">
            {clientError}
          </p>
        )}
        <ActionError error={action.error} />
        {action.isSuccess && (
          <p role="status" className="text-sm font-medium text-[#0f6b5d]">
            Adjustment saved to inventory and audit log.
          </p>
        )}
      </div>
    </form>
  );
}
