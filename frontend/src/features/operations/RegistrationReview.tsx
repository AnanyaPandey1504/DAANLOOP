import { useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  FileBadge2,
  Hash,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { DROP_LOCATIONS } from '@/lib/constants';
import { ActionError, EmptyState, QueryContent } from './OperationsParts';
import { label, useStaffAction, useStaffQuery, type RegistrationRecord } from './operations-api';

type Filter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

const locationLabel = (code?: string) => {
  if (!code || code === 'ANY') return 'Any campus drop point';
  const found = DROP_LOCATIONS.find((item) => item.locationId === code);
  return found ? `${found.locationName} (${found.locationId})` : code;
};

export function RegistrationReview({ initialRows }: { initialRows?: RegistrationRecord[] }) {
  const requests = useStaffQuery<RegistrationRecord[]>('/admin/registration-requests');
  const [filter, setFilter] = useState<Filter>('PENDING');

  const renderContent = (rows: RegistrationRecord[]) => {
    const pendingCount = rows.filter((r) => r.status === 'PENDING' || r.status === 'APPROVING').length;
    const approvedCount = rows.filter((r) => r.status === 'APPROVED').length;
    const rejectedCount = rows.filter((r) => r.status === 'REJECTED').length;

    const filtered = rows.filter((row) => {
      if (filter === 'ALL') return true;
      if (filter === 'PENDING') return row.status === 'PENDING' || row.status === 'APPROVING';
      return row.status === filter;
    });

    const filters: { key: Filter; label: string; count: number }[] = [
      { key: 'PENDING', label: 'Pending', count: pendingCount },
      { key: 'APPROVED', label: 'Approved', count: approvedCount },
      { key: 'REJECTED', label: 'Rejected', count: rejectedCount },
      { key: 'ALL', label: 'All', count: rows.length },
    ];

    return (
      <div className="space-y-5">
        <div className="portal-card-head mb-0 pb-4">
          <div>
            <h2 id="registration-title" className="portal-card-title text-lg">
              Account registration requests
            </h2>
            <p className="mt-0.5 text-sm text-[#59716f]">
              Review volunteer and NGO applications and activate verified accounts.
            </p>
          </div>
          <div className="portal-segment" role="tablist" aria-label="Filter registration requests">
            {filters.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={filter === item.key}
                data-active={filter === item.key}
                onClick={() => setFilter(item.key)}
                className="portal-segment-btn"
              >
                <span>{item.label}</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    filter === item.key
                      ? 'bg-white/20 text-white'
                      : item.key === 'PENDING' && item.count > 0
                        ? 'bg-[#92533d] text-white'
                        : 'bg-[#e3edf0] text-[#496461]'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<UserCheck size={20} />}
            title={filter === 'PENDING' ? 'No pending account requests' : 'No matching applications'}
            description={
              filter === 'PENDING'
                ? 'New volunteer and NGO sign-ups appear here immediately for review.'
                : 'Select another filter above to view past decisions.'
            }
          />
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {filtered.map((row) => (
              <RegistrationCard key={row.requestId} request={row} />
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <section className="portal-card" aria-labelledby="registration-title" data-reveal>
      {initialRows && requests.isPending ? (
        renderContent(initialRows)
      ) : (
        <QueryContent query={requests}>{renderContent}</QueryContent>
      )}
    </section>
  );
}

export function RegistrationCard({
  request,
  compact = false,
}: {
  request: RegistrationRecord;
  compact?: boolean;
}) {
  const action = useStaffAction();
  const [showLegacyPassword, setShowLegacyPassword] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);

  const isNgo = request.role === 'NGO';
  const recovering =
    request.status === 'APPROVING' &&
    request.reviewedAt !== undefined &&
    Date.now() - Date.parse(request.reviewedAt) > 120_000;
  const canReview = request.status === 'PENDING' || recovering;
  const hasApplicantPassword = Boolean(request.passwordConfigured);
  const path = '/admin/registration-requests/' + encodeURIComponent(request.requestId);

  const statusTone =
    request.status === 'APPROVED'
      ? 'teal'
      : request.status === 'REJECTED'
        ? 'red'
        : request.status === 'APPROVING'
          ? 'indigo'
          : 'amber';

  function approveNow() {
    action.mutate(
      { path: path + '/approve', body: {} },
      { onSuccess: () => { setConfirmReject(false); action.reset(); } },
    );
  }

  const content = (
    <div className="flex min-w-0 flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-3">
            <span
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border ${
                isNgo
                  ? 'border-[#e8cfc4] bg-[#faf1ec] text-[#92533d]'
                  : 'border-[#c8d9dc] bg-[#ebf3f0] text-[#28584a]'
              }`}
            >
              {isNgo ? <Building2 size={17} aria-hidden="true" /> : <Users size={17} aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15.5px] font-semibold text-[#214b43]">
                  {isNgo ? request.affiliation : request.name}
                </h3>
                <Badge tone={isNgo ? 'amber' : 'indigo'}>{isNgo ? 'NGO' : 'Volunteer'}</Badge>
              </div>
              <p className="text-xs text-[#59716f]">
                {isNgo ? `Contact: ${request.name}` : request.affiliation}
              </p>
            </div>
          </div>
          <Badge tone={statusTone}>{label(request.status)}</Badge>
        </div>

        <dl className="grid gap-x-4 gap-y-1.5 border-y border-[#ebf2f3] py-2.5 text-xs text-[#3a5552] sm:grid-cols-2">
          <div className="flex min-w-0 items-center gap-2">
            <Mail size={13} className="shrink-0 text-[#59716f]" aria-hidden="true" />
            <dd className="truncate font-mono text-[11.5px]">{request.email}</dd>
          </div>
          {request.phone && (
            <div className="flex min-w-0 items-center gap-2">
              <Phone size={13} className="shrink-0 text-[#59716f]" aria-hidden="true" />
              <dd className="truncate font-mono text-[11.5px]">{request.phone}</dd>
            </div>
          )}
          {!isNgo && request.campusId && (
            <div className="flex min-w-0 items-center gap-2">
              <Hash size={13} className="shrink-0 text-[#59716f]" aria-hidden="true" />
              <dd className="truncate">ID: <span className="font-mono font-medium">{request.campusId}</span></dd>
            </div>
          )}
          {!isNgo && request.preferredLocation && (
            <div className="flex min-w-0 items-center gap-2">
              <MapPin size={13} className="shrink-0 text-[#59716f]" aria-hidden="true" />
              <dd className="truncate">{locationLabel(request.preferredLocation)}</dd>
            </div>
          )}
          {!isNgo && request.availability && (
            <div className="flex min-w-0 items-center gap-2 sm:col-span-2">
              <CalendarClock size={13} className="shrink-0 text-[#59716f]" aria-hidden="true" />
              <dd className="truncate">{request.availability}</dd>
            </div>
          )}
          {isNgo && request.registrationNumber && (
            <div className="flex min-w-0 items-center gap-2">
              <FileBadge2 size={13} className="shrink-0 text-[#59716f]" aria-hidden="true" />
              <dd className="truncate">Reg: <span className="font-mono font-medium">{request.registrationNumber}</span></dd>
            </div>
          )}
          {isNgo && request.address && (
            <div className="flex min-w-0 items-center gap-2">
              <MapPin size={13} className="shrink-0 text-[#59716f]" aria-hidden="true" />
              <dd className="truncate">{request.address}</dd>
            </div>
          )}
        </dl>

        {!compact && request.message && (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#3a5552]">
            {request.message}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#59716f]">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
            <Clock3 size={12} aria-hidden="true" />
            {new Date(request.requestedAt).toLocaleString()}
          </span>
          {request.status === 'PENDING' && (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                hasApplicantPassword
                  ? 'bg-[#e8f4f0] text-[#1e6b5b]'
                  : 'bg-[#faf1ec] text-[#92533d]'
              }`}
            >
              {hasApplicantPassword ? (
                <>
                  <ShieldCheck size={12} aria-hidden="true" /> Password ready
                </>
              ) : (
                <>
                  <KeyRound size={12} aria-hidden="true" /> Needs initial password
                </>
              )}
            </span>
          )}
        </div>
      </div>

      <div className="space-y-2.5">
        {canReview && !showLegacyPassword && !confirmReject && (
          <div className="flex flex-wrap items-center gap-2">
            {hasApplicantPassword ? (
              <Button variant="pine" size="sm" disabled={action.isPending} onClick={approveNow}>
                <CheckCircle2 size={14} aria-hidden="true" />
                {action.isPending
                  ? 'Activating...'
                  : recovering
                    ? 'Retry activation'
                    : 'Approve & activate'}
              </Button>
            ) : (
              <Button variant="pine" size="sm" disabled={action.isPending} onClick={() => setShowLegacyPassword(true)}>
                <KeyRound size={14} aria-hidden="true" />
                {recovering ? 'Retry approval' : 'Approve & set password'}
              </Button>
            )}
            {!recovering && (
              <Button variant="secondary" size="sm" disabled={action.isPending} onClick={() => setConfirmReject(true)}>
                <XCircle size={14} aria-hidden="true" /> Reject
              </Button>
            )}
          </div>
        )}

        {confirmReject && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e6c6c4] bg-[#f9eceb] p-3 text-xs text-[#8e2e2b]">
            <span className="font-medium">Reject this application and remove the staged account?</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={action.isPending} onClick={() => setConfirmReject(false)}>
                Keep
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={action.isPending}
                onClick={() => action.mutate({ path: path + '/reject' }, { onSuccess: () => setConfirmReject(false) })}
              >
                {action.isPending ? 'Rejecting...' : 'Confirm reject'}
              </Button>
            </div>
          </div>
        )}

        {canReview && showLegacyPassword && (
          <form
            className="space-y-3 rounded-lg border border-[#dce6e8] bg-[#f4f8f9] p-3.5"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const password = new FormData(form).get('password');
              action.mutate(
                { path: path + '/approve', body: { password } },
                { onSuccess: () => { form.reset(); setShowLegacyPassword(false); action.reset(); } },
              );
            }}
          >
            <label className="block text-xs font-semibold text-[#214b43]">
              Initial password (legacy request without applicant password)
              <input
                className="portal-field mt-1 bg-white"
                name="password"
                type="password"
                required
                minLength={10}
                maxLength={128}
                pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^a-zA-Z0-9]).{10,128}"
                autoComplete="new-password"
              />
            </label>
            <p className="text-xs text-[#59716f]">
              10+ characters with uppercase, lowercase, number, and symbol.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="pine" size="sm" disabled={action.isPending}>
                {action.isPending ? 'Creating...' : 'Create & approve'}
              </Button>
              <Button variant="ghost" size="sm" disabled={action.isPending} onClick={() => setShowLegacyPassword(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {request.status === 'APPROVING' && !recovering && (
          <p className="text-xs text-[#59716f]">
            Activation is in progress. Reopen this tab after two minutes to retry if needed.
          </p>
        )}
        <ActionError error={action.error} />
      </div>
    </div>
  );

  if (compact) {
    return <li className="py-4 first:pt-0 last:pb-0">{content}</li>;
  }

  return (
    <li className="rounded-xl border border-[#dce6e8] bg-white p-4 shadow-[0_1px_2px_rgba(33,75,67,0.03)]">
      {content}
    </li>
  );
}
