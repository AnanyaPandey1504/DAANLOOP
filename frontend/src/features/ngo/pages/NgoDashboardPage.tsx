import { Link } from 'react-router-dom';
import { ArrowRight, Clock, ListChecks, PlusCircle, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useNgoRequestsList } from '../hooks/useNgoRequests';
import { NgoRequestStatusBadge } from '../components/NgoRequestStatusBadge';

export function NgoDashboardPage() {
  const { data, isLoading, isError, error } = useNgoRequestsList(20);
  const requests = data?.data ?? [];

  const pendingCount = requests.filter((r) => r.status === 'PENDING').length;
  const cancelledCount = requests.filter((r) => r.status === 'CANCELLED').length;
  const recent = requests.slice(0, 5);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="portal-title">NGO Dashboard</h1>
          <p className="mt-1 text-sm text-pine-body">
            Submit clothing stock requests and track their approval status.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/ngo/requests">
            <Button variant="secondary">View All Requests</Button>
          </Link>
          <Link to="/ngo/requests/new">
            <Button variant="primary">
              <PlusCircle className="mr-2 h-4 w-4" />
              New Stock Request
            </Button>
          </Link>
        </div>
      </div>

      {isError && (
        <div className="rounded-xl border border-berry/20 bg-berry-soft p-4 text-sm text-berry">
          Failed to load dashboard data: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-frost bg-surface p-5 shadow-frost">
          <div className="flex items-center justify-between text-frost-muted">
            <span className="text-sm font-medium">Total Requests</span>
            <ListChecks className="h-5 w-5 text-verified" />
          </div>
          <p className="mt-3 text-3xl font-bold text-pine">
            {isLoading ? '—' : requests.length}
          </p>
        </div>

        <div className="rounded-xl border border-frost bg-surface p-5 shadow-frost">
          <div className="flex items-center justify-between text-frost-muted">
            <span className="text-sm font-medium">Pending Approval</span>
            <Clock className="h-5 w-5 text-brass" />
          </div>
          <p className="mt-3 text-3xl font-bold text-pine">
            {isLoading ? '—' : pendingCount}
          </p>
        </div>

        <div className="rounded-xl border border-frost bg-surface p-5 shadow-frost">
          <div className="flex items-center justify-between text-frost-muted">
            <span className="text-sm font-medium">Cancelled</span>
            <XCircle className="h-5 w-5 text-frost-muted" />
          </div>
          <p className="mt-3 text-3xl font-bold text-pine">
            {isLoading ? '—' : cancelledCount}
          </p>
        </div>
      </div>

      <section className="rounded-xl border border-frost bg-surface shadow-frost">
        <div className="flex items-center justify-between border-b border-frost px-5 py-4">
          <h2 className="text-base font-semibold text-pine">Recent Requests</h2>
          <Link
            to="/ngo/requests"
            className="inline-flex items-center gap-1 text-sm font-medium text-verified hover:text-pine"
          >
            View all <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="p-6 text-sm text-frost-muted">Loading recent requests...</div>
        ) : recent.length === 0 ? (
          <div className="p-6 text-center text-sm text-frost-muted">
            No stock requests yet. Create your first request to get started.
          </div>
        ) : (
          <ul className="divide-y divide-frost">
            {recent.map((req) => (
              <li key={req.requestId}>
                <Link
                  to={`/ngo/requests/${req.requestId}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-snow"
                >
                  <div>
                    <p className="font-mono text-sm font-semibold text-pine">
                      {req.requestId}
                    </p>
                    <p className="mt-0.5 text-xs text-frost-muted">
                      {req.requestedItems.length} item(s) ·{' '}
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
  );
}
