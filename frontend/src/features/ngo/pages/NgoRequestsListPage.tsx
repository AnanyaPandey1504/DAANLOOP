import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList, PlusCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, PortalHero } from '@/features/operations/OperationsParts';
import { label } from '@/features/operations/operations-api';
import { NgoRequestStatusBadge } from '../components/NgoRequestStatusBadge';
import { useNgoRequestsList } from '../hooks/useNgoRequests';

export function NgoRequestsListPage() {
  const [cursorHistory, setCursorHistory] = useState<(string | undefined)[]>([undefined]);
  const currentCursor = cursorHistory[cursorHistory.length - 1];

  const { data, isLoading, isError, error } = useNgoRequestsList(20, currentCursor);
  const requests = data?.data ?? [];
  const nextToken = data?.meta?.nextToken;

  const handleNextPage = () => {
    if (nextToken) {
      setCursorHistory((prev) => [...prev, nextToken]);
    }
  };

  const handlePrevPage = () => {
    if (cursorHistory.length > 1) {
      setCursorHistory((prev) => prev.slice(0, -1));
    }
  };

  return (
    <div className="space-y-6">
      <PortalHero
        eyebrow="STOCK REQUEST HISTORY"
        title="My stock"
        accent="requests."
        description="Track approval status, approved allocations, and linked delivery handovers for every request submitted by your organisation."
        actions={
          <Link to="/ngo/requests/new">
            <Button variant="pine">
              <PlusCircle size={16} aria-hidden="true" /> New stock request
            </Button>
          </Link>
        }
      />

      {isError && (
        <div className="rounded-2xl border border-[#e5c2c3] bg-[#fceeee] px-5 py-4 text-sm text-[#8d2327]">
          Failed to load requests: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      <div className="portal-card overflow-hidden p-0">
        {isLoading ? (
          <div className="space-y-3 p-6">
            <div className="portal-skeleton h-12" />
            <div className="portal-skeleton h-12" />
            <div className="portal-skeleton h-12" />
          </div>
        ) : requests.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<ClipboardList size={22} />}
              title="No stock requests yet"
              description="Submit a stock request for blankets, sweaters, jackets, or other verified winter garments."
              action={
                <Link to="/ngo/requests/new">
                  <Button variant="pine" size="sm">Create stock request</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#e3eeef] text-left text-sm">
              <thead className="bg-[#f5f9fa] text-xs font-semibold text-[#5d7670]">
                <tr>
                  <th className="px-5 py-3.5">Request ID</th>
                  <th className="px-5 py-3.5">Requested items</th>
                  <th className="px-5 py-3.5">Priority</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Requested at</th>
                  <th className="px-5 py-3.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6f0f0]">
                {requests.map((req) => (
                  <tr key={req.requestId} className="transition-colors hover:bg-[#f6fafa]">
                    <td className="whitespace-nowrap px-5 py-4 font-mono font-medium text-[#1b423a]">
                      {req.requestId}
                    </td>
                    <td className="px-5 py-4 capitalize text-[#3d5a53]">
                      {req.requestedItems.map((i) => `${i.quantity} ${label(i.category)}`).join(', ')}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      {req.urgent ? <Badge tone="red">Urgent</Badge> : <span className="text-xs text-[#5d7670]">Standard</span>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <NgoRequestStatusBadge status={req.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-[#5d7670]">
                      {new Date(req.requestedAt).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <Link
                        to={`/ngo/requests/${req.requestId}`}
                        className="inline-flex items-center gap-1 font-semibold text-[#0f6b5d] hover:text-[#1b423a]"
                      >
                        Open <ArrowRight size={14} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(cursorHistory.length > 1 || nextToken) && (
        <div className="flex items-center justify-between">
          <Button
            variant="secondary"
            size="sm"
            onClick={handlePrevPage}
            disabled={cursorHistory.length <= 1 || isLoading}
          >
            Previous
          </Button>
          <span className="font-mono text-xs text-[#5d7670]">Page {cursorHistory.length}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleNextPage}
            disabled={!nextToken || isLoading}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
