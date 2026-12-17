import { useState, type FormEvent } from 'react';
import { Check, KeyRound, Search, Sparkles } from 'lucide-react';
import { WinterElement } from './WinterElement';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { trackDonationSchema } from '@/lib/schemas';
import type { DonationTrackResponse } from '@/types/donation';

const DEMO_RESULT: DonationTrackResponse = {
  donationId: 'D-8F31A2',
  locationName: "Girls' Hostel (LOC-01)",
  status: 'COMPLETED',
  declaredItems: [
    { category: 'jeans', quantity: 3 },
    { category: 'sweaters', quantity: 2 },
    { category: 'blankets', quantity: 1 },
  ],
  submittedAt: '17 Dec 2026, 09:40 AM',
  verifiedAt: '17 Dec 2026, 01:15 PM',
  verificationNote:
    'Physically verified as part of the Girls’ Hostel afternoon batch and added to NGO stock.',
};

const PROGRESS_STEPS = ['Submitted', 'Collected', 'Verified', 'In NGO Stock'];

export function QuickTrackCard() {
  const [donationId, setDonationId] = useState('');
  const [trackingToken, setTrackingToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DonationTrackResponse | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = trackDonationSchema.safeParse({ donationId, trackingToken });
    if (!parsed.success) {
      setResult(null);
      setError(parsed.error.issues[0]?.message ?? 'Check your Donation ID and private token.');
      return;
    }

    if (
      parsed.data.donationId.toUpperCase() === 'D-8F31A2' &&
      parsed.data.trackingToken === 'demo-token-2026'
    ) {
      setResult(DEMO_RESULT);
      return;
    }

    setResult(null);
    setError('This preview only supports the demo donation. Select Try demo tracking to see an example.');
  }

  function fillDemo() {
    setDonationId('D-8F31A2');
    setTrackingToken('demo-token-2026');
    setError(null);
    setResult(DEMO_RESULT);
  }

  return (
    <div className="tracking-card rounded-3xl border border-frost bg-surface p-6 shadow-frost sm:p-9">
      <WinterElement character="scarf" className="tracking-doodle" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="font-display text-pine">
            Track your <em className="festive-word">donation</em>
          </h2>
          <p className="text-base leading-relaxed text-pine-body">
            Use your donation ID and private token to follow a drop. This preview uses a sample donation.
          </p>
        </div>

        <button
          type="button"
          onClick={fillDemo}
          className="inline-flex items-center gap-1.5 rounded-full border border-frost bg-snow px-3.5 py-2 text-sm font-semibold text-pine transition-colors hover:border-pine/30 hover:bg-frost-soft"
        >
          <Sparkles className="h-3.5 w-3.5 text-brass" />
          Try demo tracking
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-7 grid gap-3.5 md:grid-cols-[1fr_1.45fr_auto]">
        <div>
          <label htmlFor="track-id" className="block text-sm font-semibold text-pine">
            Donation ID
          </label>
          <input
            id="track-id"
            value={donationId}
            onChange={(e) => setDonationId(e.target.value)}
            placeholder="e.g. D-8F31A2"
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
              onChange={(e) => setTrackingToken(e.target.value)}
              placeholder="Enter your private token"
              autoComplete="off"
              className="w-full rounded-xl border border-frost bg-snow py-2.5 pl-10 pr-3.5 text-sm text-pine placeholder:text-frost-muted/70 focus:border-pine focus:bg-surface"
            />
          </div>
        </div>
        <div className="flex items-end">
          <Button type="submit" variant="pine" className="w-full rounded-xl py-2.5 md:w-auto">
            <Search className="h-4 w-4" />
            Check status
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
          <p className="mb-2 text-sm font-semibold text-pine-body">Sample donation</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-base font-semibold text-pine">
                {result.donationId}
              </span>
              <span className="text-sm text-frost-muted">· {result.locationName}</span>
            </div>
            <StatusBadge status={result.status} />
          </div>

          {/* 4-milestone visual progress */}
          <ol className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PROGRESS_STEPS.map((label) => (
              <li
                key={label}
                className="flex items-center gap-2 rounded-lg border border-frost bg-surface px-3 py-2 text-xs font-semibold text-pine"
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-verified text-white">
                  <Check className="h-2.5 w-2.5" />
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
