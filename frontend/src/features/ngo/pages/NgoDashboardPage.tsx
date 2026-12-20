import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { Badge } from '@/components/ui/Badge';
import { categoryName, EmptyState, itemSummary, PageTitle, QueryContent } from '@/features/operations/OperationsParts';
import { label, useStaffQuery, type Delivery, type StockRow } from '@/features/operations/operations-api';
import { useNgoRequestsList } from '../hooks/useNgoRequests';
import { RequestRows } from '../components/RequestRows';

interface NgoProfile {
  name?: string;
  organizationName?: string;
}

const toRequestCategory = (category: string) =>
  category === 'jackets' ? 'WINTER_JACKETS' : category.toUpperCase();

export function NgoDashboardPage() {
  const profile = useStaffQuery<NgoProfile>('/ngos/me');
  const inventoryQuery = useStaffQuery<Pick<StockRow, 'category' | 'available'>[]>('/ngos/inventory');
  const requests = useNgoRequestsList(20);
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
  const deliveries = deliveriesQuery.data?.data ?? [];
  const incomingDeliveries = deliveries.filter((d) =>
    ['PENDING_ASSIGNMENT', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT'].includes(d.status),
  );
  const orgName = profile.data?.organizationName || profile.data?.name || 'Overview';
  const recentRequests = requests.data?.data.slice(0, 5) ?? [];
  const inventoryRows = (inventoryQuery.data ?? []).filter((row) => row.available > 0);

  return (
    <div className="space-y-6">
      <PageTitle
        title={orgName}
        actions={
          <Link to="/ngo/requests/new" className="inline-flex items-center gap-2 rounded-lg bg-[#28584a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#173f34]">
            <Plus size={16} aria-hidden="true" /> New request
          </Link>
        }
      />

      <QueryContent query={deliveriesQuery} skeletonRows={1}>
        {() => incomingDeliveries.length > 0 && (
          <section className="portal-card">
            <div className="portal-card-head">
              <h2 className="portal-card-title">Incoming deliveries</h2>
              <Link to="/ngo/deliveries" className="text-sm font-medium text-[#28584a] hover:underline">
                All deliveries
              </Link>
            </div>
            {incomingDeliveries.map((delivery) => (
              <Link key={delivery.id} to="/ngo/deliveries" className="portal-list-row flex-wrap">
                <span className="min-w-0 flex-auto">
                  {itemSummary(delivery.items)}
                  <span className="block text-xs text-[#59716f]" title={delivery.requestId}>
                    {delivery.requestId.slice(0, 12)}
                  </span>
                </span>
                <Badge tone={delivery.status === 'IN_TRANSIT' ? 'amber' : 'indigo'}>
                  {label(delivery.status)}
                </Badge>
                {delivery.status === 'IN_TRANSIT' && <span className="text-sm">Confirm receipt</span>}
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ))}
          </section>
        )}
      </QueryContent>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="portal-card">
          <div className="portal-card-head">
            <h2 className="portal-card-title">Recent requests</h2>
            <Link to="/ngo/requests" className="text-sm font-medium text-[#28584a] hover:underline">
              All requests
            </Link>
          </div>
          <QueryContent query={requests}>
            {() => recentRequests.length === 0 ? (
              <EmptyState title="No requests yet" />
            ) : (
              <RequestRows requests={recentRequests} />
            )}
          </QueryContent>
        </section>

        <section className="portal-card">
          <div className="portal-card-head">
            <h2 className="portal-card-title">Available stock</h2>
            <Link to="/ngo/inventory" className="text-sm font-medium text-[#28584a] hover:underline">
              Full list
            </Link>
          </div>
          <QueryContent query={inventoryQuery}>
            {() => inventoryRows.length === 0 ? (
              <EmptyState title="No items available" />
            ) : (
              <ul className="divide-y divide-[#ebf2f3]">
                {inventoryRows.slice(0, 6).map((row) => (
                  <li key={row.category} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium capitalize text-[#214b43]">{categoryName(row.category)}</span>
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
                  </li>
                ))}
              </ul>
            )}
          </QueryContent>
        </section>
      </div>
    </div>
  );
}
