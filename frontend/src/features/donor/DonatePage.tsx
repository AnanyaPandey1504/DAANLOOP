
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Camera, Download, MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PortalShell } from '@/components/shared/PortalShell';
import { CLOTHING_CATEGORIES } from '@/lib/constants';
import { createDonationSchema } from '@/lib/schemas';
import {
  compressDonationPhoto,
  uploadToPresignedUrl,
  MAX_ORIGINAL_MB,
} from '@/lib/s3-upload';
import { ApiError, generateIdempotencyKey } from '@/lib/api-client';
import {
  createDraft,
  preparePhoto,
  resolveDropPoint,
  submitDraft,
  type Draft,
} from './donation-api';
import { useDonationFlow, type SubmittedReceipt } from './DonationFlow';

function formatPhotoSize(bytes: number) {
  if (bytes < 1024 * 1024) return Math.ceil(bytes / 1024) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export function DonatePage() {
  const { qrReference = '' } = useParams();
  const { receipt } = useDonationFlow();

  return (
    <PortalShell section="Donation">
      {receipt
        ? <Receipt receipt={receipt} />
        : <DonationForm key={qrReference} reference={qrReference} />}
    </PortalShell>
  );
}

function DonationForm({ reference }: { reference: string }) {
  const point = useQuery({
    queryKey: ['drop-point', reference],
    queryFn: ({ signal }) => resolveDropPoint(reference, signal),
    retry: false,
  });

  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<{ file: File; originalSize: number }>();
  const [preparing, setPreparing] = useState(false);
  const [work, setWork] = useState<{
    draft: Draft;
    key: string;
    uploaded: boolean;
  }>();
  const { saveReceipt } = useDonationFlow();
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');

  async function selectPhoto(input: HTMLInputElement) {
    const original = input.files?.[0];
    setError('');
    setPhoto(undefined);
    if (!original) return;

    setPreparing(true);
    try {
      const file = await compressDonationPhoto(original);
      setPhoto({ file, originalSize: original.size });
    } catch (error) {
      input.value = '';
      setError(error instanceof Error ? error.message : 'Could not prepare the photo.');
    } finally {
      setPreparing(false);
    }
  }

  async function donate(event: FormEvent) {
    event.preventDefault();

    if (preparing || stage || !point.data) return;

    setError('');

    const result = createDonationSchema.safeParse({
      qrReference: reference,
      declaredItems: CLOTHING_CATEGORIES
        .filter(({ value }) => Number(quantities[value]))
        .map(({ value }) => ({
          category: value,
          quantity: Number(quantities[value]),
        })),
    });

    if (!result.success) {
      return setError(
        result.error.issues[0]?.message ?? 'Check your item quantities.'
      );
    }

    if (!photo) {
      return setError('Choose a photo of the donated clothes.');
    }

    let current = work;

    try {
      setStage('Saving donation...');

      if (!current) {
        current = {
          draft: await createDraft(reference, result.data.declaredItems),
          key: generateIdempotencyKey(),
          uploaded: false,
        };

        setWork(current);
      }

      if (!current.uploaded) {
        setStage('Uploading compressed photograph...');

        const { uploadUrl } = await preparePhoto(current.draft, photo.file);
        await uploadToPresignedUrl(uploadUrl, photo.file);

        current = { ...current, uploaded: true };
        setWork(current);
      }

      setStage('Submitting donation...');

      saveReceipt({
        ...await submitDraft(current.draft, current.key),
        locationName: point.data.locationName,
        declaredItems: result.data.declaredItems,
      });
    } catch (error) {
      if (
        current?.uploaded &&
        error instanceof ApiError &&
        (error.status === 400 || error.status === 422)
      ) {
        setWork({ ...current, uploaded: false });
      }

      setError(
        error instanceof Error
          ? error.message
          : 'Could not submit your donation.'
      );
    } finally {
      setStage('');
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="portal-title">Donate anonymously</h1>
        <p className="mt-2 text-pine-body">
          Enter the number of items and add a photo.
        </p>
      </div>

      {point.isPending && (
        <p role="status">Checking your drop point...</p>
      )}

      {point.isError && (
        <div className="portal-error" role="alert">
          {point.error.message}{' '}
          <Link className="underline" to="/">
            Find a drop point
          </Link>.
        </div>
      )}

      {point.data && (
        <form
          className="portal-panel space-y-6"
          onSubmit={donate}
        >
          <p className="flex items-center gap-2 rounded-lg bg-pine-soft p-3">
            <MapPin size={18} className="text-verified" />
            <strong>{point.data.locationName}</strong>
          </p>

          <fieldset
            disabled={Boolean(stage) || Boolean(work)}
            className="grid gap-3 sm:grid-cols-2"
          >
            <legend className="mb-2 font-display text-xl font-semibold">
              Clothing quantities
            </legend>

            {CLOTHING_CATEGORIES.map(({ value, label }) => (
              <label
                key={value}
                className="flex items-center justify-between gap-2 text-sm font-semibold"
              >
                {label}

                <input
                  className="portal-field w-24"
                  type="number"
                  min="0"
                  max="500"
                  step="1"
                  value={quantities[value] ?? ''}
                  placeholder="0"
                  onChange={(event) =>
                    setQuantities({
                      ...quantities,
                      [value]: event.target.value,
                    })
                  }
                />
              </label>
            ))}
          </fieldset>

          <label className="block space-y-2">
            <span className="flex items-center gap-2 font-semibold">
              <Camera size={18} />
              Photo of your donation
            </span>

            <input
              className="portal-field file:mr-3 file:rounded-md file:border-0 file:bg-frost-soft file:px-3 file:py-1 file:font-semibold file:text-pine"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              disabled={preparing || Boolean(stage) || work?.uploaded}
              required={!photo}
              aria-describedby="photo-status"
              onChange={(event) => void selectPhoto(event.currentTarget)}
            />

            <span id="photo-status" role="status" className="block text-sm text-frost-muted">
              {preparing ? (
                'Compressing photo…'
              ) : photo ? (
                <>
                  {formatPhotoSize(photo.originalSize)} original · {formatPhotoSize(photo.file.size)} to upload
                </>
              ) : (
                <>JPEG, PNG or WebP up to {MAX_ORIGINAL_MB} MB. We compress it automatically.</>
              )}
            </span>
          </label>

          {error && (
            <p className="portal-error" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              variant="pine"
              disabled={preparing || Boolean(stage)}
            >
              {stage || (work ? 'Retry donation' : 'Submit donation')}
            </Button>

            {work && !stage && !preparing && (
              <Button
                variant="ghost"
                onClick={() => {
                  setWork(undefined);
                  setError('');
                }}
              >
                Edit items and start a new draft
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

function Receipt({ receipt }: { receipt: SubmittedReceipt }) {
  const navigate = useNavigate();
  const { key } = useLocation();
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState('');

  async function download() {
    setDownloading(true);
    setMessage('');
    try {
      const { downloadReceipt } = await import('./download-receipt');
      await downloadReceipt(receipt);
    } catch {
      setMessage('Could not download the PDF. Try again or save both codes above.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="portal-panel mx-auto max-w-2xl space-y-5">
      <h1 className="portal-title">Donation submitted</h1>

      <p className="text-pine-body">
        Download your receipt before leaving this page. Keep it private so only
        you can track your donation.
      </p>

      <dl className="space-y-3 rounded-xl bg-snow p-4">
        <div>
          <dt className="text-sm font-semibold">Donation ID</dt>
          <dd className="break-all font-mono">{receipt.donationId}</dd>
        </div>

        <div>
          <dt className="text-sm font-semibold">
            Private tracking token
          </dt>
          <dd className="break-all font-mono">
            {receipt.trackingToken}
          </dd>
        </div>
      </dl>

      <div className="grid gap-3 sm:grid-cols-2">
        <Button variant="pine" disabled={downloading} onClick={download}>
          <Download size={17} aria-hidden="true" />
          {downloading ? 'Preparing PDF…' : 'Download receipt'}
        </Button>

        <Button
          variant="secondary"
          onClick={() => navigate('/track', { state: { receiptKey: key } })}
        >
          <Search size={17} aria-hidden="true" />
          Track donation
        </Button>
      </div>
      {message && <p role="alert" className="portal-error">{message}</p>}
    </section>
  );
}
