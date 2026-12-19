import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Package,
  PlusCircle,
  Truck,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import {
  EmptyState,
  KpiCard,
  PortalHero,
  StepTrack,
} from '@/features/operations/OperationsParts';
import { label, useStaffQuery, type Delivery, type StockRow } from '@/features/operations/operations-api';
import { useNgoRequestsList } from '../hooks/useNgoRequests';
import { NgoRequestStatusBadge } from '../components/NgoRequestStatusBadge';

interface NgoProfile {
  ngoId?: string;
  name?: string;
  organizationName?: string;
  email?: string;
}

const toRequestCategory = (category: string) =>
  category === 'jackets' ? 'WINTER_JACKETS' : category.toUpperCase();

export function NgoDashboardPage() {
  const navigate = useNavigate();
  const profile = useStaffQuery<NgoProfile>('/ngos/me');
  const inventoryQuery = useStaffQuery<Pick<StockRow, 'category' | 'available'>[]>('/ngos/inventory');
  const { data: requestsData, isLoading: requestsLoading, isError, error } = useNgoRequestsList(20);
  const deliveriesQuery = useQuery({
    queryKey: ['operations', '/ngos/deliveries', 'dashboard'],
    queryFn: ({ signal }) =>
      apiFetch<{ data: Delivery[] }>('/ngos/deliveries?limit=20', {
        signal,
        token: authProvider.getAccessToken(),
        envelope: true,
      }),
    retry: false,
    refetchOnMount: 'always',
  });

  const requests = requestsData?.data ?? [];
  const deliveries = deliveriesQuery.data?.data ?? [];
  const inventoryRows = (inventoryQuery.data ?? []).filter((row) => row.available > 0);

  const totalAvailable = inventoryRows.reduce((sum, row) => sum + row.available, 0);
  const pendingCount = requests.filter((r) => r.status === 'PENDING').length;
  const approvedCount = requests.filter((r) => r.status === 'APPROVED' || r.status === 'PARTIALLY_APPROVED').length;
  const inTransitDeliveries = deliveries.filter((d) => d.status === 'IN_TRANSIT');
  const incomingDeliveries = deliveries.filter((d) =>
    ['PENDING_ASSIGNMENT', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(d.status),
  );
  const deliveredCount = deliveries.filter((d) => d.status === 'DELIVERED').length;

  const orgName = profile.data?.organizationName || profile.data?.name || 'Partner NGO';
  const recentRequests = requests.slice(0, 5);
  const maxStock = Math.max(1, ...inventoryRows.map((row) => row.available));

  return (
    <div className="space-y-6">
      <PortalHero
        eyebrow="PARTNER NGO · WINTER DISTRIBUTION HUB"
        title={orgName}
        accent="hub."
        description="Browse physically verified campus winter stock, submit prioritized requests for your community, and confirm incoming clothing deliveries."
        glyph="family"
        actions={
          <>
            {inTransitDeliveries.length > 0 && (
              <Link to="/ngo/deliveries">
                <Button variant="warm">
                  <Truck size={16} aria-hidden="true" />
                  Confirm {inTransitDeliveries.length} incoming {inTransitDeliveries.length === 1 ? 'delivery' : 'deliveries'}
                </Button>
              </Link>
            )}
            <Link to="/ngo/requests/new">
              <Button variant="pine">
                <PlusCircle size={16} aria-hidden="true" />
                Request winter clothing
              </Button>
            </Link>
            <Link to="/ngo/inventory">
              <Button variant="secondary">
                <Boxes size={16} aria-hidden="true" />
                Browse verified stock ({totalAvailable})
              </Button>
            </Link>
          </>
        }
      />

      {inTransitDeliveries.length > 0 && (
        <div className="portal-alert-strip" role="region" aria-label="Incoming deliveries ready for confirmation">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#a4654c] text-white">
              <Truck size={18} aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#7f4630]">
                {inTransitDeliveries.length}{' '}
                {inTransitDeliveries.length === 1 ? 'shipment is' : 'shipments are'} in transit to your organisation
              </p>
              <p className="text-xs text-[#8f5741]">
                Once the volunteer hands over the garments, confirm received counts or log any discrepancy.
              </p>
            </div>
          </div>
          <Link to="/ngo/deliveries">
            <Button variant="warm" size="sm">
              Confirm receipt <ArrowRight size={15} aria-hidden="true" />
            </Button>
          </Link>
        </div>
      )}

      {isError && (
        <div className="rounded-2xl border border-[#e5c2c3] bg-[#fceeee] px-5 py-4 text-sm text-[#8d2327]" role="alert">
          Failed to load stock requests: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      {/* 4 Interactive NGO KPI Tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard
          label="Verified stock ready"
          value={inventoryQuery.isPending ? '—' : totalAvailable}
          hint={`${inventoryRows.length} categories available now`}
          icon={<Package size={18} />}
          tone="verified"
          onClick={() => navigate('/ngo/inventory')}
        />
        <KpiCard
          label="Pending approval"
          value={requestsLoading ? '—' : pendingCount}
          hint={`${requests.length} total requests`}
          icon={<Clock size={18} />}
          tone={pendingCount > 0 ? 'warm' : 'default'}
          onClick={() => navigate('/ngo/requests')}
        />
        <KpiCard
          label="Approved & reserved"
          value={requestsLoading ? '—' : approvedCount}
          hint="Allocated for your NGO"
          icon={<ClipboardCheck size={18} />}
          onClick={() => navigate('/ngo/requests')}
        />
        <KpiCard
          label="Incoming deliveries"
          value={deliveriesQuery.isPending ? '—' : incomingDeliveries.length}
          hint={
            inTransitDeliveries.length > 0
              ? `${inTransitDeliveries.length} in transit now`
              : `${deliveredCount} completed`
          }
          icon={<Truck size={18} />}
          tone={inTransitDeliveries.length > 0 ? 'warm' : 'default'}
          onClick={() => navigate('/ngo/deliveries')}
        />
      </div>

      {/* Asymmetric 12-col Dashboard Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 cols: Active Deliveries + Recent Requests */}
        <div className="space-y-6 lg:col-span-7">
          {incomingDeliveries.length > 0 && (
            <section className="portal-card space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-medium text-[#1b423a]">Active shipments</h2>
                <Link to="/ngo/deliveries" className="inline-flex items-center gap-1 text-sm font-semibold text-[#0f6b5d] hover:text-[#1b423a]">
                  All deliveries <ArrowRight size={14} />
                </Link>
              </div>
              <ul className="space-y-3">
                {incomingDeliveries.slice(0, 3).map((delivery) => {
                  const stepIndex =
                    delivery.status === 'PENDING_ASSIGNMENT'
                      ? 0
                      : delivery.status === 'ASSIGNED'
                        ? 1
                        : delivery.status === 'PICKED_UP'
                          ? 2
                          : 3;
                  return (
                    <li key={delivery.id} className="space-y-3 rounded-2xl border border-[#dce8e9] bg-[#f8fbfb] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#1b423a]">{delivery.requestId}</span>
                        <Badge tone={delivery.status === 'IN_TRANSIT' ? 'amber' : 'indigo'}>
                          {label(delivery.status)}
                        </Badge>
                      </div>
                      <StepTrack
                        steps={['Reserved', 'Assigned', 'Picked up', 'In transit', 'Delivered']}
                        currentIndex={stepIndex}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-[#3d5a53]">
                          {delivery.items.map((item) => `${item.quantity} ${label(item.category)}`).join(', ')}
                        </p>
                        {delivery.status === 'IN_TRANSIT' && (
                          <Link to="/ngo/deliveries">
                            <Button variant="warm" size="sm">
                              Confirm arrival <ArrowRight size={14} />
                            </Button>
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="portal-card space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-medium text-[#1b423a]">Recent stock requests</h2>
              <Link
                to="/ngo/requests"
                className="inline-flex items-center gap-1 text-sm font-semibold text-[#0f6b5d] hover:text-[#1b423a]"
              >
                View all <ArrowRight size={14} />
              </Link>
            </div>

            {requestsLoading ? (
              <div className="space-y-2.5">
                <div className="portal-skeleton h-16" />
                <div className="portal-skeleton h-16" />
              </div>
            ) : recentRequests.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck size={20} />}
                title="No stock requests yet"
                description="Check available verified campus clothing and submit your first winter distribution request."
                action={
                  <Link to="/ngo/requests/new">
                    <Button variant="pine" size="sm">
                      <PlusCircle size={15} aria-hidden="true" /> Create stock request
                    </Button>
                  </Link>
                }
              />
            ) : (
              <ul className="divide-y divide-[#e6f0f0]">
                {recentRequests.map((req) => (
                  <li key={req.requestId}>
                    <Link
                      to={`/ngo/requests/${req.requestId}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-3.5 transition-colors hover:bg-[#f5fafa]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-[#1b423a]">{req.requestId}</span>
                          {req.urgent && <Badge tone="red">Urgent</Badge>}
                        </div>
                        <p className="text-sm text-[#3d5a53]">
                          {req.requestedItems.map((i) => `${i.quantity} ${label(i.category)}`).join(', ')}
                        </p>
                        <p className="font-mono text-[11px] text-[#5d7670]">
                          {new Date(req.requestedAt).toLocaleString()}
                        </p>
                      </div>
                      <NgoRequestStatusBadge status={req.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right 5 cols: Live Verified Campus Stock Snapshot + Workflow Guide */}
        <div className="space-y-6 lg:col-span-5">
          <section className="portal-card space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Boxes size={18} className="text-[#0f6b5d]" aria-hidden="true" />
                <h2 className="font-display text-xl font-medium text-[#1b423a]">Verified stock ready</h2>
              </div>
              <Link to="/ngo/inventory" className="inline-flex items-center gap-1 text-sm font-semibold text-[#0f6b5d] hover:text-[#1b423a]">
                Full list <ArrowRight size={14} />
              </Link>
            </div>

            {inventoryQuery.isPending ? (
              <div className="space-y-2.5">
                <div className="portal-skeleton h-10" />
                <div className="portal-skeleton h-10" />
              </div>
            ) : inventoryRows.length === 0 ? (
              <EmptyState
                icon={<Package size={20} />}
                title="No verified stock available yet"
                description="Volunteers are inspecting campus drops. Verified garments will appear here as soon as they pass quality checks."
              />
            ) : (
              <ul className="space-y-3">
                {inventoryRows.slice(0, 6).map((row) => (
                  <li key={row.category} className="space-y-1.5 rounded-xl border border-[#e3eeef] bg-[#f8fbfb] px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-semibold capitalize text-[#1b423a]">{label(row.category)}</span>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono font-semibold tabular-nums text-[#0f6b5d]">{row.available}</span>
                        <Link
                          to={`/ngo/requests/new?category=${encodeURIComponent(toRequestCategory(row.category))}`}
                          className="text-xs font-semibold text-[#245245] underline underline-offset-2 hover:text-[#a4654c]"
                        >
                          Request
                        </Link>
                      </div>
                    </div>
                    <div className="portal-meter-track">
                      <div
                        className="portal-meter-fill"
                        style={{ width: `${Math.round((row.available / maxStock) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <Link to="/ngo/requests/new" className="block">
              <Button variant="pine" className="w-full">
                <PlusCircle size={16} aria-hidden="true" /> Build a stock request
              </Button>
            </Link>
          </section>

          <section className="portal-card space-y-3">
            <h2 className="font-display text-lg font-medium text-[#1b423a]">Distribution steps</h2>
            <ol className="space-y-2.5 text-sm text-[#3d5a53]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#0f6b5d]" aria-hidden="true" />
                <span><strong>Request verified items</strong> based on live available stock and urgency.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#0f6b5d]" aria-hidden="true" />
                <span><strong>Admin reserves stock</strong> atomically and assigns a student volunteer for dispatch.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#0f6b5d]" aria-hidden="true" />
                <span><strong>Confirm receipt</strong> when the shipment arrives, or log missing/damaged items transparently.</span>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
