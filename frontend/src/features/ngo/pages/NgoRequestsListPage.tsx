import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList, PlusCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, PortalHero, usePortalReveal } from '@/features/operations/OperationsParts';
import { label } from '@/features/operations/operations-api';
import { NgoRequestStatusBadge } from '../components/NgoRequestStatusBadge';
import { useNgoRequestsList } from '../hooks/useNgoRequests';

export function NgoRequestsListPage() {
  const [cursorHistory, setCursorHistory] = useState<(string | undefined)[]>([undefined]);
  const currentCursor = cursorHistory[cursorHistory.length - 1];

  const { data, isLoading, isError, error } = useNgoRequestsList(20, currentCursor);
  const requests = data?.data ?? [];
  const nextToken = data?.meta?.nextToken;
  const revealRef = usePortalReveal([isLoading, currentCursor]);

  const handleNextPage = () => {
    if (nextToken) setCursorHistory((prev) => [...prev, nextToken]);
  };

  const handlePrevPage = () => {
    if (cursorHistory.length > 1) setCursorHistory((prev) => prev.slice(0, -1));
  };

  return (
    <div ref={revealRef} className="space-y-6">
      <PortalHero
        title="My stock requests"
        description="Review approval status, allocated quantities, and linked deliveries for your organisation."
        actions={
          <Link to="/ngo/requests/new">
            <Button variant="pine" size="sm">
              <PlusCircle size={15} aria-hidden="true" /> New request
            </Button>
          </Link>
        }
      />

      {isError && (
        <div className="portal-error" role="alert">
          Failed to load requests: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      <div className="portal-card overflow-hidden p-0" data-reveal>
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
              description="Submit a request for verified winter garments."
              action={
                <Link to="/ngo/requests/new">
                  <Button variant="pine" size="sm">Create stock request</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#dce6e8] text-left text-sm">
              <thead className="bg-[#f4f8f9] text-xs font-semibold text-[#59716f]">
                <tr>
                  <th className="px-5 py-3">Request ID</th>
                  <th className="px-5 py-3">Requested items</th>
                  <th className="px-5 py-3">Priority</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Requested at</th>
                  <th className="px-5 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ebf2f3]">
                {requests.map((req) => (
                  <tr key={req.requestId} className="transition-colors hover:bg-[#f7fbfb]">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono font-medium text-[#214b43]">
                      {req.requestId}
                    </td>
                    <td className="px-5 py-3.5 capitalize text-[#3f5956]">
                      {req.requestedItems.map((i) => `${i.quantity} ${label(i.category)}`).join(', ')}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {req.urgent ? <Badge tone="red">Urgent</Badge> : <span className="text-xs text-[#59716f]">Standard</span>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <NgoRequestStatusBadge status={req.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-[#59716f]">
                      {new Date(req.requestedAt).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <Link
                        to={`/ngo/requests/${req.requestId}`}
                        className="inline-flex items-center gap-1 font-semibold text-[#28584a] hover:text-[#92533d]"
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
          <span className="font-mono text-xs text-[#59716f]">Page {cursorHistory.length}</span>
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
