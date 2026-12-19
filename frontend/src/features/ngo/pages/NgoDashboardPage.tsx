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
  usePortalReveal,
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
  const revealRef = usePortalReveal([requestsLoading, inventoryQuery.isSuccess]);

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

  const orgName = profile.data?.organizationName || profile.data?.name || 'Partner NGO overview';
  const recentRequests = requests.slice(0, 5);
  const maxStock = Math.max(1, ...inventoryRows.map((row) => row.available));

  return (
    <div ref={revealRef} className="space-y-6">
      <PortalHero
        title={orgName}
        description="Browse physically verified campus stock, request winter clothing for your community, and confirm incoming shipments."
        actions={
          <Link to="/ngo/inventory">
            <Button variant="secondary" size="sm">
              <Boxes size={15} aria-hidden="true" /> Browse stock ({totalAvailable})
            </Button>
          </Link>
        }
      />

      {inTransitDeliveries.length > 0 && (
        <div className="portal-alert-strip" role="region" aria-label="Incoming deliveries" data-reveal>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#92533d] text-white">
              <Truck size={16} aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#6d3a28]">
                {inTransitDeliveries.length}{' '}
                {inTransitDeliveries.length === 1 ? 'shipment is' : 'shipments are'} in transit to your organisation
              </p>
              <p className="text-xs text-[#7f4935]">
                Confirm received garment counts or report any discrepancy upon handover.
              </p>
            </div>
          </div>
          <Link to="/ngo/deliveries">
            <Button variant="warm" size="sm">
              Confirm receipt <ArrowRight size={14} aria-hidden="true" />
            </Button>
          </Link>
        </div>
      )}

      {isError && (
        <div className="portal-error" role="alert">
          Failed to load stock requests: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      {/* Balanced 4-up KPI Ledger */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard
          label="Verified stock ready"
          value={inventoryQuery.isPending ? '—' : totalAvailable}
          hint={`${inventoryRows.length} categories available`}
          icon={<Package size={17} />}
          tone="verified"
          onClick={() => navigate('/ngo/inventory')}
        />
        <KpiCard
          label="Pending approval"
          value={requestsLoading ? '—' : pendingCount}
          hint={`${requests.length} total requests`}
          icon={<Clock size={17} />}
          tone={pendingCount > 0 ? 'warm' : 'default'}
          onClick={() => navigate('/ngo/requests')}
        />
        <KpiCard
          label="Approved & reserved"
          value={requestsLoading ? '—' : approvedCount}
          hint="Allocated for your NGO"
          icon={<ClipboardCheck size={17} />}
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
          icon={<Truck size={17} />}
          tone={inTransitDeliveries.length > 0 ? 'warm' : 'default'}
          onClick={() => navigate('/ngo/deliveries')}
        />
      </div>

      {/* Gapless 12-column Bento Split: 7 + 5 */}
      <div className="grid grid-flow-dense grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          {incomingDeliveries.length > 0 && (
            <section className="portal-card" data-reveal>
              <div className="portal-card-head">
                <h2 className="portal-card-title">Active shipments</h2>
                <Link to="/ngo/deliveries" className="inline-flex items-center gap-1 text-sm font-medium text-[#28584a] hover:underline">
                  All deliveries <ArrowRight size={14} />
                </Link>
              </div>
              <ul className="divide-y divide-[#ebf2f3]">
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
                    <li key={delivery.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#214b43]">{delivery.requestId}</span>
                        <Badge tone={delivery.status === 'IN_TRANSIT' ? 'amber' : 'indigo'}>
                          {label(delivery.status)}
                        </Badge>
                      </div>
                      <StepTrack
                        steps={['Reserved', 'Assigned', 'Picked up', 'In transit', 'Delivered']}
                        currentIndex={stepIndex}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-[#3f5956]">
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

          <section className="portal-card" data-reveal>
            <div className="portal-card-head">
              <h2 className="portal-card-title">Recent stock requests</h2>
              <Link
                to="/ngo/requests"
                className="inline-flex items-center gap-1 text-sm font-medium text-[#28584a] hover:underline"
              >
                View all <ArrowRight size={14} />
              </Link>
            </div>

            {requestsLoading ? (
              <div className="space-y-2.5">
                <div className="portal-skeleton h-14" />
                <div className="portal-skeleton h-14" />
              </div>
            ) : recentRequests.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck size={20} />}
                title="No stock requests yet"
                description="Review live verified inventory and submit your first request."
                action={
                  <Link to="/ngo/requests/new">
                    <Button variant="pine" size="sm">
                      <PlusCircle size={14} aria-hidden="true" /> Create stock request
                    </Button>
                  </Link>
                }
              />
            ) : (
              <ul className="divide-y divide-[#ebf2f3]">
                {recentRequests.map((req) => (
                  <li key={req.requestId}>
                    <Link
                      to={`/ngo/requests/${req.requestId}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 transition-colors hover:bg-[#f7fbfb]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-[#214b43]">{req.requestId}</span>
                          {req.urgent && <Badge tone="red">Urgent</Badge>}
                        </div>
                        <p className="text-sm text-[#496461]">
                          {req.requestedItems.map((i) => `${i.quantity} ${label(i.category)}`).join(', ')}
                        </p>
                        <p className="font-mono text-[11px] text-[#59716f]">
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

        <div className="space-y-5 lg:col-span-5">
          <section className="portal-card space-y-4" data-reveal>
            <div className="portal-card-head mb-0">
              <h2 className="portal-card-title">Verified stock ready</h2>
              <Link to="/ngo/inventory" className="inline-flex items-center gap-1 text-sm font-medium text-[#28584a] hover:underline">
                Full list <ArrowRight size={14} />
              </Link>
            </div>

            {inventoryQuery.isPending ? (
              <div className="space-y-2.5">
                <div className="portal-skeleton h-9" />
                <div className="portal-skeleton h-9" />
              </div>
            ) : inventoryRows.length === 0 ? (
              <EmptyState
                icon={<Package size={20} />}
                title="No verified stock available"
                description="Usable garments appear here once volunteers complete physical inspection."
              />
            ) : (
              <ul className="divide-y divide-[#ebf2f3]">
                {inventoryRows.slice(0, 6).map((row) => (
                  <li key={row.category} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium capitalize text-[#214b43]">{label(row.category)}</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold tabular-nums text-[#28584a]">{row.available}</span>
                        <Link
                          to={`/ngo/requests/new?category=${encodeURIComponent(toRequestCategory(row.category))}`}
                          className="text-xs font-semibold text-[#28584a] underline underline-offset-2 hover:text-[#92533d]"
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

            <Link to="/ngo/requests/new" className="block pt-1">
              <Button variant="pine" className="w-full">
                <PlusCircle size={15} aria-hidden="true" /> Create stock request
              </Button>
            </Link>
          </section>

          <section className="portal-card" data-reveal>
            <h2 className="portal-card-title mb-3">How fulfillment works</h2>
            <ol className="space-y-2.5 text-sm text-[#496461]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#1e6b5b]" aria-hidden="true" />
                <span>Request verified items based on live available stock.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#1e6b5b]" aria-hidden="true" />
                <span>Administrators reserve approved stock and assign a volunteer runner.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#1e6b5b]" aria-hidden="true" />
                <span>Confirm received counts upon delivery or log any discrepancy.</span>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
