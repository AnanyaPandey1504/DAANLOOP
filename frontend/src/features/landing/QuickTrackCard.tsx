import { useState, type FormEvent } from 'react';
import { Check, KeyRound, Search } from 'lucide-react';
import { WinterElement } from './WinterElement';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { trackDonationSchema, type TrackDonationInput } from '@/lib/schemas';
import { trackDonation } from '@/features/donor/donation-api';
import type { DonationTrackResponse } from '@/types/donation';

const steps = ['Submitted', 'Collected', 'Inspected'];
const milestones: Record<DonationTrackResponse['status'], number> = {
  DRAFT: 0, SUBMITTED: 1, PENDING_COLLECTION: 1, COLLECTED: 2,
  VERIFIED: 3, PARTIALLY_VERIFIED: 3, REJECTED: 3, COMPLETED: 3,
};

export function QuickTrackCard({ standalone = false, receipt }: {
  standalone?: boolean;
  receipt?: TrackDonationInput;
}) {
  const Heading = standalone ? 'h1' : 'h2';
  const [donationId, setDonationId] = useState(receipt?.donationId ?? '');
  const [trackingToken, setTrackingToken] = useState(receipt?.trackingToken ?? '');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DonationTrackResponse | null>(null);

  const [pending, setPending] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = trackDonationSchema.safeParse({ donationId, trackingToken });
    if (!parsed.success) {
      setResult(null);
      setError(parsed.error.issues[0]?.message ?? 'Check your Donation ID and private token.');
      return;
    }

    setPending(true);
    setResult(null);
    try {
      setResult(await trackDonation(parsed.data.donationId, parsed.data.trackingToken));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not check your donation.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={standalone ? 'portal-panel' : 'tracking-card rounded-3xl border border-frost bg-surface p-6 shadow-frost sm:p-9'}>
      {!standalone && <WinterElement character="scarf" className="tracking-doodle" />}
      <Heading className="portal-title font-display text-pine">
        Track your {standalone ? 'donation' : <em className="festive-word">donation</em>}
      </Heading>
      <p className="mt-2 text-pine-body">
        {receipt && donationId === receipt.donationId && trackingToken === receipt.trackingToken
          ? 'Your codes are filled in. Select Check status to see the latest update.'
          : 'Enter both codes from your receipt.'}
      </p>

      <form onSubmit={handleSubmit} className="mt-7 grid gap-3.5 md:grid-cols-[1fr_1.45fr_auto]">
        <div>
          <label htmlFor="track-id" className="block text-sm font-semibold text-pine">
            Donation ID
          </label>
          <input
            id="track-id"
            value={donationId}
            disabled={pending}
            onChange={(e) => setDonationId(e.target.value)}
            placeholder="e.g. D-8F31A2C4"
            autoComplete="off"
            className="mt-1.5 w-full rounded-xl border border-frost bg-snow px-3.5 py-2.5 text-sm text-pine placeholder:text-frost-muted/70 focus:border-pine focus:bg-surface"
          />
        </div>
        <div>
          <label htmlFor="track-token" className="block text-sm font-semibold text-pine">
            Private tracking token
          </label>
          <div className="relative mt-1.5">
            <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-frost-muted" />
            <input
              id="track-token"
              type="password"
              value={trackingToken}
              disabled={pending}
              onChange={(e) => setTrackingToken(e.target.value)}
              placeholder="Enter your private token"
              autoComplete="off"
              className="w-full rounded-xl border border-frost bg-snow py-2.5 pl-10 pr-3.5 text-sm text-pine placeholder:text-frost-muted/70 focus:border-pine focus:bg-surface"
            />
          </div>
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={pending} variant="pine" className="w-full rounded-xl py-2.5 md:w-auto">
            <Search className="h-4 w-4" />
            {pending ? 'Checking…' : 'Check status'}
          </Button>
        </div>
      </form>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-berry/25 bg-berry-soft px-4 py-3 text-sm font-medium text-berry">
          {error}
        </p>
      )}

      {result && (
        <div aria-live="polite" className="mt-6 rounded-2xl border border-frost bg-snow p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-base font-semibold text-pine">
                {result.donationId}
              </span>
              <span className="text-sm text-frost-muted">· {result.locationName}</span>
            </div>
            <StatusBadge status={result.status} />
          </div>


          <ol className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {steps.map((label, index) => (
              <li
                key={label}
                className="flex items-center gap-2 rounded-lg border border-frost bg-surface px-3 py-2 text-xs font-semibold text-pine"
              >
                <span aria-hidden="true" className={'flex h-4 w-4 shrink-0 items-center justify-center rounded-full '+ (index < milestones[result.status] ? 'bg-verified text-white' : 'border border-frost')}>
                  {index < milestones[result.status] && <Check className="h-2.5 w-2.5" />}
                </span>
                {label}
              </li>
            ))}
          </ol>

          <div className="mt-4 flex flex-wrap gap-2">
            {result.declaredItems.map((item) => (
              <span
                key={item.category}
                className="rounded-lg border border-frost bg-surface px-3 py-1 text-sm text-pine"
              >
                <span className="font-semibold">{item.quantity}</span>{' '}
                {item.category.replace('_', ' ')}
              </span>
            ))}
          </div>

          {result.verificationNote && (
            <p className="mt-4 border-t border-frost pt-3 text-sm leading-relaxed text-pine-body">
              {result.verificationNote}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
