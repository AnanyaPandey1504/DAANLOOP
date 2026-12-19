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
      { key: 'PENDING', label: 'Pending review', count: pendingCount },
      { key: 'APPROVED', label: 'Approved', count: approvedCount },
      { key: 'REJECTED', label: 'Rejected', count: rejectedCount },
      { key: 'ALL', label: 'All applications', count: rows.length },
    ];

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="registration-title" className="font-display text-2xl font-medium text-[#1b423a]">
              Account registration requests
            </h2>
            <p className="mt-1 text-sm text-[#5d7670]">
              Verify volunteer and partner NGO applications before activating their portal access.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#d4e3e5] bg-[#f5f9fa] p-1">
            {filters.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === item.key
                    ? 'bg-[#245245] text-white'
                    : 'text-[#3d5a53] hover:bg-white'
                }`}
              >
                {item.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    filter === item.key
                      ? 'bg-white/20 text-white'
                      : item.key === 'PENDING' && item.count > 0
                        ? 'bg-[#a4654c] text-white'
                        : 'bg-[#e3eeef] text-[#3d5a53]'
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
            icon={<UserCheck size={22} />}
            title={filter === 'PENDING' ? 'No pending account requests' : 'No matching applications'}
            description={
              filter === 'PENDING'
                ? 'New volunteer and NGO sign-ups will appear right here as soon as someone submits a registration request.'
                : 'Switch filter tabs to view other reviewed applications.'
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
    <section className="portal-card space-y-5" aria-labelledby="registration-title">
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

  return (
    <li className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-[#d6e4e6] bg-white p-5 shadow-[0_10px_24px_-22px_rgba(24,58,49,0.22)]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-3">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                isNgo
                  ? 'border-[#e6d1c4] bg-[#fbf2ea] text-[#9b5b41]'
                  : 'border-[#cde0d8] bg-[#e9f4ef] text-[#245245]'
              }`}
            >
              {isNgo ? <Building2 size={18} aria-hidden="true" /> : <Users size={18} aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-medium text-[#1b423a]">
                  {isNgo ? request.affiliation : request.name}
                </h3>
                <Badge tone={isNgo ? 'amber' : 'indigo'}>{isNgo ? 'Partner NGO' : 'Volunteer'}</Badge>
              </div>
              <p className="text-xs text-[#5d7670]">
                {isNgo ? `Contact: ${request.name}` : request.affiliation}
              </p>
            </div>
          </div>
          <Badge tone={statusTone}>{label(request.status)}</Badge>
        </div>

        <dl className="grid gap-2 rounded-xl border border-[#e3eeef] bg-[#f7fbfb] p-3 text-xs text-[#3d5a53] sm:grid-cols-2">
          <div className="flex items-center gap-2 min-w-0">
            <Mail size={13} className="shrink-0 text-[#5d7670]" aria-hidden="true" />
            <dd className="truncate font-mono text-[12px]">{request.email}</dd>
          </div>
          {request.phone && (
            <div className="flex items-center gap-2 min-w-0">
              <Phone size={13} className="shrink-0 text-[#5d7670]" aria-hidden="true" />
              <dd className="truncate font-mono text-[12px]">{request.phone}</dd>
            </div>
          )}
          {!isNgo && request.campusId && (
            <div className="flex items-center gap-2 min-w-0">
              <Hash size={13} className="shrink-0 text-[#5d7670]" aria-hidden="true" />
              <dd className="truncate">ID: <span className="font-mono font-medium">{request.campusId}</span></dd>
            </div>
          )}
          {!isNgo && request.preferredLocation && (
            <div className="flex items-center gap-2 min-w-0">
              <MapPin size={13} className="shrink-0 text-[#5d7670]" aria-hidden="true" />
              <dd className="truncate">{locationLabel(request.preferredLocation)}</dd>
            </div>
          )}
          {!isNgo && request.availability && (
            <div className="flex items-center gap-2 min-w-0 sm:col-span-2">
              <CalendarClock size={13} className="shrink-0 text-[#5d7670]" aria-hidden="true" />
              <dd className="truncate">Availability: {request.availability}</dd>
            </div>
          )}
          {isNgo && request.registrationNumber && (
            <div className="flex items-center gap-2 min-w-0">
              <FileBadge2 size={13} className="shrink-0 text-[#5d7670]" aria-hidden="true" />
              <dd className="truncate">Reg ID: <span className="font-mono font-medium">{request.registrationNumber}</span></dd>
            </div>
          )}
          {isNgo && request.address && (
            <div className="flex items-center gap-2 min-w-0">
              <MapPin size={13} className="shrink-0 text-[#5d7670]" aria-hidden="true" />
              <dd className="truncate">{request.address}</dd>
            </div>
          )}
        </dl>

        {!compact && request.message && (
          <p className="whitespace-pre-wrap break-words rounded-xl bg-[#f5f9fa] px-3.5 py-2.5 text-sm leading-relaxed text-[#3d5a53]">
            “{request.message}”
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5d7670]">
          <span className="inline-flex items-center gap-1.5">
            <Clock3 size={12} aria-hidden="true" />
            Requested {new Date(request.requestedAt).toLocaleString()}
          </span>
          {request.status === 'PENDING' && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                hasApplicantPassword
                  ? 'bg-[#e5f4ef] text-[#0f6b5d]'
                  : 'bg-[#fdf4e3] text-[#9b6a1f]'
              }`}
            >
              {hasApplicantPassword ? (
                <>
                  <ShieldCheck size={12} aria-hidden="true" /> Password set by applicant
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

      <div className="space-y-2.5 border-t border-[#e8f1f1] pt-3">
        {canReview && !showLegacyPassword && !confirmReject && (
          <div className="flex flex-wrap items-center gap-2">
            {hasApplicantPassword ? (
              <Button
                variant="pine"
                size="sm"
                disabled={action.isPending}
                onClick={approveNow}
              >
                <CheckCircle2 size={15} aria-hidden="true" />
                {action.isPending
                  ? 'Activating…'
                  : recovering
                    ? 'Retry activation'
                    : 'Approve & activate account'}
              </Button>
            ) : (
              <Button
                variant="pine"
                size="sm"
                disabled={action.isPending}
                onClick={() => setShowLegacyPassword(true)}
              >
                <KeyRound size={15} aria-hidden="true" />
                {recovering ? 'Retry approval' : 'Approve & set password'}
              </Button>
            )}
            {!recovering && (
              <Button
                variant="secondary"
                size="sm"
                disabled={action.isPending}
                onClick={() => setConfirmReject(true)}
              >
                <XCircle size={15} aria-hidden="true" /> Reject
              </Button>
            )}
          </div>
        )}

        {confirmReject && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e7c4c5] bg-[#fceeee] p-3 text-xs text-[#8d2327]">
            <span className="font-medium">Reject this application? The staged account will be removed.</span>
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
                {action.isPending ? 'Rejecting…' : 'Confirm reject'}
              </Button>
            </div>
          </div>
        )}

        {canReview && showLegacyPassword && (
          <form
            className="space-y-3 rounded-xl border border-[#d4e3e5] bg-[#f5f9fa] p-3.5"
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
            <label className="block text-xs font-semibold text-[#1b423a]">
              Initial password (for legacy request submitted without a password)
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
            <p className="text-xs text-[#5d7670]">
              Minimum 10 characters with uppercase, lowercase, number, and symbol. Share securely with the applicant.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="pine" size="sm" disabled={action.isPending}>
                {action.isPending ? 'Creating…' : 'Create & approve'}
              </Button>
              <Button variant="ghost" size="sm" disabled={action.isPending} onClick={() => setShowLegacyPassword(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {request.status === 'APPROVING' && !recovering && (
          <p className="text-xs text-[#5d7670]">
            Account activation is in progress. If it remains here after two minutes, reload to retry.
          </p>
        )}
        <ActionError error={action.error} />
      </div>
    </li>
  );
}
