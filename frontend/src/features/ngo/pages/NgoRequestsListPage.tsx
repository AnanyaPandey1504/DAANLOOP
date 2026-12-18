import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Stock Requests</h1>
          <p className="mt-1 text-sm text-slate-600">
            View all clothing stock requests submitted by your NGO.
          </p>
        </div>
        <Link to="/ngo/requests/new">
          <Button variant="primary">
            <PlusCircle className="mr-2 h-4 w-4" />
            New Request
          </Button>
        </Link>
      </div>

      {isError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          Failed to load requests: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading your stock requests...
          </div>
        ) : requests.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600">No stock requests found.</p>
            <Link to="/ngo/requests/new" className="mt-4 inline-block">
              <Button variant="primary" size="sm">
                Create Stock Request
              </Button>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Request ID</th>
                  <th className="px-5 py-3">Items</th>
                  <th className="px-5 py-3">Priority</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Requested At</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((req) => (
                  <tr key={req.requestId} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-5 py-4 font-mono font-medium text-slate-900">
                      {req.requestId}
                    </td>
                    <td className="px-5 py-4 text-slate-700">
                      {req.requestedItems
                        .map((i) => `${i.category.replace(/_/g, ' ')} (${i.quantity})`)
                        .join(', ')}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      {req.urgent ? (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                          Urgent
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">Standard</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <NgoRequestStatusBadge status={req.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-500">
                      {new Date(req.requestedAt).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <Link
                        to={`/ngo/requests/${req.requestId}`}
                        className="font-medium text-sky-700 hover:text-sky-800"
                      >
                        View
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
          <span className="text-xs text-slate-500">Page {cursorHistory.length}</span>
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
