import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { NgoRequestStatusBadge } from '../components/NgoRequestStatusBadge';
import { useCancelNgoRequest, useNgoRequestDetail } from '../hooks/useNgoRequests';

export function NgoRequestDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { data: request, isLoading, isError, error } = useNgoRequestDetail(id);
  const cancelMutation = useCancelNgoRequest(id);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const handleConfirmCancel = async () => {
    try {
      await cancelMutation.mutateAsync();
      setConfirmingCancel(false);
    } catch {
      // Handled by cancelMutation.error
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-xl border border-frost bg-surface p-8 text-center text-sm text-frost-muted">
        Loading request details...
      </div>
    );
  }

  if (isError || !request) {
    return (
      <div className="space-y-4 rounded-xl border border-berry/20 bg-berry-soft p-6 text-sm text-berry">
        <p>
          {error instanceof Error
            ? error.message
            : 'Unable to load this NGO stock request.'}
        </p>
        <Link to="/ngo/requests" className="inline-block">
          <Button variant="secondary" size="sm">
            Back to My Requests
          </Button>
        </Link>
      </div>
    );
  }

  const canCancel = request.status === 'PENDING' || (['APPROVED', 'PARTIALLY_APPROVED'].includes(request.status) && !request.deliveryId);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-frost-muted">
            Stock Request
          </p>
          <h1 className="mt-1 font-mono text-xl font-bold text-pine">
            {request.requestId}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <NgoRequestStatusBadge status={request.status} />
          <Link to="/ngo/requests">
            <Button variant="secondary" size="sm">
              Back to List
            </Button>
          </Link>
        </div>
      </div>

      {cancelMutation.isSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          Request cancelled successfully.
        </div>
      )}

      {cancelMutation.isError && (
        <div className="rounded-xl border border-berry/20 bg-berry-soft p-4 text-sm text-berry">
          {cancelMutation.error instanceof Error
            ? cancelMutation.error.message
            : 'Failed to cancel request.'}
        </div>
      )}

      <div className="space-y-6 rounded-xl border border-frost bg-surface p-6 shadow-frost">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium text-frost-muted">Requested At</p>
            <p className="mt-1 text-sm font-medium text-pine">
              {new Date(request.requestedAt).toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-frost-muted">Priority</p>
            <p className="mt-1 text-sm font-medium text-pine">
              {request.urgent ? 'Urgent' : 'Standard'}
            </p>
          </div>
          {request.cancelledAt && (
            <div>
              <p className="text-xs font-medium text-frost-muted">Cancelled At</p>
              <p className="mt-1 text-sm font-medium text-pine">
                {new Date(request.cancelledAt).toLocaleString()}
              </p>
            </div>
          )}
        </div>

        <div>
          <h2 className="text-sm font-semibold text-pine">Requested Items</h2>
          <ul className="mt-2 divide-y divide-frost rounded-lg border border-frost">
            {request.requestedItems.map((item) => (
              <li
                key={item.category}
                className="flex items-center justify-between px-4 py-3 text-sm"
              >
                <span className="font-medium text-pine">
                  {item.category.replace(/_/g, ' ')}
                </span>
                <span className="font-semibold text-pine">{item.quantity}</span>
              </li>
            ))}
          </ul>
        </div>

        {request.approvedItems && <div>
          <h2 className="text-sm font-semibold text-pine">Approved items</h2>
          <ul className="mt-2 divide-y divide-frost rounded-lg border border-frost">{request.approvedItems.map((item) =>
            <li key={item.category} className="flex justify-between px-4 py-3 text-sm"><span>{item.category.replaceAll('_', ' ')}</span><strong>{item.quantity}</strong></li>)}</ul>
        </div>}
        {request.rejectionReason && <p className="portal-error">Rejection reason: {request.rejectionReason}</p>}
        {request.deliveryId && <Link className="inline-block font-semibold text-verified underline" to="/ngo/deliveries">View delivery</Link>}
        {request.notes && (
          <div>
            <h2 className="text-sm font-semibold text-pine">Notes</h2>
            <p className="mt-1 rounded-lg bg-snow p-3 text-sm text-pine-body">
              {request.notes}
            </p>
          </div>
        )}

        {canCancel && (
          <div className="border-t border-frost pt-4">
            {!confirmingCancel ? (
              <Button
                variant="secondary"
                onClick={() => setConfirmingCancel(true)}
                className="border-berry/20 text-berry hover:bg-berry-soft"
              >
                Cancel Request
              </Button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-berry/20 bg-berry-soft p-4">
                <p className="text-sm font-medium text-rose-900">
                  Cancel this request? Any reserved stock will become available again.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setConfirmingCancel(false)}
                    disabled={cancelMutation.isPending}
                  >
                    Keep Request
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleConfirmCancel}
                    disabled={cancelMutation.isPending}
                    className="bg-rose-600 hover:bg-rose-700"
                  >
                    {cancelMutation.isPending ? 'Cancelling...' : 'Confirm Cancel'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
