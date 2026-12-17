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
          <h1 className="text-2xl font-bold text-slate-900">NGO Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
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
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          Failed to load dashboard data: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Total Requests</span>
            <ListChecks className="h-5 w-5 text-sky-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {isLoading ? '—' : requests.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Pending Approval</span>
            <Clock className="h-5 w-5 text-amber-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {isLoading ? '—' : pendingCount}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-sm font-medium">Cancelled</span>
            <XCircle className="h-5 w-5 text-slate-500" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {isLoading ? '—' : cancelledCount}
          </p>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Recent Requests</h2>
          <Link
            to="/ngo/requests"
            className="inline-flex items-center gap-1 text-sm font-medium text-sky-700 hover:text-sky-800"
          >
            View all <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="p-6 text-sm text-slate-500">Loading recent requests...</div>
        ) : recent.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            No stock requests yet. Create your first request to get started.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recent.map((req) => (
              <li key={req.requestId}>
                <Link
                  to={`/ngo/requests/${req.requestId}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50"
                >
                  <div>
                    <p className="font-mono text-sm font-semibold text-slate-900">
                      {req.requestId}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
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
